import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { eq } from 'drizzle-orm';
import { db, users, userProfiles, outboxEvents, sql } from '@web3social/db';
import { NotFoundError, ValidationError } from '@web3social/errors';
import {
  profileUpdateSchema,
  checkUsernameSchema,
  usernameSchema,
  RESERVED_USERNAMES,
  type UserProfile,
  type PublicUserProfile,
} from '@web3social/types';
import { authenticateRequest, optionalAuth } from '../../middleware/auth.middleware.js';
import { auditLog } from '../../middleware/audit.middleware.js';
import { readLimiter, writeLimiter } from '../../middleware/rate-limit.middleware.js';

export async function identityRoutes(app: FastifyInstance): Promise<void> {
  // ─── GET /me ─────────────────────────────────────────────────────────────

  app.get(
    '/me',
    { preHandler: [authenticateRequest, readLimiter] },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const userId = request.user!.userId;

      const [user] = await db
        .select()
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);

      if (!user) {
        throw new NotFoundError('user', userId);
      }

      const [profile] = await db
        .select()
        .from(userProfiles)
        .where(eq(userProfiles.userId, userId))
        .limit(1);

      const response: UserProfile = {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        status: user.status,
        moderationStatus: user.moderationStatus,
        roles: user.roles as string[],
        profile: {
          bio: profile?.bio ?? null,
          avatarUrl: profile?.avatarUrl ?? null,
          websiteUrl: profile?.websiteUrl ?? null,
          location: profile?.location ?? null,
          metadata: (profile?.metadata as Record<string, unknown>) ?? {},
        },
        createdAt: user.createdAt.toISOString(),
      };

      return reply.send(response);
    },
  );

  // ─── PATCH /me/profile ───────────────────────────────────────────────────

  app.patch(
    '/me/profile',
    {
      preHandler: [authenticateRequest, writeLimiter],
      onResponse: [auditLog('profile.update', 'user')],
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const parsed = profileUpdateSchema.safeParse(request.body);
      if (!parsed.success) {
        const firstError = parsed.error.errors[0];
        throw new ValidationError(
          firstError?.path.join('.') ?? 'body',
          firstError?.message ?? 'Validation failed',
        );
      }

      const userId = request.user!.userId;
      const { displayName, bio, avatarUrl, websiteUrl, location } = parsed.data;
      const now = new Date();

      await sql.begin(async (tx) => {
        // Update user display name if provided
        if (displayName !== undefined) {
          await tx`
            UPDATE users SET display_name = ${displayName}, updated_at = ${now}
            WHERE id = ${userId}
          `;
        }

        // Update profile
        const updateFields: Record<string, string | undefined> = {};
        if (bio !== undefined) updateFields['bio'] = bio;
        if (avatarUrl !== undefined) updateFields['avatar_url'] = avatarUrl;
        if (websiteUrl !== undefined) updateFields['website_url'] = websiteUrl;
        if (location !== undefined) updateFields['location'] = location;

        if (Object.keys(updateFields).length > 0) {
          const setClauses = Object.entries(updateFields)
            .map(([key, val]) => `${key} = '${val?.replace(/'/g, "''") ?? ''}'`)
            .join(', ');
          await tx.unsafe(`
            UPDATE user_profiles SET ${setClauses}, updated_at = '${now.toISOString()}'
            WHERE user_id = '${userId}'
          `);
        }

        // Outbox event
        await tx`
          INSERT INTO outbox_events (type, payload, actor_id)
          VALUES ('profile.updated', ${JSON.stringify({ userId, changes: parsed.data })}::jsonb, ${userId})
        `;
      });

      // Return updated profile
      const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
      const [profile] = await db.select().from(userProfiles).where(eq(userProfiles.userId, userId)).limit(1);

      const response: UserProfile = {
        id: user!.id,
        username: user!.username,
        displayName: user!.displayName,
        status: user!.status,
        moderationStatus: user!.moderationStatus,
        roles: user!.roles as string[],
        profile: {
          bio: profile?.bio ?? null,
          avatarUrl: profile?.avatarUrl ?? null,
          websiteUrl: profile?.websiteUrl ?? null,
          location: profile?.location ?? null,
          metadata: (profile?.metadata as Record<string, unknown>) ?? {},
        },
        createdAt: user!.createdAt.toISOString(),
      };

      return reply.send(response);
    },
  );

  // ─── POST /check-username ────────────────────────────────────────────────

  app.post('/check-username', async (request: FastifyRequest, reply: FastifyReply) => {
    const parsed = checkUsernameSchema.safeParse(request.body);
    if (!parsed.success) {
      const firstError = parsed.error.errors[0];
      throw new ValidationError(
        firstError?.path.join('.') ?? 'username',
        firstError?.message ?? 'Validation failed',
      );
    }

    const { username } = parsed.data;

    // Check reserved list
    if ((RESERVED_USERNAMES as readonly string[]).includes(username.toLowerCase())) {
      return reply.send({ available: false, username });
    }

    // Check DB (case-insensitive)
    const [existing] = await sql`
      SELECT id FROM users WHERE LOWER(username) = LOWER(${username}) LIMIT 1
    `;

    return reply.send({ available: !existing, username });
  });

  // ─── GET /:username ──────────────────────────────────────────────────────

  app.get(
    '/:username',
    { preHandler: [optionalAuth, readLimiter] },
    async (
      request: FastifyRequest<{ Params: { username: string } }>,
      reply: FastifyReply,
    ) => {
      const { username } = request.params;

      const [user] = await sql`
        SELECT * FROM users WHERE LOWER(username) = LOWER(${username}) LIMIT 1
      `;

      if (!user) {
        throw new NotFoundError('user', username);
      }

      const typedUser = user as Record<string, unknown>;
      if (typedUser['deleted_at'] || typedUser['status'] === 'deleted') {
        throw new NotFoundError('user', username);
      }

      // Shadowban: visible to the user themselves, invisible to others
      // (but we still return the profile normally — shadowban is invisible)

      const userId = typedUser['id'] as string;
      const [profile] = await db
        .select()
        .from(userProfiles)
        .where(eq(userProfiles.userId, userId))
        .limit(1);

      const response: PublicUserProfile = {
        id: userId,
        username: typedUser['username'] as string,
        displayName: (typedUser['display_name'] as string) ?? null,
        profile: {
          bio: profile?.bio ?? null,
          avatarUrl: profile?.avatarUrl ?? null,
          websiteUrl: profile?.websiteUrl ?? null,
          location: profile?.location ?? null,
        },
        createdAt: (typedUser['created_at'] as Date).toISOString(),
      };

      return reply.send(response);
    },
  );
}
