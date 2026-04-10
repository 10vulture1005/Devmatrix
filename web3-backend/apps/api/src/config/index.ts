import 'dotenv/config';

interface Config {
  nodeEnv: string;
  port: number;
  databaseUrl: string;
  redisUrl: string;
  jwtSecret: string;
  jwtRefreshSecret: string;
  jwtExpiresIn: string;
  jwtRefreshExpiresIn: string;
  appBaseUrl: string;
  appName: string;
  logLevel: string;
  outboxPollIntervalMs: number;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Required environment variable ${name} is not set`);
  }
  return value;
}

export const config: Config = {
  nodeEnv: process.env['NODE_ENV'] ?? 'development',
  port: parseInt(process.env['PORT'] ?? '3000', 10),
  databaseUrl: requireEnv('DATABASE_URL'),
  redisUrl: requireEnv('REDIS_URL'),
  jwtSecret: requireEnv('JWT_SECRET'),
  jwtRefreshSecret: requireEnv('JWT_REFRESH_SECRET'),
  jwtExpiresIn: process.env['JWT_EXPIRES_IN'] ?? '15m',
  jwtRefreshExpiresIn: process.env['JWT_REFRESH_EXPIRES_IN'] ?? '30d',
  appBaseUrl: process.env['APP_BASE_URL'] ?? 'http://localhost:3000',
  appName: process.env['APP_NAME'] ?? 'Web3Social',
  logLevel: process.env['LOG_LEVEL'] ?? 'info',
  outboxPollIntervalMs: parseInt(process.env['OUTBOX_POLL_INTERVAL_MS'] ?? '1000', 10),
};
