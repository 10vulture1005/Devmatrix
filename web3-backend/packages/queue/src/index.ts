import { Queue, Worker, type Job, type WorkerOptions, type QueueOptions } from 'bullmq';
import { getRedisClient, pingRedis, closeRedisConnection } from './client.js';
import type Redis from 'ioredis';

export function createQueue<TData>(name: string, opts?: Partial<QueueOptions>): Queue<TData> {
  const connection = getRedisClient();
  return new Queue<TData>(name, {
    connection: connection as unknown as Redis,
    defaultJobOptions: {
      removeOnComplete: 1000,
      removeOnFail: 5000,
      attempts: 3,
      backoff: {
        type: 'exponential',
        delay: 1000,
      },
    },
    ...opts,
  });
}

export function createWorker<TData>(
  name: string,
  processor: (job: Job<TData>) => Promise<void>,
  opts?: Partial<WorkerOptions>,
): Worker<TData> {
  const connection = getRedisClient();
  return new Worker<TData>(name, processor, {
    connection: connection as unknown as Redis,
    concurrency: 5,
    ...opts,
  });
}

export { getRedisClient, pingRedis, closeRedisConnection };
export { Queue, Worker, type Job } from 'bullmq';
