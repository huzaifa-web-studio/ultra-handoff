# Handoff

A client-facing project delivery and approval platform for agencies, freelancers, and service-based teams. Handoff provides a shared workspace where service providers and clients can agree on project scope, communicate expectations, review completed work, and formally approve deliveries.

Handoff is not a project management tool. It focuses on the relationship between the team delivering the work and the client receiving it.

## Tech Stack

| Layer | Technology |
|---|---|
| Runtime | Bun 1.4.3 |
| Orchestration | Nx 23.2 |
| Backend | Elysia, Drizzle ORM, PostgreSQL 18 |
| Frontend | TanStack Start (React 19, Vite 8, Nitro 3) |
| UI | shadcn/ui (Tailwind CSS 4, aria-sera style) |
| Linting | Biome 2.4 |
| Containers | Docker + Docker Compose |

## Project Structure

```
ultra-handoff/
├── apps/
│   ├── api/          — Elysia REST API (Bun, port 3001)
│   └── web/          — TanStack Start SPA (React 19, port 3000)
├── packages/
│   ├── ui/           — shadcn/ui component library
│   ├── biome-config/ — shared Biome config
│   └── tsconfig/     — shared TypeScript configs
├── compose.yaml      — production Docker stack
├── compose.dev.yaml  — development Docker stack with hot reload
├── opencode.json     — MCP server config + permissions
├── RULES.md          — all coding rules (25 rules)
├── PRODUCT.md        — product overview and vision
└── AGENTS.md         — architecture, tech stack, conventions
```

## Running the Project

### With Docker (recommended)

```bash
# Development (hot reload, watch mode)
bun run docker:dev

# Production
bun run docker:prod
```

Development runs on `http://localhost:3000` (web) and `http://localhost:3001` (api). Postgres is available on port 5432.

To stop:

```bash
bun run docker:dev:down   # development
bun run docker:prod:down  # production
```

### Without Docker

```bash
# Install dependencies
bun install

# Run API (port 3001)
cd apps/api && bun run dev

# Run Web (port 3000) — in a separate terminal
cd apps/web && bun run dev
```

### Environment Setup

Development and production use separate env files:

```bash
# Development (localhost, Mailpit, admin/admin storage credentials)
cp .env.example.dev .env.dev

# Production (every secret and public URL is required)
cp .env.example .env
```

The compose scripts pass the right file explicitly:

- `bun run docker:dev` uses `.env.dev`
- `bun run docker:prod` uses `.env`

If you run Docker Compose by hand, pass the file yourself:

```bash
docker compose --env-file .env.dev -f compose.dev.yaml up --build --watch
docker compose --env-file .env -f compose.yaml up -d --build
```

Compose cannot select its own interpolation env file from inside a compose file. The file is chosen by the CLI flag `--env-file` or by the `COMPOSE_ENV_FILES` environment variable. That is why the commands above include it.

Key variables: `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `WEB_PORT`, `API_PORT`, `VITE_API_URL`. In `.env.dev`, point `SMTP_HOST` to `mailpit` and `SMTP_PORT` to `1025` to capture mail locally.

`compose.yaml` has no defaults for secrets or public URLs. Every required value is documented in `.env.example`, and `docker compose --env-file .env config` fails with the name of the first missing one.

### Database

```bash
# Generate migration from schema changes
bun run db:generate

# Apply migrations (also refreshes the app_tenant table grants)
bun run db:migrate

# Push schema directly (dev only)
cd apps/api && bun run db:push

# Open Drizzle Studio
bun run db:studio
```

## Services

### Development stack (`compose.dev.yaml`)

| Service | Purpose | Access |
|---|---|---|
| `web` | TanStack Start SPA | http://localhost:3000 |
| `api` | Elysia REST API | http://localhost:3001 (loopback only) |
| `postgres` | PostgreSQL 18 database | `localhost:5432` |
| `redis` | Better Auth sessions and BullMQ job queues | `localhost:6379` |
| `seaweedfs` | S3-compatible object storage (all-in-one) | S3 API http://localhost:8333, master http://localhost:9333 |
| `mailpit` | Captures outgoing email for testing | UI http://localhost:8025, SMTP `localhost:1025` |
| `redis-insight` | Web GUI for browsing Redis | http://localhost:5540 |
| `db-studio` | Drizzle Studio database browser | https://local.drizzle.studio?host=localhost |
| `migrate` | One-shot schema migration job | n/a |

Dev-only API dashboards (mounted only when `NODE_ENV=development`):

| Dashboard | URL | Purpose |
|---|---|---|
| OpenAPI | http://localhost:3001/openapi | Interactive docs for the Elysia routes |
| Better Auth reference | http://localhost:3001/api/auth/reference | Docs for auth endpoints and plugins |
| Bull Board | http://localhost:3001/bull-board | BullMQ queue monitoring |

These dashboards are not mounted in production and return 404 there.

**Drizzle Studio:** the browser may ask for permission to access apps or devices on your local network. Allow it, otherwise the page stays on "Connecting to the Drizzle Kit on localhost:4983". Port 4983 is the local bridge; the UI itself is served from `local.drizzle.studio`.

**Mailpit:** in development the API sends email to Mailpit by default (`SMTP_HOST=mailpit`, `SMTP_PORT=1025`). Open http://localhost:8025 to read captured messages. Override `SMTP_HOST` in `.env` to test a real SMTP server.

Verification, password reset and account deletion emails are queued through BullMQ, not sent inline. A captured message can take a moment to appear in Mailpit, and the job is visible in Bull Board while it runs. Sessions, verification tokens and auth rate limit counters are stored in Redis through Better Auth's secondary storage, with a copy of each session kept in Postgres.

### Production stack (`compose.yaml`)

| Service | Purpose | Exposure |
|---|---|---|
| `web` | TanStack Start SPA (Nitro) | `WEB_PORT` (3000) |
| `api` | Compiled Elysia binary | `API_PORT` (3001) |
| `postgres` | PostgreSQL 18 database | Internal only |
| `redis` | Sessions and queues | Internal only |
| `seaweedfs` | S3-compatible object storage | Internal only |
| `migrate` | Runs migrations before API starts | n/a |

Production uses two Docker networks:

- `ultra-backend`: `postgres`, `redis`, `seaweedfs`, `migrate`, `api`
- `ultra-frontend`: `api`, `web`

The `web` container can only reach `api`. It cannot resolve or connect to the database, Redis, or object storage. SeaweedFS ports are not published in production.

### Production deployment checklist

`compose.yaml` fails closed. Every value below is required, and
`docker compose --env-file .env config` refuses to run while one is missing.
The API repeats the check at startup and lists every missing variable in one
error.

- [ ] `POSTGRES_PASSWORD` and `POSTGRES_APP_PASSWORD` are long random values, different from each other and from the development defaults.
- [ ] `BETTER_AUTH_SECRET` is a long random value, for example from `openssl rand -base64 48`.
- [ ] `BETTER_AUTH_URL` is the public API origin.
- [ ] `WEB_URL` is the public web origin.
- [ ] `VITE_API_URL` is the public API origin and shares the registrable domain with `WEB_URL`, so the session cookie stays same-site. The web container uses the same value to build the Content-Security-Policy.
- [ ] `S3_PUBLIC_ENDPOINT` is a browser reachable reverse proxy in front of SeaweedFS that preserves the `Host` header. The web container also reads it, because the shell CSP has to allow presigned uploads to that origin.
- [ ] `S3_ALLOWED_ORIGINS` is the exact web origin.
- [ ] `S3_ACCESS_KEY` and `S3_SECRET_KEY` are strong values, different from the development `admin` pair. The API and SeaweedFS read the same pair.
- [ ] `docker compose --env-file .env config` succeeds.
- [ ] After `bun run docker:prod`, `GET /bull-board` and `GET /openapi` return 404.
- [ ] The web bundle points at the configured API origin, not at `localhost`.
- [ ] `curl -I` on the web origin returns `Referrer-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` and a `Content-Security-Policy` that names the API and storage origins.
- [ ] `GET /favicon.ico` returns 200 and the browser console has no CSP violations. Upload, sign in and the realtime stream still work.

## Building

```bash
# Build all projects (Nx graph-aware)
bunx nx run-many -t build

# Build API only (compiles to standalone binary)
bunx nx run api:build

# Build Web only (Nitro bundle)
bunx nx run web:build
```

## Linting & Formatting

```bash
bun run check    # Biome check (lint + format)
bun run format   # Biome format --write
bun run lint     # Biome lint only
```

## Documentation

- `PRODUCT.md` — product overview, problem, solution, vision
- `AGENTS.md` — architecture, tech stack, design system, conventions
- `RULES.md` — all coding rules (25 rules)

## License

MIT
