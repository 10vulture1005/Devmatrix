import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { ValidationError } from '@web3social/errors';
import { evmAddressSchema, walletVerifySchema, refreshTokenSchema } from '@web3social/types';
import { authLimiter } from '../../middleware/rate-limit.middleware.js';
import { authenticateRequest } from '../../middleware/auth.middleware.js';
import {
  generateNonce,
  verifyWalletAndLogin,
  refreshTokens,
  logout,
  logoutAll,
} from './auth.service.js';

export async function authRoutes(app: FastifyInstance): Promise<void> {
  // ─── GET /nonce ──────────────────────────────────────────────────────────

  app.get(
    '/nonce',
    { preHandler: [authLimiter] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const query = request.query as Record<string, string | undefined>;
      const address = query['address'];
      if (!address) {
        throw new ValidationError('address', 'Address query parameter is required');
      }

      const parsed = evmAddressSchema.safeParse(address);
      if (!parsed.success) {
        throw new ValidationError('address', 'Invalid EVM address');
      }

      const result = await generateNonce(parsed.data);
      return reply.send(result);
    },
  );

  // ─── POST /wallet/verify ────────────────────────────────────────────────

  app.post(
    '/wallet/verify',
    { preHandler: [authLimiter] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = walletVerifySchema.safeParse(request.body);
      if (!parsed.success) {
        const firstError = parsed.error.errors[0];
        throw new ValidationError(
          firstError?.path.join('.') ?? 'body',
          firstError?.message ?? 'Validation failed',
        );
      }

      const { address, signature, nonce } = parsed.data;
      const deviceInfo = request.headers['user-agent'] ?? null;

      const result = await verifyWalletAndLogin(address, signature, nonce, request.ip, deviceInfo);
      return reply.status(200).send(result);
    },
  );

  // ─── POST /refresh ──────────────────────────────────────────────────────

  app.post('/refresh', async (request: FastifyRequest, reply: FastifyReply) => {
    let refreshToken: string | undefined;

    // Try body first
    const bodyParsed = refreshTokenSchema.safeParse(request.body);
    if (bodyParsed.success) {
      refreshToken = bodyParsed.data.refreshToken;
    }

    // Try Authorization header
    if (!refreshToken) {
      const authHeader = request.headers.authorization;
      if (authHeader?.startsWith('Bearer ')) {
        refreshToken = authHeader.slice(7);
      }
    }

    if (!refreshToken) {
      throw new ValidationError('refreshToken', 'Refresh token is required');
    }

    const deviceInfo = request.headers['user-agent'] ?? null;
    const result = await refreshTokens(refreshToken, request.ip, deviceInfo);
    return reply.send(result);
  });

  // ─── POST /logout ────────────────────────────────────────────────────────

  app.post(
    '/logout',
    { preHandler: [authenticateRequest] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      await logout(request.user!.sessionId);
      return reply.status(200).send({ success: true });
    },
  );

  // ─── POST /logout-all ────────────────────────────────────────────────────

  app.post(
    '/logout-all',
    { preHandler: [authenticateRequest] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      await logoutAll(request.user!.userId);
      return reply.status(200).send({ success: true });
    },
  );
}
