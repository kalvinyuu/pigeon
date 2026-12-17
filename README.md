# Pigeon

Self-hosted email service: a Bun server on `shopg41box` serves the API and web client, a Cloudflare Email Routing Worker receives mail on your domains, and AWS SES sends. Backed by PostgreSQL.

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
│  API (Hono, Bun)    port 3003                       │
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
| **API**         | Hono on Bun (`shopg41box`); the Worker only handles inbound email                     |
| **Database**    | PostgreSQL via `pg` (node-postgres) with Drizzle ORM                                  |
| **Email in**    | Cloudflare Email Routing Worker + `postal-mime`                                       |
| **Email out**   | AWS SESv2                                                                             |
| **Storage**     | Cloudflare R2 (raw email .eml files)                                                  |
| **Package mgr** | Bun workspaces + Turborepo                                                            |

## Prerequisites

- **Bun** ≥1.2 — [bun.sh](https://bun.sh)
- **Wrangler** — only to deploy the inbound email worker (`npm install -g wrangler`)
- **PostgreSQL** — any Postgres 14+ (localhost, RDS, Supabase, Crunchy, etc.)
- **Cloudflare account** — for R2 and Email Routing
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
server.

```
DATABASE_URL=postgres://postgres:password@localhost:5433/dev_db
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

# Terminal 2 — Frontend
cd apps/frontend && bun run dev  # → localhost:5173
```

Open `http://localhost:5173`, register an account, and start using the inbox. Add a custom email domain in Settings.

## Mail server sync (JMAP)

Pigeon can mirror a real mailbox instead of (or as well as) receiving via
Cloudflare Email Routing. Point an account at a JMAP server — Stalwart on
`shopg41box` is the default — and the box server's cron pulls mail, calendars
and the address book every minute:

- **Inbound/sync:** `Email/changes`, `Mailbox/changes`, `CalendarEvent/changes`
  and `ContactCard/changes` since the last state. Raw messages are downloaded,
  parsed with `postal-mime`, stored in R2 and inserted into Postgres. A missing
  state triggers a backfill (1000 messages in 50-message pages, 1000 events).
- **Outbound:** external recipients still go through SES. The same raw MIME is
  imported into the server's Sent folder so every client sees the message.
  Mail to a local pigeon account is delivered into pigeon's own store.
- **Flags and deletes:** read/star/move/delete write back to JMAP first, so the
  next sync does not undo them.
- **Calendars and contacts** are read-only in pigeon (`/api/calendar/events`,
  `/api/address-book`); edit them in the mail client.

Connect an account in **Settings → Email Accounts → Connect mail server** with
the server URL, the full email address and an app password. Credentials are
sealed with `INTEGRATIONS_MASTER_KEY`; they are never returned by the API.

The cron stores its account registry and per-account state in the
`SYNC_STATE_FILE` JSON file (`/srv/pigeon/data/sync-state.json` on the box), and
only opens Neon/R2 when a JMAP state actually changed, so an idle mailbox does
not keep the shared database awake.

| Variable                  | Purpose                                                              |
| ------------------------- | -------------------------------------------------------------------- |
| `JMAP_URL`                | Default server, e.g. `https://mail.shopg41.com`                      |
| `INTEGRATIONS_MASTER_KEY` | AES-256-GCM key for stored app passwords (`openssl rand -base64 32`) |
| `SYNC_STATE_FILE`         | Account registry + `sinceState` tokens (JSON on disk)                |

The old Cloudflare Email Routing worker is still deployed and still handles any
domain whose MX still points at Cloudflare.

## Hot leads (Explee)

Pigeon is also the CRM for outreach hot leads. A second cron on the box
(`*/10 * * * *`) calls Explee's `GET /public/api/v1/autogtm/hot-leads` and
upserts each lead into the personal `leads` table, matched on `person_id`, so a
lead who replies again updates in place instead of duplicating. The poll cursor
(`became_hot_at`) lives in the sync-state file, so an empty poll never touches
Postgres.

The **Leads** page lists them newest-hot first with the reply that made them
hot. "Sync now" runs the same function immediately.

| Variable            | Purpose                          |
| ------------------- | -------------------------------- |
| `EXPLEE_API_KEY`    | Explee API key                   |
| `EXPLEE_PROJECT_ID` | Project to poll, default `79137` |

Leads are keyed to the pigeon user who owns the first mailbox, not to a tenant:
pigeon runs on its own hostname where no tenant resolves.

## Deploy to shopg41box

Pigeon runs as a Bun binary behind Caddy, like the other apps:

```bash
# from the repo root
bash deploy/deploy.sh pigeon
```

It builds the frontend, compiles `apps/api/src/server.ts`, rsyncs `/srv/pigeon`,
installs `pigeon.service` (port 3003) and restarts it. The box reads
`pigeon/.env.production`; the script refuses without it. Caddy serves
`pigeon.shopg41.com` and the `shopg41.com/pigeon/` mount.

The inbound **email worker** is still Cloudflare-only:

```bash
cd apps/email-worker
wrangler secret put DATABASE_URL
wrangler deploy
# Then: Email → Email Routing → Route Rules → catch-all → worker destination
```

## Project Structure

```
pigeon/
├── apps/
│   ├── api/                  # Hono API (Bun on shopg41box)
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
