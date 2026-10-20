# Pigeon

Self-hosted email service running on Cloudflare Workers. Receive email on your own domains via Cloudflare Email Routing, send via AWS SES, with a Preact + Signals web client. Backed by PostgreSQL.

## Architecture

```
Browser (Preact + Signals)          Incoming Email
        │                                │
        ▼                                ▼
┌─────────────────┐           ┌──────────────────────┐
│  Frontend (SPA) │           │  Email Worker         │
│  port 5173      │           │  (CF Email Routing)   │
└────────┬────────┘           └──────────┬───────────┘
         │ /api/* (Vite proxy)           │
         ▼                               ▼
┌─────────────────────────────────────────────────────┐
│  API Worker (Hono)  port 3003                       │
│  ├─ better-auth       (auth, sessions, cookies)     │
│  ├─ AWS SESv2         (outbound email)              │
│  ├─ Email CRUD        (inbox, read, delete)         │
│  ├─ Chat              (channels, messages)          │
│  └─ Search            (Postgres FTS: tsvector+trgm) │
└────────────────────────┬────────────────────────────┘
                         │
                         ▼
              ┌────────────────────┐
              │  PostgreSQL        │
              │  (pg + node-pg)    │
              └────────────────────┘
                         │
                         ▼
              ┌────────────────────┐
              │  R2 Storage        │
              │  (email bodies)    │
              └────────────────────┘
```

## Tech Stack

| Layer           | Technology                                                                            |
| --------------- | ------------------------------------------------------------------------------------- |
| **Frontend**    | Preact 10 + `@preact/signals`, server state through the `@shopg41/ui` query bridge    |
| **Routing**     | `preact-router` (no React compat layer)                                               |
| **Auth**        | `better-auth` (email/password, cookie sessions) on server, vanilla client on frontend |
| **API**         | Hono running on Cloudflare Workers                                                    |
| **Database**    | PostgreSQL via `pg` (node-postgres) with Drizzle ORM                                  |
| **Email in**    | Cloudflare Email Routing Worker + `postal-mime`                                       |
| **Email out**   | AWS SESv2                                                                             |
| **Storage**     | Cloudflare R2 (raw email .eml files)                                                  |
| **Package mgr** | Bun workspaces + Turborepo                                                            |

## Prerequisites

- **Bun** ≥1.2 — [bun.sh](https://bun.sh)
- **Wrangler** — `npm install -g wrangler`
- **PostgreSQL** — any Postgres 14+ (localhost, RDS, Supabase, Crunchy, etc.)
- **Cloudflare account** — for Workers, R2, and Email Routing
- **(optional)** AWS account — for SES outbound sending

## Quick Start (local dev)

### 1. Install

```bash
bun install
```

### 2. Database

Pigeon uses the shared `@shopg41/db` schema. From the repo root:

```bash
bun run db:migrate
bun run db:rls
```

### 3. Environment

Create `.env` in the repo root. Bun loads it automatically for the local API
server; `wrangler dev` reads the same names from `apps/api/.dev.vars`.

```
DATABASE_URL=postgres://user:pass@localhost:5432/pigeon
BETTER_AUTH_SECRET=$(openssl rand -hex 32)
APP_URL=http://localhost:5173
AWS_ACCESS_KEY_ID=          # optional — skip to stub sending
AWS_SECRET_ACCESS_KEY=      # optional
AWS_REGION=us-east-1
```

### 4. Run

```bash
# Terminal 1 — API
cd apps/api && bun run dev     # → localhost:3003 (Bun + Hono)
# or: bun run dev:worker       # → localhost:8787 (wrangler, with CF bindings)

# Terminal 2 — Frontend
cd apps/frontend && bun run dev  # → localhost:5173
```

Open `http://localhost:5173`, register an account, and start using the inbox. Add a custom email domain in Settings.

## Deploy to Cloudflare

Use the automated deploy script:

```bash
./scripts/deploy.sh
```

It prompts for:

- Cloudflare Account ID & Zone ID
- Your email domain
- Postgres `DATABASE_URL`
- AWS SES credentials (optional)

Then it:

1. Creates an R2 bucket (`pigeon-storage`)
2. Sets wrangler secrets (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `AWS_*`)
3. Deploys the API worker
4. Deploys the email worker
5. Enables Email Routing on your zone via the CF API
6. Creates a catch-all route `*@yourdomain.com` → email worker

After deploy:

1. **Run `bun run db:migrate` and `bun run db:rls`** against your production Postgres
2. Open the deployed frontend and register
3. Add your domain email in **Settings**
4. Send a test email to `anything@yourdomain.com` — it should appear in your inbox

### Manual deploy

```bash
# API
cd apps/api
wrangler secret put DATABASE_URL
wrangler secret put BETTER_AUTH_SECRET
wrangler secret put AWS_ACCESS_KEY_ID     # optional
wrangler secret put AWS_SECRET_ACCESS_KEY  # optional
wrangler secret put AWS_REGION
wrangler deploy

# Email worker
cd apps/email-worker
wrangler secret put DATABASE_URL
wrangler deploy

# Then enable Email Routing in the Cloudflare dashboard:
# Email → Email Routing → Route Rules → catch-all → worker destination
```

## Project Structure

```
pigeon/
├── apps/
│   ├── api/                  # Hono API Worker
│   │   └── src/
│   │       ├── index.ts      # Hono app, auth and route mounting
│   │       ├── auth/index.ts # better-auth setup (email/password)
│   │       ├── routes/       # emails, accounts, search, chat, notes, todos, events
│   │       └── lib/          # storage, SES, MIME, attachments, delivery
│   ├── email-worker/         # CF Email Routing Worker
│   │   └── src/index.ts      # Receives email → parse (postal-mime) → R2 + Postgres
│   ├── frontend/             # Preact + Signals SPA
│   │   └── src/
│   │       ├── main.tsx      # Entry — preact-router setup
│   │       ├── stores/auth.ts        # Auth signals store (better-auth vanilla client)
│   │       ├── components/Layout.tsx  # Shell, nav, mailbox switcher, demo banner
│   │       └── pages/        # Login, Inbox, Email, Compose, Settings, Chat, Notes, Todos, Calendar
├── scripts/
│   └── deploy.sh             # One-command CF deploy with Email Routing setup
└── turbo.json                # Turborepo pipeline

The database schema, auth and design system live in the repo-level
`packages/db`, `packages/auth` and `packages/ui` workspaces.
```

## API Endpoints

### Auth (better-auth)

| Method | Path                      | Description     |
| ------ | ------------------------- | --------------- |
| POST   | `/api/auth/sign-up/email` | Register        |
| POST   | `/api/auth/sign-in/email` | Sign in         |
| POST   | `/api/auth/sign-out`      | Sign out        |
| GET    | `/api/auth/get-session`   | Current session |

### Emails

| Method | Path               | Description                                       |
| ------ | ------------------ | ------------------------------------------------- |
| GET    | `/api/emails`      | List emails (`?folderId=`, `?limit=`, `?offset=`) |
| GET    | `/api/emails/:id`  | Email detail + body from R2                       |
| POST   | `/api/emails/send` | Send via SES                                      |
| PATCH  | `/api/emails/:id`  | Mark read (`{ isRead: true }`)                    |
| DELETE | `/api/emails/:id`  | Delete                                            |

### Email Accounts

| Method | Path                | Description                       |
| ------ | ------------------- | --------------------------------- |
| GET    | `/api/accounts`     | List custom domain accounts       |
| POST   | `/api/accounts`     | Add account (`{ email, domain }`) |
| DELETE | `/api/accounts/:id` | Remove account                    |

### Chat

| Method | Path                              | Description    |
| ------ | --------------------------------- | -------------- |
| GET    | `/api/chat/channels`              | List channels  |
| POST   | `/api/chat/channels`              | Create channel |
| GET    | `/api/chat/channels/:id/messages` | List messages  |
| POST   | `/api/chat/channels/:id/messages` | Send message   |

### Other

| Method | Path           | Description                                                 |
| ------ | -------------- | ----------------------------------------------------------- |
| GET    | `/api/folders` | List folders (`?accountId=`)                                |
| GET    | `/api/search`  | Full-text search (Postgres tsvector + trigram, auth-scoped) |
| GET    | `/health`      | Health check                                                |

## How Email Routing Works

1. You own `yourdomain.com` on Cloudflare DNS
2. Cloudflare Email Routing is enabled for the zone
3. The email worker is deployed and bound as the catch-all destination
4. Someone sends mail to `anything@yourdomain.com`
5. CF forwards it to the worker
6. Worker parses it with `postal-mime`, looks up `email_accounts` by domain/email in Postgres
7. If found: stores raw `.eml` in R2, inserts metadata into Postgres
8. User sees it in their inbox via the API → frontend

## Database Tables

| Table            | Purpose                          |
| ---------------- | -------------------------------- |
| `user`           | better-auth user accounts        |
| `session`        | Auth sessions (cookies)          |
| `account`        | OAuth/credential accounts        |
| `verification`   | Email verification tokens        |
| `email_accounts` | Custom domain email mappings     |
| `folders`        | Inbox, Sent, Drafts, Trash, Junk |
| `emails`         | Email metadata (body in R2)      |
| `attachments`    | Email attachments (R2)           |
| `sent_emails`    | Outbound email log               |
| `chat_channels`  | Chat channels                    |
| `chat_messages`  | Chat messages                    |
| `chat_last_read` | Chat read state                  |
