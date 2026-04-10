import Fastify, { type FastifyInstance, type FastifyRequest, type FastifyReply } from 'fastify';
import cors from '@fastify/cors';
import sensible from '@fastify/sensible';
import rateLimit from '@fastify/rate-limit';
import crypto from 'node:crypto';
import { createLogger } from '@web3social/logger';
import { AppError } from '@web3social/errors';
import type { RequestUser } from '@web3social/types';
import { healthRoutes } from './routes/health.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { identityRoutes } from './modules/identity/identity.routes.js';
import { walletRoutes } from './modules/wallet/wallet.routes.js';
import { socialRoutes } from './modules/social/social.routes.js';

const logger = createLogger('app');

// Extend Fastify types
declare module 'fastify' {
  interface FastifyRequest {
    traceId: string;
    user?: RequestUser;
    startTime: number;
  }
}

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: false,
    genReqId: () => crypto.randomUUID(),
  });

  // ─── Plugins ─────────────────────────────────────────────────────────────

  await app.register(sensible);

  await app.register(cors, {
    origin: true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Trace-ID'],
    exposedHeaders: ['X-Trace-ID'],
  });

  await app.register(rateLimit, {
    max: 300,
    timeWindow: '1 minute',
  });

  // ─── Request ID + Trace ID ───────────────────────────────────────────────

  app.addHook('onRequest', async (request: FastifyRequest, _reply: FastifyReply) => {
    request.traceId = (request.headers['x-trace-id'] as string) ?? crypto.randomUUID();
    request.startTime = Date.now();
  });

  app.addHook('onSend', async (_request: FastifyRequest, reply: FastifyReply) => {
    void reply.header('X-Trace-ID', _request.traceId);
  });

  // ─── Request logging ─────────────────────────────────────────────────────

  app.addHook('onResponse', async (request: FastifyRequest, reply: FastifyReply) => {
    const durationMs = Date.now() - request.startTime;
    logger.info({
      method: request.method,
      url: request.url,
      status: reply.statusCode,
      duration_ms: durationMs,
      trace_id: request.traceId,
    });
  });

  // ─── Global error handler ────────────────────────────────────────────────

  app.setErrorHandler((error: unknown, request: FastifyRequest, reply: FastifyReply) => {
    if (error instanceof AppError) {
      error.traceId = request.traceId;
      logger.warn({
        err: error,
        trace_id: request.traceId,
        code: error.code,
        statusCode: error.statusCode,
      });
      return reply.status(error.statusCode).send(error.toJSON());
    }

    // Fastify validation errors
    if (
      typeof error === 'object' &&
      error !== null &&
      'validation' in error &&
      'statusCode' in error
    ) {
      const fastifyError = error as unknown as { statusCode: number; message: string };
      return reply.status(fastifyError.statusCode).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: fastifyError.message,
          trace_id: request.traceId,
        },
      });
    }

    // Unknown errors — never leak internals
    logger.error({ err: error, trace_id: request.traceId }, 'Unhandled error');
    return reply.status(500).send({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred',
        trace_id: request.traceId,
      },
    });
  });

  // ─── Routes ──────────────────────────────────────────────────────────────

  await app.register(healthRoutes);
  await app.register(authRoutes, { prefix: '/api/v1/auth' });
  await app.register(identityRoutes, { prefix: '/api/v1/users' });
  await app.register(walletRoutes, { prefix: '/api/v1/wallets' });
  await app.register(socialRoutes, { prefix: '/api/v1/users' });

  return app;
}
