import { createLogger } from '@web3social/logger';
import { sql } from '@web3social/db';
import { config } from '../../config/index.js';

const logger = createLogger('outbox-worker');

interface OutboxEvent {
  id: string;
  type: string;
  version: string;
  payload: unknown;
  actor_id: string | null;
  trace_id: string | null;
  status: string;
  attempts: number;
  last_error: string | null;
  deliver_at: Date;
  delivered_at: Date | null;
  created_at: Date;
}

type EventConsumer = (event: OutboxEvent) => Promise<void>;

class OutboxWorker {
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private isProcessing = false;
  private pollIntervalMs: number;
  private consumers: Map<string, EventConsumer> = new Map();

  constructor(pollIntervalMs: number = 1000) {
    this.pollIntervalMs = pollIntervalMs;
    this.registerDefaultConsumers();
  }

  private registerDefaultConsumers(): void {
    this.consumers.set('user.created', async (event) => {
      logger.info({ eventId: event.id, payload: event.payload }, 'User created — welcome notification placeholder');
    });

    this.consumers.set('user.followed', async (event) => {
      logger.info({ eventId: event.id, payload: event.payload }, 'User followed — notification placeholder');
    });

    this.consumers.set('user.blocked', async (event) => {
      logger.info({ eventId: event.id, payload: event.payload }, 'User blocked — feed invalidation placeholder');
    });

    this.consumers.set('wallet.linked', async (event) => {
      logger.info({ eventId: event.id, payload: event.payload }, 'Wallet linked');
    });

    this.consumers.set('profile.updated', async (event) => {
      logger.info({ eventId: event.id, payload: event.payload }, 'Profile updated');
    });

    this.consumers.set('security.token_theft_detected', async (event) => {
      logger.error({ eventId: event.id, payload: event.payload }, 'SECURITY: Token theft detected!');
    });
  }

  registerConsumer(eventType: string, consumer: EventConsumer): void {
    this.consumers.set(eventType, consumer);
  }

  private calculateBackoff(attempts: number): number {
    return Math.min(Math.pow(2, attempts), 3600);
  }

  private async poll(): Promise<void> {
    if (this.isProcessing) return;
    this.isProcessing = true;

    try {
      // Fetch pending events with SKIP LOCKED to allow multiple workers
      const events = await sql`
        SELECT * FROM outbox_events
        WHERE status = 'pending' AND deliver_at <= NOW()
        ORDER BY deliver_at ASC
        LIMIT 50
        FOR UPDATE SKIP LOCKED
      `;

      for (const row of events) {
        const event = row as unknown as OutboxEvent;

        // Idempotency check
        if (event.delivered_at !== null) continue;

        const consumer = this.consumers.get(event.type);
        if (!consumer) {
          logger.warn({ eventType: event.type, eventId: event.id }, 'No consumer registered for event type');
          // Still mark as delivered if no consumer
          await sql`
            UPDATE outbox_events
            SET status = 'delivered', delivered_at = NOW()
            WHERE id = ${event.id} AND delivered_at IS NULL
          `;
          continue;
        }

        try {
          await consumer(event);

          // Mark as delivered
          await sql`
            UPDATE outbox_events
            SET status = 'delivered', delivered_at = NOW()
            WHERE id = ${event.id} AND delivered_at IS NULL
          `;
        } catch (err) {
          const newAttempts = event.attempts + 1;
          const errorMessage = err instanceof Error ? err.message : 'Unknown error';

          if (newAttempts >= 10) {
            // Dead letter
            await sql`
              UPDATE outbox_events
              SET status = 'dead', attempts = ${newAttempts}, last_error = ${errorMessage}
              WHERE id = ${event.id}
            `;
            logger.error(
              { eventId: event.id, eventType: event.type, attempts: newAttempts },
              'Event moved to dead letter queue after 10 failed attempts',
            );
          } else {
            const backoffSeconds = this.calculateBackoff(newAttempts);
            await sql`
              UPDATE outbox_events
              SET attempts = ${newAttempts},
                  last_error = ${errorMessage},
                  deliver_at = NOW() + ${backoffSeconds + ' seconds'}::interval
              WHERE id = ${event.id}
            `;
            logger.warn(
              { eventId: event.id, attempts: newAttempts, retryInSeconds: backoffSeconds },
              'Event processing failed, will retry',
            );
          }
        }
      }
    } catch (err) {
      logger.error({ err }, 'Outbox polling error');
    } finally {
      this.isProcessing = false;
    }
  }

  start(): void {
    if (this.intervalId) return;
    logger.info({ pollIntervalMs: this.pollIntervalMs }, 'Starting outbox worker');
    this.intervalId = setInterval(() => void this.poll(), this.pollIntervalMs);
  }

  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
      logger.info('Outbox worker stopped');
    }
  }
}

export const outboxWorker = new OutboxWorker(config.outboxPollIntervalMs);
