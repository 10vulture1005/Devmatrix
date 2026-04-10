# Web3Social — Backend

A Web3-native social platform backend built with **Fastify**, **Drizzle ORM**, and **TypeScript** in a pnpm monorepo.

## Architecture

```
web3/
├── apps/
│   └── api/              # Fastify REST API server
├── packages/
│   ├── db/               # Drizzle ORM schema, migrations, DB client
│   ├── errors/           # Shared AppError classes
│   ├── logger/           # Pino structured logger
│   ├── queue/            # ioredis + BullMQ factories
│   └── types/            # Shared TypeScript types & Zod schemas
├── docker-compose.yml    # Postgres 16, Redis 7, Adminer
├── pnpm-workspace.yaml
└── tsconfig.json         # Strict TypeScript base config
```

## Prerequisites

- **Node.js** ≥ 20
- **pnpm** ≥ 9
- **Docker** & Docker Compose (for Postgres + Redis)

## Quick Start

### 1. Install dependencies
```bash
cd web3
pnpm install
```

### 2. Set up environment
```bash
cp .env.example .env
# Edit .env with your values (defaults work with Docker Compose)
```

### 3. Start infrastructure
```bash
docker compose up -d
```

### 4. Run migrations
```bash
pnpm migrate:generate
pnpm migrate
```

### 5. Start the dev server
```bash
pnpm dev
```

The API will be available at `http://localhost:3000`.

### 6. Verify
```bash
curl http://localhost:3000/health
```

## API Endpoints

### Health
| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Health check (DB + Redis) |

### Auth
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/v1/auth/nonce` | Get sign-in nonce |
| POST | `/api/v1/auth/wallet/verify` | Verify wallet signature |
| POST | `/api/v1/auth/refresh` | Refresh access token |
| POST | `/api/v1/auth/logout` | Logout current session |
| POST | `/api/v1/auth/logout-all` | Logout all sessions |

### Identity
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/v1/users/me` | Get current user |
| PATCH | `/api/v1/users/me/profile` | Update profile |
| POST | `/api/v1/users/check-username` | Check username availability |
| GET | `/api/v1/users/:username` | Get public profile |

### Wallets
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/v1/wallets` | List user wallets |
| POST | `/api/v1/wallets` | Link new wallet |
| DELETE | `/api/v1/wallets/:address` | Unlink wallet |
| PATCH | `/api/v1/wallets/:address/primary` | Set primary wallet |

### Social
| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/v1/users/:username/follow` | Follow user |
| DELETE | `/api/v1/users/:username/follow` | Unfollow user |
| GET | `/api/v1/users/:username/followers` | List followers |
| GET | `/api/v1/users/:username/following` | List following |
| POST | `/api/v1/users/:username/block` | Block user |
| DELETE | `/api/v1/users/:username/block` | Unblock user |
| POST | `/api/v1/users/:username/mute` | Mute user |
| DELETE | `/api/v1/users/:username/mute` | Unmute user |
| GET | `/api/v1/users/me/blocks` | List blocked users |
| GET | `/api/v1/users/me/mutes` | List muted users |

## Scripts

| Command | Description |
|---------|-------------|
| `pnpm dev` | Start API in watch mode |
| `pnpm build` | Build all packages |
| `pnpm test` | Run all tests |
| `pnpm typecheck` | Type check all packages |
| `pnpm lint` | Lint all packages |
| `pnpm migrate` | Run Drizzle migrations |
| `pnpm migrate:generate` | Generate Drizzle migrations |

## Tech Stack

- **Runtime**: Node.js 20+ with TypeScript (strict mode)
- **Framework**: Fastify
- **ORM**: Drizzle ORM
- **Database**: PostgreSQL 16
- **Cache/Queue**: Redis 7 (ioredis + BullMQ)
- **Auth**: Wallet-based (ethers.js) + JWT
- **Validation**: Zod
- **Testing**: Vitest
- **Linting**: ESLint + Prettier
