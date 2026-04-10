import { drizzle } from 'drizzle-orm/postgres-js';
import {
  pgTable,
  uuid,
  text,
  timestamp,
  serial,
  integer,
  boolean,
  jsonb,
  index,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import { sql as drizzleSql, relations } from 'drizzle-orm';
import { sql } from './client.js';

// ─── DB instance ─────────────────────────────────────────────────────────────

export const db = drizzle(sql);

// ─── Ping table (Phase 0 verification) ──────────────────────────────────────

export const ping = pgTable('ping', {
  id: serial('id').primaryKey(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── Users ───────────────────────────────────────────────────────────────────

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().default(drizzleSql`gen_random_uuid()`),
    username: text('username').unique().notNull(),
    displayName: text('display_name'),
    status: text('status').notNull().default('active'),
    moderationStatus: text('moderation_status').notNull().default('none'),
    roles: jsonb('roles').notNull().default(drizzleSql`'["user"]'::jsonb`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => ({
    usernameIdx: uniqueIndex('users_username_idx').on(table.username),
    statusCreatedAtIdx: index('users_status_created_at_idx').on(table.status, table.createdAt),
    moderationStatusIdx: index('users_moderation_status_idx')
      .on(table.moderationStatus)
      .where(drizzleSql`${table.moderationStatus} != 'none'`),
  }),
);

// ─── User Profiles ───────────────────────────────────────────────────────────

export const userProfiles = pgTable('user_profiles', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  bio: text('bio'),
  avatarUrl: text('avatar_url'),
  websiteUrl: text('website_url'),
  location: text('location'),
  metadata: jsonb('metadata').notNull().default(drizzleSql`'{}'::jsonb`),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── External Identities ────────────────────────────────────────────────────

export const externalIdentities = pgTable(
  'external_identities',
  {
    id: uuid('id').primaryKey().default(drizzleSql`gen_random_uuid()`),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    providerId: text('provider_id').notNull(),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    userIdIdx: index('external_identities_user_id_idx').on(table.userId),
    providerProviderIdIdx: uniqueIndex('external_identities_provider_provider_id_idx').on(
      table.provider,
      table.providerId,
    ),
  }),
);

// ─── Wallet Addresses ────────────────────────────────────────────────────────

export const walletAddresses = pgTable(
  'wallet_addresses',
  {
    id: uuid('id').primaryKey().default(drizzleSql`gen_random_uuid()`),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    address: text('address').unique().notNull(),
    chainId: integer('chain_id').notNull(),
    isPrimary: boolean('is_primary').notNull().default(false),
    verifiedAt: timestamp('verified_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    userIdIdx: index('wallet_addresses_user_id_idx').on(table.userId),
    addressIdx: uniqueIndex('wallet_addresses_address_idx').on(table.address),
  }),
);

// ─── Sessions ────────────────────────────────────────────────────────────────

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().default(drizzleSql`gen_random_uuid()`),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    refreshTokenHash: text('refresh_token_hash').unique().notNull(),
    deviceInfo: text('device_info'),
    ip: text('ip'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    userIdRevokedIdx: index('sessions_user_id_revoked_at_idx').on(table.userId, table.revokedAt),
  }),
);

// ─── User Roles (audit trail) ────────────────────────────────────────────────

export const userRoles = pgTable('user_roles', {
  id: uuid('id').primaryKey().default(drizzleSql`gen_random_uuid()`),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  role: text('role').notNull(),
  grantedBy: uuid('granted_by').references(() => users.id),
  grantedAt: timestamp('granted_at', { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
});

// ─── Outbox Events ──────────────────────────────────────────────────────────

export const outboxEvents = pgTable(
  'outbox_events',
  {
    id: uuid('id').primaryKey().default(drizzleSql`gen_random_uuid()`),
    type: text('type').notNull(),
    version: text('version').notNull().default('1'),
    payload: jsonb('payload').notNull(),
    actorId: uuid('actor_id'),
    traceId: text('trace_id'),
    status: text('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    deliverAt: timestamp('deliver_at', { withTimezone: true }).notNull().defaultNow(),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    pendingDeliverAtIdx: index('outbox_events_pending_deliver_at_idx')
      .on(table.status, table.deliverAt)
      .where(drizzleSql`${table.status} = 'pending'`),
  }),
);

// ─── Audit Logs ──────────────────────────────────────────────────────────────

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').primaryKey().default(drizzleSql`gen_random_uuid()`),
    actorId: uuid('actor_id'),
    action: text('action').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id').notNull(),
    changes: jsonb('changes'),
    ip: text('ip'),
    userAgent: text('user_agent'),
    traceId: text('trace_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    actorCreatedIdx: index('audit_logs_actor_created_idx').on(table.actorId, table.createdAt),
    resourceIdx: index('audit_logs_resource_idx').on(table.resourceType, table.resourceId),
  }),
);

// ─── Follows ─────────────────────────────────────────────────────────────────

export const follows = pgTable(
  'follows',
  {
    id: uuid('id').primaryKey().default(drizzleSql`gen_random_uuid()`),
    followerId: uuid('follower_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    followingId: uuid('following_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (table) => ({
    followerDeletedIdx: index('follows_follower_deleted_idx').on(
      table.followerId,
      table.deletedAt,
    ),
    followingDeletedIdx: index('follows_following_deleted_idx').on(
      table.followingId,
      table.deletedAt,
    ),
  }),
);

// ─── Blocks ──────────────────────────────────────────────────────────────────

export const blocks = pgTable('blocks', {
  id: uuid('id').primaryKey().default(drizzleSql`gen_random_uuid()`),
  blockerId: uuid('blocker_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  blockedId: uuid('blocked_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── Mutes ───────────────────────────────────────────────────────────────────

export const mutes = pgTable('mutes', {
  id: uuid('id').primaryKey().default(drizzleSql`gen_random_uuid()`),
  muterId: uuid('muter_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  mutedId: uuid('muted_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  mutedType: text('muted_type').notNull().default('user'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ─── Relations ───────────────────────────────────────────────────────────────

export const usersRelations = relations(users, ({ one, many }) => ({
  profile: one(userProfiles, {
    fields: [users.id],
    references: [userProfiles.userId],
  }),
  externalIdentities: many(externalIdentities),
  walletAddresses: many(walletAddresses),
  sessions: many(sessions),
  roles: many(userRoles),
}));

export const userProfilesRelations = relations(userProfiles, ({ one }) => ({
  user: one(users, {
    fields: [userProfiles.userId],
    references: [users.id],
  }),
}));

export const externalIdentitiesRelations = relations(externalIdentities, ({ one }) => ({
  user: one(users, {
    fields: [externalIdentities.userId],
    references: [users.id],
  }),
}));

export const walletAddressesRelations = relations(walletAddresses, ({ one }) => ({
  user: one(users, {
    fields: [walletAddresses.userId],
    references: [users.id],
  }),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, {
    fields: [sessions.userId],
    references: [users.id],
  }),
}));

// Re-export db client utilities
export { sql, pingDatabase, closeDatabaseConnection } from './client.js';
