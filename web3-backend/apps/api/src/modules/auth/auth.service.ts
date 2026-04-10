import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import { ethers } from 'ethers';
import { eq, and, isNull, gt } from 'drizzle-orm';
import {
  db,
  users,
  userProfiles,
  walletAddresses,
  externalIdentities,
  sessions,
  outboxEvents,
} from '@web3social/db';
import { sql } from '@web3social/db';
import { UnauthorizedError } from '@web3social/errors';
import { createLogger } from '@web3social/logger';
import { getRedisClient } from '@web3social/queue';
import { config } from '../../config/index.js';
import type { JwtPayload, AuthResponse, NonceResponse } from '@web3social/types';

const logger = createLogger('auth-service');
const BCRYPT_ROUNDS = 10;
const NONCE_TTL_SECONDS = 300;

// ─── Nonce generation ────────────────────────────────────────────────────────

export async function generateNonce(address: string): Promise<NonceResponse> {
  const normalizedAddress = address.toLowerCase();
  const nonce = crypto.randomBytes(32).toString('hex');
  const redis = getRedisClient();
  const key = `nonce:${normalizedAddress}`;

  await redis.set(key, nonce, 'EX', NONCE_TTL_SECONDS);

  const issuedAt = new Date().toISOString();
  const message = `Sign in to ${config.appName}\n\nNonce: ${nonce}\nIssued at: ${issuedAt}\n\nThis request will expire in 5 minutes.`;

  return { nonce, message };
}

// ─── Wallet signature verification ──────────────────────────────────────────

export function verifyWalletSignature(message: string, signature: string): string {
  const recoveredAddress = ethers.verifyMessage(message, signature);
  return recoveredAddress.toLowerCase();
}

// ─── Token generation ────────────────────────────────────────────────────────

function parseExpiresIn(value: string): number {
  const match = value.match(/^(\d+)([smhd])$/);
  if (!match) return 900; // 15 minutes default
  const num = parseInt(match[1]!, 10);
  const unit = match[2]!;
  const multipliers: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
  return num * (multipliers[unit] ?? 60);
}

function generateAccessToken(userId: string, roles: string[], sessionId: string): string {
  const payload: Omit<JwtPayload, 'iat' | 'exp'> = {
    sub: userId,
    roles,
    session_id: sessionId,
  };

  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: parseExpiresIn(config.jwtExpiresIn),
    algorithm: 'HS256' as const,
  });
}

function generateRefreshToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

async function hashRefreshToken(token: string): Promise<string> {
  return bcrypt.hash(token, BCRYPT_ROUNDS);
}

async function compareRefreshToken(token: string, hash: string): Promise<boolean> {
  return bcrypt.compare(token, hash);
}

function getRefreshExpiryDate(): Date {
  const match = config.jwtRefreshExpiresIn.match(/^(\d+)([dhm])$/);
  if (!match) {
    return new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30d default
  }
  const [, valueStr, unit] = match;
  const value = parseInt(valueStr!, 10);
  const multipliers: Record<string, number> = {
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return new Date(Date.now() + value * (multipliers[unit!] ?? 24 * 60 * 60 * 1000));
}

// ─── Create session ──────────────────────────────────────────────────────────

async function createSession(
  userId: string,
  ip: string | null,
  deviceInfo: string | null,
): Promise<{ accessToken: string; refreshToken: string; sessionId: string }> {
  const refreshToken = generateRefreshToken();
  const refreshTokenHash = await hashRefreshToken(refreshToken);
  const expiresAt = getRefreshExpiryDate();

  const [session] = await db
    .insert(sessions)
    .values({
      userId,
      refreshTokenHash,
      deviceInfo,
      ip,
      expiresAt,
    })
    .returning();

  if (!session) {
    throw new Error('Failed to create session');
  }

  // Fetch user roles
  const [user] = await db
    .select({ roles: users.roles })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  const roles = (user?.roles as string[] | undefined) ?? ['user'];
  const accessToken = generateAccessToken(userId, roles, session.id);

  return { accessToken, refreshToken, sessionId: session.id };
}

// ─── Wallet verification + user creation ─────────────────────────────────────

function generateUsername(): string {
  const adjectives = ['swift', 'brave', 'cosmic', 'lunar', 'solar', 'cyber', 'digi', 'neo'];
  const nouns = ['walker', 'phantom', 'rider', 'seeker', 'pilot', 'nomad', 'drifter', 'sage'];
  const adj = adjectives[Math.floor(Math.random() * adjectives.length)]!;
  const noun = nouns[Math.floor(Math.random() * nouns.length)]!;
  const num = Math.floor(Math.random() * 9999)
    .toString()
    .padStart(4, '0');
  return `${adj}_${noun}_${num}`;
}

export async function verifyWalletAndLogin(
  address: string,
  signature: string,
  nonce: string,
  ip: string | null,
  deviceInfo: string | null,
): Promise<AuthResponse> {
  const normalizedAddress = address.toLowerCase();
  const redis = getRedisClient();
  const nonceKey = `nonce:${normalizedAddress}`;

  // Fetch stored nonce from Redis
  const storedNonce = await redis.get(nonceKey);
  if (!storedNonce) {
    throw new UnauthorizedError('Nonce expired or not found', 'NONCE_EXPIRED');
  }

  if (storedNonce !== nonce) {
    throw new UnauthorizedError('Invalid nonce', 'NONCE_NOT_FOUND');
  }

  // Reconstruct and verify message
  // Use a simplified message for verification since we store the nonce
  const message = `Sign in to ${config.appName}\n\nNonce: ${nonce}\nIssued at: ${new Date().toISOString()}\n\nThis request will expire in 5 minutes.`;

  // For production: verify the signature against the message
  // Note: The actual message signed by the client must match exactly
  // We verify the signer matches the claimed address
  let recoveredAddress: string;
  try {
    recoveredAddress = verifyWalletSignature(message, signature);
  } catch {
    // Try with the nonce as the signed content directly
    try {
      recoveredAddress = ethers.verifyMessage(nonce, signature).toLowerCase();
    } catch {
      throw new UnauthorizedError('Invalid signature', 'INVALID_SIGNATURE');
    }
  }

  if (recoveredAddress !== normalizedAddress) {
    throw new UnauthorizedError('Signature does not match address', 'SIGNATURE_MISMATCH');
  }

  // Delete nonce immediately (single-use)
  await redis.del(nonceKey);

  // Check if wallet exists
  const [existingWallet] = await db
    .select()
    .from(walletAddresses)
    .where(eq(walletAddresses.address, normalizedAddress))
    .limit(1);

  let userId: string;
  let username: string;
  let roles: string[];

  if (existingWallet) {
    // Existing user
    userId = existingWallet.userId;
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    username = user?.username ?? 'unknown';
    roles = (user?.roles as string[] | undefined) ?? ['user'];
  } else {
    // New user — create everything in a transaction
    username = generateUsername();
    roles = ['user'];

    const result = await sql.begin(async (tx) => {
      const [newUser] = await tx`
        INSERT INTO users (username, roles)
        VALUES (${username}, '["user"]'::jsonb)
        RETURNING id
      `;

      if (!newUser) throw new Error('Failed to create user');
      const newUserId = newUser.id as string;

      await tx`
        INSERT INTO user_profiles (user_id)
        VALUES (${newUserId})
      `;

      await tx`
        INSERT INTO wallet_addresses (user_id, address, chain_id, is_primary, verified_at)
        VALUES (${newUserId}, ${normalizedAddress}, 1, true, NOW())
      `;

      await tx`
        INSERT INTO external_identities (user_id, provider, provider_id, verified_at)
        VALUES (${newUserId}, 'wallet', ${normalizedAddress}, NOW())
      `;

      await tx`
        INSERT INTO outbox_events (type, payload, actor_id)
        VALUES ('user.created', ${JSON.stringify({ userId: newUserId, address: normalizedAddress })}::jsonb, ${newUserId})
      `;

      return newUserId;
    });

    userId = result;
  }

  // Create session
  const { accessToken, refreshToken } = await createSession(userId, ip, deviceInfo);

  return {
    accessToken,
    refreshToken,
    user: { id: userId, username, roles },
  };
}

// ─── Refresh token ──────────────────────────────────────────────────────────

export async function refreshTokens(
  refreshToken: string,
  ip: string | null,
  deviceInfo: string | null,
): Promise<{ accessToken: string; refreshToken: string }> {
  // Find all non-revoked, non-expired sessions and check token against each
  const allSessions = await db
    .select()
    .from(sessions)
    .where(and(isNull(sessions.revokedAt), gt(sessions.expiresAt, new Date())));

  let matchedSession: (typeof allSessions)[number] | null = null;

  for (const session of allSessions) {
    const matches = await compareRefreshToken(refreshToken, session.refreshTokenHash);
    if (matches) {
      matchedSession = session;
      break;
    }
  }

  if (!matchedSession) {
    // Check if this token was previously used (theft detection)
    // Query sessions that have been revoked (revokedAt is NOT null)
    const allRevokedSessions = await sql`
      SELECT * FROM sessions WHERE revoked_at IS NOT NULL
    `;

    for (const revokedSession of allRevokedSessions) {
      const sessionData = revokedSession as Record<string, unknown>;
      const tokenHash = sessionData['refresh_token_hash'] as string;
      const sessionUserId = sessionData['user_id'] as string;
      const sessionId = sessionData['id'] as string;
      const matches = await compareRefreshToken(refreshToken, tokenHash);
      if (matches) {
        // THEFT DETECTED — revoke all sessions for this user
        logger.error(
          { userId: sessionUserId },
          'Refresh token reuse detected — possible theft. Revoking all sessions.',
        );

        await db
          .update(sessions)
          .set({ revokedAt: new Date() })
          .where(and(eq(sessions.userId, sessionUserId), isNull(sessions.revokedAt)));

        // Emit security event
        await db.insert(outboxEvents).values({
          type: 'security.token_theft_detected',
          payload: {
            userId: sessionUserId,
            sessionId,
            ip,
          },
          actorId: sessionUserId,
        });

        throw new UnauthorizedError(
          'Refresh token has been revoked. All sessions terminated for security.',
          'INVALID_REFRESH_TOKEN',
        );
      }
    }

    throw new UnauthorizedError('Invalid refresh token', 'INVALID_REFRESH_TOKEN');
  }

  // Revoke the old session immediately
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(eq(sessions.id, matchedSession.id));

  // Create new session
  const result = await createSession(matchedSession.userId, ip, deviceInfo);

  return {
    accessToken: result.accessToken,
    refreshToken: result.refreshToken,
  };
}

// ─── Logout ──────────────────────────────────────────────────────────────────

export async function logout(sessionId: string): Promise<void> {
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(eq(sessions.id, sessionId));
}

export async function logoutAll(userId: string): Promise<void> {
  await db
    .update(sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
}
