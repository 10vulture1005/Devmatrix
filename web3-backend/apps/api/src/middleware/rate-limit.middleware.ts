import type { FastifyRequest, FastifyReply } from 'fastify';
import { getRedisClient } from '@web3social/queue';
import { RateLimitError } from '@web3social/errors';

const SLIDING_WINDOW_SCRIPT = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local clearBefore = now - window
redis.call('ZREMRANGEBYSCORE', key, 0, clearBefore)
local count = redis.call('ZCARD', key)
if count >= limit then
  return -1
end
redis.call('ZADD', key, now, now .. math.random())
redis.call('EXPIRE', key, window)
return count + 1
`;

interface RateLimiterOptions {
  limit: number;
  windowSeconds: number;
  keyFn: (request: FastifyRequest) => string;
}

export function createRateLimiter(opts: RateLimiterOptions) {
  return async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    const redis = getRedisClient();
    const key = `ratelimit:${opts.keyFn(request)}`;
    const now = Date.now();

    const result = await redis.eval(
      SLIDING_WINDOW_SCRIPT,
      1,
      key,
      now.toString(),
      (opts.windowSeconds * 1000).toString(),
      opts.limit.toString(),
    );

    if (result === -1) {
      throw new RateLimitError(opts.windowSeconds);
    }
  };
}

export const authLimiter = createRateLimiter({
  limit: 10,
  windowSeconds: 60,
  keyFn: (request) => `auth:${request.ip}`,
});

export const writeLimiter = createRateLimiter({
  limit: 60,
  windowSeconds: 60,
  keyFn: (request) => `write:${request.user?.userId ?? request.ip}`,
});

export const readLimiter = createRateLimiter({
  limit: 300,
  windowSeconds: 60,
  keyFn: (request) => `read:${request.user?.userId ?? request.ip}`,
});
