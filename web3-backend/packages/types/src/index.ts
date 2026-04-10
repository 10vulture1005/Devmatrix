import { z } from 'zod';

// ─── User types ──────────────────────────────────────────────────────────────

export const UserStatus = z.enum(['active', 'suspended', 'deleted']);
export type UserStatus = z.infer<typeof UserStatus>;

export const ModerationStatus = z.enum(['none', 'shadowbanned', 'suspended']);
export type ModerationStatus = z.infer<typeof ModerationStatus>;

export const IdentityProvider = z.enum(['wallet', 'privy', 'email', 'farcaster']);
export type IdentityProvider = z.infer<typeof IdentityProvider>;

export const OutboxEventStatus = z.enum(['pending', 'delivered', 'failed', 'dead']);
export type OutboxEventStatus = z.infer<typeof OutboxEventStatus>;

// ─── JWT ─────────────────────────────────────────────────────────────────────

export interface JwtPayload {
  sub: string;
  roles: string[];
  session_id: string;
  iat?: number;
  exp?: number;
}

// ─── Request context ─────────────────────────────────────────────────────────

export interface RequestUser {
  userId: string;
  roles: string[];
  sessionId: string;
  traceId: string;
}

// ─── API response shapes ─────────────────────────────────────────────────────

export interface ApiResponse<T> {
  data: T;
}

export interface PaginatedResponse<T> {
  data: T[];
  nextCursor: string | null;
  total: number;
}

export interface HealthResponse {
  status: 'ok' | 'error';
  timestamp: string;
  services: {
    database: 'ok' | 'error';
    redis: 'ok' | 'error';
  };
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthResponse extends AuthTokens {
  user: {
    id: string;
    username: string;
    roles: string[];
  };
}

export interface NonceResponse {
  nonce: string;
  message: string;
}

export interface UserProfile {
  id: string;
  username: string;
  displayName: string | null;
  status: string;
  moderationStatus: string;
  roles: string[];
  profile: {
    bio: string | null;
    avatarUrl: string | null;
    websiteUrl: string | null;
    location: string | null;
    metadata: Record<string, unknown>;
  };
  createdAt: string;
}

export interface PublicUserProfile {
  id: string;
  username: string;
  displayName: string | null;
  profile: {
    bio: string | null;
    avatarUrl: string | null;
    websiteUrl: string | null;
    location: string | null;
  };
  createdAt: string;
}

export interface WalletInfo {
  id: string;
  address: string;
  chainId: number;
  isPrimary: boolean;
  verifiedAt: string;
  createdAt: string;
}

// ─── Zod schemas for validation ──────────────────────────────────────────────

export const evmAddressSchema = z
  .string()
  .regex(/^0x[a-fA-F0-9]{40}$/, 'Invalid EVM address')
  .transform((v) => v.toLowerCase());

export const usernameSchema = z
  .string()
  .min(3, 'Username must be at least 3 characters')
  .max(20, 'Username must be at most 20 characters')
  .regex(/^[a-zA-Z0-9_]+$/, 'Username must be alphanumeric with underscores only')
  .refine((v) => !v.startsWith('_') && !v.endsWith('_'), {
    message: 'Username cannot start or end with an underscore',
  });

export const RESERVED_USERNAMES = [
  'admin',
  'api',
  'support',
  'help',
  'system',
  'root',
  'null',
  'undefined',
  'me',
  'settings',
  'about',
] as const;

export const profileUpdateSchema = z.object({
  displayName: z.string().max(50, 'Display name must be at most 50 characters').optional(),
  bio: z.string().max(500, 'Bio must be at most 500 characters').optional(),
  avatarUrl: z.string().url('Invalid avatar URL').optional(),
  websiteUrl: z.string().url('Invalid website URL').optional(),
  location: z.string().max(100).optional(),
});
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;

export const checkUsernameSchema = z.object({
  username: usernameSchema,
});

export const walletVerifySchema = z.object({
  address: evmAddressSchema,
  signature: z.string().min(1, 'Signature is required'),
  nonce: z.string().min(1, 'Nonce is required'),
});

export const linkWalletSchema = z.object({
  address: evmAddressSchema,
  signature: z.string().min(1),
  nonce: z.string().min(1),
  chainId: z.number().int().positive(),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

export const paginationSchema = z.object({
  cursor: z.string().optional(),
  limit: z
    .string()
    .optional()
    .transform((v) => {
      const n = v ? parseInt(v, 10) : 20;
      return Math.min(Math.max(n, 1), 50);
    }),
});
