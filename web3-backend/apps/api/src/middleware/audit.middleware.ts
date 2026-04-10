import type { FastifyRequest, FastifyReply } from 'fastify';
import { db, auditLogs } from '@web3social/db';
import { createLogger } from '@web3social/logger';

const logger = createLogger('audit');

export function auditLog(action: string, resourceType: string) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    // Only log successful responses
    if (reply.statusCode >= 400) return;

    try {
      const actorId = request.user?.userId ?? null;
      const resourceId = extractResourceId(request, reply);
      const userAgent = request.headers['user-agent'] ?? null;

      await db.insert(auditLogs).values({
        actorId,
        action,
        resourceType,
        resourceId,
        ip: request.ip,
        userAgent,
        traceId: request.traceId,
      });
    } catch (err) {
      // Never throw from audit — log failures must not break the request
      logger.error({ err, action, resourceType, trace_id: request.traceId }, 'Audit log failed');
    }
  };
}

function extractResourceId(request: FastifyRequest, reply: FastifyReply): string {
  // Try to extract from params
  const params = request.params as Record<string, string | undefined>;
  if (params['id']) return params['id'];
  if (params['username']) return params['username'];
  if (params['address']) return params['address'];

  // Try to extract from response body
  try {
    const payload = reply.getSerializationFunction
      ? undefined
      : (reply as unknown as { payload?: string }).payload;
    if (typeof payload === 'string') {
      const parsed: unknown = JSON.parse(payload);
      if (typeof parsed === 'object' && parsed !== null && 'id' in parsed) {
        return String((parsed as { id: unknown }).id);
      }
    }
  } catch {
    // Ignore parse errors
  }

  return 'unknown';
}
