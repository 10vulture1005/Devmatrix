import type { FastifyRequest, FastifyReply } from 'fastify';
import jwt from 'jsonwebtoken';
import { UnauthorizedError, ForbiddenError } from '@web3social/errors';
import { config } from '../config/index.js';
import { db, sessions } from '@web3social/db';
import { eq, and, isNull, gt } from 'drizzle-orm';
import type { JwtPayload, RequestUser } from '@web3social/types';

export async function authenticateRequest(
  request: FastifyRequest,
  _reply: FastifyReply,
): Promise<void> {
  const authHeader = request.headers.authorization;

  if (!authHeader) {
    throw new UnauthorizedError('No authorization token provided', 'TOKEN_MISSING');
  }

  const parts = authHeader.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Bearer') {
    throw new UnauthorizedError('Invalid authorization header format', 'TOKEN_INVALID');
  }

  const token = parts[1]!;

  let payload: JwtPayload;
  try {
    payload = jwt.verify(token, config.jwtSecret) as JwtPayload;
  } catch (err) {
    if (err instanceof jwt.TokenExpiredError) {
      throw new UnauthorizedError('Token has expired', 'TOKEN_EXPIRED');
    }
    throw new UnauthorizedError('Invalid token', 'TOKEN_INVALID');
  }

  // Verify session is valid
  const [session] = await db
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.id, payload.session_id),
        isNull(sessions.revokedAt),
        gt(sessions.expiresAt, new Date()),
      ),
    )
    .limit(1);

  if (!session) {
    throw new UnauthorizedError('Session has been revoked or expired', 'SESSION_REVOKED');
  }

  request.user = {
    userId: payload.sub,
    roles: payload.roles,
    sessionId: payload.session_id,
    traceId: request.traceId,
  } satisfies RequestUser;
}

export function requireRole(role: string) {
  return async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    if (!request.user) {
      throw new UnauthorizedError('Authentication required', 'TOKEN_MISSING');
    }
    if (!request.user.roles.includes(role)) {
      throw new ForbiddenError(`perform action requiring role '${role}'`);
    }
  };
}

/**
 * Optional auth — attaches user if token present, does not throw otherwise.
 */
export async function optionalAuth(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const authHeader = request.headers.authorization;
  if (!authHeader) return;

  try {
    await authenticateRequest(request, reply);
  } catch {
    // Silently ignore auth errors for optional auth
  }
}
