import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { eq, and, isNull, ne } from 'drizzle-orm';
import { db, users, follows, blocks, mutes, outboxEvents, sql } from '@web3social/db';
import { NotFoundError, BusinessError, ValidationError } from '@web3social/errors';
import { paginationSchema, type PaginatedResponse, type PublicUserProfile } from '@web3social/types';
import { authenticateRequest, optionalAuth } from '../../middleware/auth.middleware.js';
import { writeLimiter, readLimiter } from '../../middleware/rate-limit.middleware.js';

export async function socialRoutes(app: FastifyInstance): Promise<void> {
  // ─── POST /:username/follow ──────────────────────────────────────────────

  app.post(
    '/:username/follow',
    { preHandler: [authenticateRequest, writeLimiter] },
    async (
      request: FastifyRequest<{ Params: { username: string } }>,
      reply: FastifyReply,
    ) => {
      const userId = request.user!.userId;
      const { username } = request.params;

      // Look up target
      const [target] = await sql`
        SELECT id FROM users WHERE LOWER(username) = LOWER(${username}) AND deleted_at IS NULL LIMIT 1
      `;
      if (!target) throw new NotFoundError('user', username);
      const targetId = target.id as string;

      if (targetId === userId) {
        throw new BusinessError('CANNOT_FOLLOW_SELF', 'You cannot follow yourself');
      }

      // Check if blocked
      const [blocked] = await sql`
        SELECT id FROM blocks WHERE blocker_id = ${targetId} AND blocked_id = ${userId} LIMIT 1
      `;
      if (blocked) {
        throw new BusinessError('BLOCKED', 'You are blocked by this user');
      }

      // Check existing follow
      const [existingFollow] = await sql`
        SELECT id, deleted_at FROM follows
        WHERE follower_id = ${userId} AND following_id = ${targetId}
        LIMIT 1
      `;

      if (existingFollow && !existingFollow.deleted_at) {
        // Already following — idempotent
        return reply.send({ following: true });
      }

      if (existingFollow && existingFollow.deleted_at) {
        // Restore soft-deleted follow
        await sql.begin(async (tx) => {
          await tx`UPDATE follows SET deleted_at = NULL WHERE id = ${existingFollow.id as string}`;
          await tx`
            INSERT INTO outbox_events (type, payload, actor_id)
            VALUES ('user.followed', ${JSON.stringify({ followerId: userId, followingId: targetId })}::jsonb, ${userId})
          `;
        });
      } else {
        // New follow
        await sql.begin(async (tx) => {
          await tx`
            INSERT INTO follows (follower_id, following_id)
            VALUES (${userId}, ${targetId})
          `;
          await tx`
            INSERT INTO outbox_events (type, payload, actor_id)
            VALUES ('user.followed', ${JSON.stringify({ followerId: userId, followingId: targetId })}::jsonb, ${userId})
          `;
        });
      }

      return reply.send({ following: true });
    },
  );

  // ─── DELETE /:username/follow ────────────────────────────────────────────

  app.delete(
    '/:username/follow',
    { preHandler: [authenticateRequest, writeLimiter] },
    async (
      request: FastifyRequest<{ Params: { username: string } }>,
      reply: FastifyReply,
    ) => {
      const userId = request.user!.userId;
      const { username } = request.params;

      const [target] = await sql`
        SELECT id FROM users WHERE LOWER(username) = LOWER(${username}) AND deleted_at IS NULL LIMIT 1
      `;
      if (!target) {
        return reply.send({ following: false });
      }
      const targetId = target.id as string;

      // Soft delete
      await sql`
        UPDATE follows SET deleted_at = NOW()
        WHERE follower_id = ${userId} AND following_id = ${targetId} AND deleted_at IS NULL
      `;

      return reply.send({ following: false });
    },
  );

  // ─── GET /:username/followers ────────────────────────────────────────────

  app.get(
    '/:username/followers',
    { preHandler: [optionalAuth, readLimiter] },
    async (
      request: FastifyRequest<{ Params: { username: string }; Querystring: { cursor?: string; limit?: string } }>,
      reply: FastifyReply,
    ) => {
      const { username } = request.params;
      const parsed = paginationSchema.safeParse(request.query);
      const limit = parsed.success ? parsed.data.limit : 20;
      const cursor = parsed.success ? parsed.data.cursor : undefined;

      const [target] = await sql`
        SELECT id FROM users WHERE LOWER(username) = LOWER(${username}) AND deleted_at IS NULL LIMIT 1
      `;
      if (!target) throw new NotFoundError('user', username);
      const targetId = target.id as string;

      let cursorDate: Date | null = null;
      let cursorId: string | null = null;
      if (cursor) {
        try {
          const decoded = JSON.parse(Buffer.from(cursor, 'base64').toString('utf-8')) as {
            created_at: string;
            id: string;
          };
          cursorDate = new Date(decoded.created_at);
          cursorId = decoded.id;
        } catch {
          // Ignore invalid cursor
        }
      }

      // Build query
      let followerRows: Array<Record<string, unknown>>;
      if (cursorDate && cursorId) {
        followerRows = await sql`
          SELECT u.id, u.username, u.display_name, u.created_at, f.created_at as follow_date
          FROM follows f
          JOIN users u ON f.follower_id = u.id
          WHERE f.following_id = ${targetId}
            AND f.deleted_at IS NULL
            AND u.deleted_at IS NULL
            AND (f.created_at, u.id) < (${cursorDate}, ${cursorId})
          ORDER BY f.created_at DESC, u.id DESC
          LIMIT ${limit + 1}
        `;
      } else {
        followerRows = await sql`
          SELECT u.id, u.username, u.display_name, u.created_at, f.created_at as follow_date
          FROM follows f
          JOIN users u ON f.follower_id = u.id
          WHERE f.following_id = ${targetId}
            AND f.deleted_at IS NULL
            AND u.deleted_at IS NULL
          ORDER BY f.created_at DESC, u.id DESC
          LIMIT ${limit + 1}
        `;
      }

      // Filter out blocked users if requester is authenticated
      if (request.user) {
        const blockedIds = await sql`
          SELECT blocked_id FROM blocks WHERE blocker_id = ${request.user.userId}
        `;
        const blockedSet = new Set(blockedIds.map((b) => b.blocked_id as string));
        followerRows = followerRows.filter((r) => !blockedSet.has(r.id as string));
      }

      const hasMore = followerRows.length > limit;
      if (hasMore) followerRows.pop();

      // Get total count
      const [countResult] = await sql`
        SELECT COUNT(*) as count FROM follows
        WHERE following_id = ${targetId} AND deleted_at IS NULL
      `;
      const total = parseInt(String(countResult?.count ?? '0'), 10);

      let nextCursor: string | null = null;
      if (hasMore && followerRows.length > 0) {
        const last = followerRows[followerRows.length - 1]!;
        nextCursor = Buffer.from(
          JSON.stringify({ created_at: (last.follow_date as Date).toISOString(), id: last.id }),
        ).toString('base64');
      }

      const data: PublicUserProfile[] = followerRows.map((r) => ({
        id: r.id as string,
        username: r.username as string,
        displayName: (r.display_name as string) ?? null,
        profile: { bio: null, avatarUrl: null, websiteUrl: null, location: null },
        createdAt: (r.created_at as Date).toISOString(),
      }));

      const response: PaginatedResponse<PublicUserProfile> = { data, nextCursor, total };
      return reply.send(response);
    },
  );

  // ─── GET /:username/following ────────────────────────────────────────────

  app.get(
    '/:username/following',
    { preHandler: [optionalAuth, readLimiter] },
    async (
      request: FastifyRequest<{ Params: { username: string }; Querystring: { cursor?: string; limit?: string } }>,
      reply: FastifyReply,
    ) => {
      const { username } = request.params;
      const parsed = paginationSchema.safeParse(request.query);
      const limit = parsed.success ? parsed.data.limit : 20;
      const cursor = parsed.success ? parsed.data.cursor : undefined;

      const [target] = await sql`
        SELECT id FROM users WHERE LOWER(username) = LOWER(${username}) AND deleted_at IS NULL LIMIT 1
      `;
      if (!target) throw new NotFoundError('user', username);
      const targetId = target.id as string;

      let cursorDate: Date | null = null;
      let cursorId: string | null = null;
      if (cursor) {
        try {
          const decoded = JSON.parse(Buffer.from(cursor, 'base64').toString('utf-8')) as {
            created_at: string;
            id: string;
          };
          cursorDate = new Date(decoded.created_at);
          cursorId = decoded.id;
        } catch {
          // Ignore invalid cursor
        }
      }

      let followingRows: Array<Record<string, unknown>>;
      if (cursorDate && cursorId) {
        followingRows = await sql`
          SELECT u.id, u.username, u.display_name, u.created_at, f.created_at as follow_date
          FROM follows f
          JOIN users u ON f.following_id = u.id
          WHERE f.follower_id = ${targetId}
            AND f.deleted_at IS NULL
            AND u.deleted_at IS NULL
            AND (f.created_at, u.id) < (${cursorDate}, ${cursorId})
          ORDER BY f.created_at DESC, u.id DESC
          LIMIT ${limit + 1}
        `;
      } else {
        followingRows = await sql`
          SELECT u.id, u.username, u.display_name, u.created_at, f.created_at as follow_date
          FROM follows f
          JOIN users u ON f.following_id = u.id
          WHERE f.follower_id = ${targetId}
            AND f.deleted_at IS NULL
            AND u.deleted_at IS NULL
          ORDER BY f.created_at DESC, u.id DESC
          LIMIT ${limit + 1}
        `;
      }

      if (request.user) {
        const blockedIds = await sql`
          SELECT blocked_id FROM blocks WHERE blocker_id = ${request.user.userId}
        `;
        const blockedSet = new Set(blockedIds.map((b) => b.blocked_id as string));
        followingRows = followingRows.filter((r) => !blockedSet.has(r.id as string));
      }

      const hasMore = followingRows.length > limit;
      if (hasMore) followingRows.pop();

      const [countResult] = await sql`
        SELECT COUNT(*) as count FROM follows
        WHERE follower_id = ${targetId} AND deleted_at IS NULL
      `;
      const total = parseInt(String(countResult?.count ?? '0'), 10);

      let nextCursor: string | null = null;
      if (hasMore && followingRows.length > 0) {
        const last = followingRows[followingRows.length - 1]!;
        nextCursor = Buffer.from(
          JSON.stringify({ created_at: (last.follow_date as Date).toISOString(), id: last.id }),
        ).toString('base64');
      }

      const data: PublicUserProfile[] = followingRows.map((r) => ({
        id: r.id as string,
        username: r.username as string,
        displayName: (r.display_name as string) ?? null,
        profile: { bio: null, avatarUrl: null, websiteUrl: null, location: null },
        createdAt: (r.created_at as Date).toISOString(),
      }));

      const response: PaginatedResponse<PublicUserProfile> = { data, nextCursor, total };
      return reply.send(response);
    },
  );

  // ─── POST /:username/block ──────────────────────────────────────────────

  app.post(
    '/:username/block',
    { preHandler: [authenticateRequest, writeLimiter] },
    async (
      request: FastifyRequest<{ Params: { username: string } }>,
      reply: FastifyReply,
    ) => {
      const userId = request.user!.userId;
      const { username } = request.params;

      const [target] = await sql`
        SELECT id FROM users WHERE LOWER(username) = LOWER(${username}) AND deleted_at IS NULL LIMIT 1
      `;
      if (!target) throw new NotFoundError('user', username);
      const targetId = target.id as string;

      if (targetId === userId) {
        throw new BusinessError('CANNOT_BLOCK_SELF', 'You cannot block yourself');
      }

      await sql.begin(async (tx) => {
        // Upsert block
        await tx`
          INSERT INTO blocks (blocker_id, blocked_id)
          VALUES (${userId}, ${targetId})
          ON CONFLICT DO NOTHING
        `;

        // Soft-delete follows in both directions
        await tx`
          UPDATE follows SET deleted_at = NOW()
          WHERE ((follower_id = ${userId} AND following_id = ${targetId})
            OR (follower_id = ${targetId} AND following_id = ${userId}))
            AND deleted_at IS NULL
        `;

        // Outbox event
        await tx`
          INSERT INTO outbox_events (type, payload, actor_id)
          VALUES ('user.blocked', ${JSON.stringify({ blockerId: userId, blockedId: targetId })}::jsonb, ${userId})
        `;
      });

      return reply.send({ blocked: true });
    },
  );

  // ─── DELETE /:username/block ─────────────────────────────────────────────

  app.delete(
    '/:username/block',
    { preHandler: [authenticateRequest, writeLimiter] },
    async (
      request: FastifyRequest<{ Params: { username: string } }>,
      reply: FastifyReply,
    ) => {
      const userId = request.user!.userId;
      const { username } = request.params;

      const [target] = await sql`
        SELECT id FROM users WHERE LOWER(username) = LOWER(${username}) AND deleted_at IS NULL LIMIT 1
      `;
      if (!target) return reply.send({ blocked: false });
      const targetId = target.id as string;

      await sql`DELETE FROM blocks WHERE blocker_id = ${userId} AND blocked_id = ${targetId}`;

      return reply.send({ blocked: false });
    },
  );

  // ─── POST /:username/mute ──────────────────────────────────────────────

  app.post(
    '/:username/mute',
    { preHandler: [authenticateRequest, writeLimiter] },
    async (
      request: FastifyRequest<{ Params: { username: string } }>,
      reply: FastifyReply,
    ) => {
      const userId = request.user!.userId;
      const { username } = request.params;

      const [target] = await sql`
        SELECT id FROM users WHERE LOWER(username) = LOWER(${username}) AND deleted_at IS NULL LIMIT 1
      `;
      if (!target) throw new NotFoundError('user', username);
      const targetId = target.id as string;

      // Upsert mute
      await sql`
        INSERT INTO mutes (muter_id, muted_id, muted_type)
        VALUES (${userId}, ${targetId}, 'user')
        ON CONFLICT DO NOTHING
      `;

      return reply.send({ muted: true });
    },
  );

  // ─── DELETE /:username/mute ──────────────────────────────────────────────

  app.delete(
    '/:username/mute',
    { preHandler: [authenticateRequest, writeLimiter] },
    async (
      request: FastifyRequest<{ Params: { username: string } }>,
      reply: FastifyReply,
    ) => {
      const userId = request.user!.userId;
      const { username } = request.params;

      const [target] = await sql`
        SELECT id FROM users WHERE LOWER(username) = LOWER(${username}) AND deleted_at IS NULL LIMIT 1
      `;
      if (!target) return reply.send({ muted: false });
      const targetId = target.id as string;

      await sql`DELETE FROM mutes WHERE muter_id = ${userId} AND muted_id = ${targetId}`;

      return reply.send({ muted: false });
    },
  );

  // ─── GET /me/blocks ──────────────────────────────────────────────────────

  app.get(
    '/me/blocks',
    { preHandler: [authenticateRequest, readLimiter] },
    async (
      request: FastifyRequest<{ Querystring: { cursor?: string; limit?: string } }>,
      reply: FastifyReply,
    ) => {
      const userId = request.user!.userId;
      const parsed = paginationSchema.safeParse(request.query);
      const limit = parsed.success ? parsed.data.limit : 20;

      const blockedRows = await sql`
        SELECT u.id, u.username, u.display_name, u.created_at
        FROM blocks b
        JOIN users u ON b.blocked_id = u.id
        WHERE b.blocker_id = ${userId}
        ORDER BY b.created_at DESC
        LIMIT ${limit}
      `;

      const data: PublicUserProfile[] = blockedRows.map((r) => ({
        id: r.id as string,
        username: r.username as string,
        displayName: (r.display_name as string) ?? null,
        profile: { bio: null, avatarUrl: null, websiteUrl: null, location: null },
        createdAt: (r.created_at as Date).toISOString(),
      }));

      const [countResult] = await sql`
        SELECT COUNT(*) as count FROM blocks WHERE blocker_id = ${userId}
      `;

      return reply.send({
        data,
        nextCursor: null,
        total: parseInt(String(countResult?.count ?? '0'), 10),
      });
    },
  );

  // ─── GET /me/mutes ──────────────────────────────────────────────────────

  app.get(
    '/me/mutes',
    { preHandler: [authenticateRequest, readLimiter] },
    async (
      request: FastifyRequest<{ Querystring: { cursor?: string; limit?: string } }>,
      reply: FastifyReply,
    ) => {
      const userId = request.user!.userId;
      const parsed = paginationSchema.safeParse(request.query);
      const limit = parsed.success ? parsed.data.limit : 20;

      const mutedRows = await sql`
        SELECT u.id, u.username, u.display_name, u.created_at
        FROM mutes m
        JOIN users u ON m.muted_id = u.id
        WHERE m.muter_id = ${userId}
        ORDER BY m.created_at DESC
        LIMIT ${limit}
      `;

      const data: PublicUserProfile[] = mutedRows.map((r) => ({
        id: r.id as string,
        username: r.username as string,
        displayName: (r.display_name as string) ?? null,
        profile: { bio: null, avatarUrl: null, websiteUrl: null, location: null },
        createdAt: (r.created_at as Date).toISOString(),
      }));

      const [countResult] = await sql`
        SELECT COUNT(*) as count FROM mutes WHERE muter_id = ${userId}
      `;

      return reply.send({
        data,
        nextCursor: null,
        total: parseInt(String(countResult?.count ?? '0'), 10),
      });
    },
  );
}
