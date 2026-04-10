import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { eq, and, ne } from 'drizzle-orm';
import { db, walletAddresses, externalIdentities, outboxEvents, sql } from '@web3social/db';
import { ConflictError, NotFoundError, BusinessError, ValidationError } from '@web3social/errors';
import { linkWalletSchema, evmAddressSchema } from '@web3social/types';
import type { WalletInfo } from '@web3social/types';
import { authenticateRequest } from '../../middleware/auth.middleware.js';
import { writeLimiter, readLimiter } from '../../middleware/rate-limit.middleware.js';
import { auditLog } from '../../middleware/audit.middleware.js';
import { verifyWalletSignature } from '../auth/auth.service.js';
import { getRedisClient } from '@web3social/queue';
import { config } from '../../config/index.js';

export async function walletRoutes(app: FastifyInstance): Promise<void> {
  // ─── GET / ───────────────────────────────────────────────────────────────

  app.get(
    '/',
    { preHandler: [authenticateRequest, readLimiter] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const userId = request.user!.userId;

      const wallets = await db
        .select()
        .from(walletAddresses)
        .where(eq(walletAddresses.userId, userId));

      const response: WalletInfo[] = wallets.map((w) => ({
        id: w.id,
        address: w.address,
        chainId: w.chainId,
        isPrimary: w.isPrimary,
        verifiedAt: w.verifiedAt.toISOString(),
        createdAt: w.createdAt.toISOString(),
      }));

      return reply.send(response);
    },
  );

  // ─── POST / ──────────────────────────────────────────────────────────────

  app.post(
    '/',
    {
      preHandler: [authenticateRequest, writeLimiter],
      onResponse: [auditLog('wallet.link', 'wallet')],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = linkWalletSchema.safeParse(request.body);
      if (!parsed.success) {
        const firstError = parsed.error.errors[0];
        throw new ValidationError(
          firstError?.path.join('.') ?? 'body',
          firstError?.message ?? 'Validation failed',
        );
      }

      const { address, signature, nonce, chainId } = parsed.data;
      const userId = request.user!.userId;
      const normalizedAddress = address.toLowerCase();
      const redis = getRedisClient();

      // Verify nonce
      const nonceKey = `nonce:${normalizedAddress}`;
      const storedNonce = await redis.get(nonceKey);
      if (!storedNonce || storedNonce !== nonce) {
        throw new ValidationError('nonce', 'Invalid or expired nonce');
      }

      // Verify signature
      const message = `Sign in to ${config.appName}\n\nNonce: ${nonce}\nIssued at: ${new Date().toISOString()}\n\nThis request will expire in 5 minutes.`;
      let recoveredAddress: string;
      try {
        recoveredAddress = verifyWalletSignature(message, signature);
      } catch {
        try {
          const { ethers } = await import('ethers');
          recoveredAddress = ethers.verifyMessage(nonce, signature).toLowerCase();
        } catch {
          throw new ValidationError('signature', 'Invalid signature');
        }
      }

      if (recoveredAddress !== normalizedAddress) {
        throw new ValidationError('signature', 'Signature does not match address');
      }

      await redis.del(nonceKey);

      // Check if address is already linked to another user
      const [existing] = await db
        .select()
        .from(walletAddresses)
        .where(and(eq(walletAddresses.address, normalizedAddress), ne(walletAddresses.userId, userId)))
        .limit(1);

      if (existing) {
        throw new ConflictError('wallet_address', 'address');
      }

      // Insert in transaction
      const result = await sql.begin(async (tx) => {
        const [wallet] = await tx`
          INSERT INTO wallet_addresses (user_id, address, chain_id, is_primary, verified_at)
          VALUES (${userId}, ${normalizedAddress}, ${chainId}, false, NOW())
          RETURNING *
        `;

        await tx`
          INSERT INTO external_identities (user_id, provider, provider_id, verified_at)
          VALUES (${userId}, 'wallet', ${normalizedAddress}, NOW())
        `;

        await tx`
          INSERT INTO outbox_events (type, payload, actor_id)
          VALUES ('wallet.linked', ${JSON.stringify({ userId, address: normalizedAddress, chainId })}::jsonb, ${userId})
        `;

        return wallet;
      });

      const w = result as Record<string, unknown>;
      const response: WalletInfo = {
        id: w['id'] as string,
        address: w['address'] as string,
        chainId: w['chain_id'] as number,
        isPrimary: w['is_primary'] as boolean,
        verifiedAt: (w['verified_at'] as Date).toISOString(),
        createdAt: (w['created_at'] as Date).toISOString(),
      };

      return reply.status(201).send(response);
    },
  );

  // ─── DELETE /:address ────────────────────────────────────────────────────

  app.delete(
    '/:address',
    {
      preHandler: [authenticateRequest, writeLimiter],
      onResponse: [auditLog('wallet.unlink', 'wallet')],
    },
    async (
      request: FastifyRequest<{ Params: { address: string } }>,
      reply: FastifyReply,
    ) => {
      const addressParsed = evmAddressSchema.safeParse(request.params.address);
      if (!addressParsed.success) {
        throw new ValidationError('address', 'Invalid EVM address');
      }

      const normalizedAddress = addressParsed.data;
      const userId = request.user!.userId;

      // Check ownership
      const [wallet] = await db
        .select()
        .from(walletAddresses)
        .where(and(eq(walletAddresses.address, normalizedAddress), eq(walletAddresses.userId, userId)))
        .limit(1);

      if (!wallet) {
        throw new NotFoundError('wallet', normalizedAddress);
      }

      // Check if this is the last identity
      const identities = await db
        .select()
        .from(externalIdentities)
        .where(eq(externalIdentities.userId, userId));

      if (identities.length <= 1) {
        throw new BusinessError(
          'LAST_IDENTITY_CANNOT_REMOVE',
          'Cannot remove your last identity. Link another identity first.',
        );
      }

      // Delete in transaction
      await sql.begin(async (tx) => {
        await tx`DELETE FROM wallet_addresses WHERE id = ${wallet.id}`;
        await tx`DELETE FROM external_identities WHERE user_id = ${userId} AND provider = 'wallet' AND provider_id = ${normalizedAddress}`;
      });

      return reply.status(204).send();
    },
  );

  // ─── PATCH /:address/primary ─────────────────────────────────────────────

  app.patch(
    '/:address/primary',
    {
      preHandler: [authenticateRequest, writeLimiter],
      onResponse: [auditLog('wallet.set_primary', 'wallet')],
    },
    async (
      request: FastifyRequest<{ Params: { address: string } }>,
      reply: FastifyReply,
    ) => {
      const addressParsed = evmAddressSchema.safeParse(request.params.address);
      if (!addressParsed.success) {
        throw new ValidationError('address', 'Invalid EVM address');
      }

      const normalizedAddress = addressParsed.data;
      const userId = request.user!.userId;

      // Check ownership
      const [wallet] = await db
        .select()
        .from(walletAddresses)
        .where(and(eq(walletAddresses.address, normalizedAddress), eq(walletAddresses.userId, userId)))
        .limit(1);

      if (!wallet) {
        throw new NotFoundError('wallet', normalizedAddress);
      }

      // Update in transaction
      await sql.begin(async (tx) => {
        await tx`UPDATE wallet_addresses SET is_primary = false WHERE user_id = ${userId}`;
        await tx`UPDATE wallet_addresses SET is_primary = true WHERE id = ${wallet.id}`;
      });

      const response: WalletInfo = {
        id: wallet.id,
        address: wallet.address,
        chainId: wallet.chainId,
        isPrimary: true,
        verifiedAt: wallet.verifiedAt.toISOString(),
        createdAt: wallet.createdAt.toISOString(),
      };

      return reply.send(response);
    },
  );
}
