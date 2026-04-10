import { config } from './config/index.js';
import { buildApp } from './app.js';
import { createLogger } from '@web3social/logger';
import { closeDatabaseConnection } from '@web3social/db';
import { closeRedisConnection } from '@web3social/queue';
import { outboxWorker } from './infrastructure/outbox.worker.js';

const logger = createLogger('server');

async function main(): Promise<void> {
  const app = await buildApp();

  // Start outbox worker in non-test environments
  if (config.nodeEnv !== 'test') {
    outboxWorker.start();
    logger.info('Outbox worker started');
  }

  try {
    await app.listen({ port: config.port, host: '0.0.0.0' });
    logger.info(`Server listening on port ${config.port}`);
  } catch (err) {
    logger.fatal({ err }, 'Failed to start server');
    process.exit(1);
  }

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}. Shutting down gracefully...`);
    outboxWorker.stop();
    await app.close();
    await closeDatabaseConnection();
    await closeRedisConnection();
    logger.info('Shutdown complete');
    process.exit(0);
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

void main();
