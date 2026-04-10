import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { pingDatabase } from '@web3social/db';
import { pingRedis } from '@web3social/queue';
import type { HealthResponse } from '@web3social/types';

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get('/health', async (_request: FastifyRequest, reply: FastifyReply) => {
    const [dbOk, redisOk] = await Promise.all([pingDatabase(), pingRedis()]);

    const response: HealthResponse = {
      status: dbOk && redisOk ? 'ok' : 'error',
      timestamp: new Date().toISOString(),
      services: {
        database: dbOk ? 'ok' : 'error',
        redis: redisOk ? 'ok' : 'error',
      },
    };

    const statusCode = dbOk && redisOk ? 200 : 503;
    return reply.status(statusCode).send(response);
  });
}
