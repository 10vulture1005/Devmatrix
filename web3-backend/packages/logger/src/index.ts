import pino from 'pino';

const isProduction = process.env['NODE_ENV'] === 'production';
const logLevel = process.env['LOG_LEVEL'] ?? 'info';

const baseOptions: pino.LoggerOptions = {
  level: logLevel,
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: {
    level(label: string) {
      return { level: label };
    },
  },
  base: {
    service: process.env['APP_NAME'] ?? 'web3social',
    environment: process.env['NODE_ENV'] ?? 'development',
  },
};

const devTransport: pino.TransportSingleOptions = {
  target: 'pino-pretty',
  options: {
    colorize: true,
    translateTime: 'SYS:standard',
    ignore: 'pid,hostname',
  },
};

const rootLogger = pino({
  ...baseOptions,
  ...(isProduction ? {} : { transport: devTransport }),
});

export function createLogger(module: string): pino.Logger {
  return rootLogger.child({ module });
}

export { rootLogger };
export type { Logger } from 'pino';
