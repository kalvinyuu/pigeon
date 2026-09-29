import { AsyncLocalStorage } from "node:async_hooks";
import { drizzle } from "drizzle-orm/neon-http";
import { sql, type SQL } from "drizzle-orm";
import { neon } from "@neondatabase/serverless";
import * as schema from "@shopg41/db/schema";

type AnyDb = ReturnType<typeof drizzle>;
type QueryDb = AnyDb;

// Mirrors packages/db's tenant context, but for the Neon HTTP/WebSocket
// drivers used on Cloudflare Workers (pg + TCP pools are unavailable there).
// While set, every `db.*` call made via `createDb`'s proxy delegates to the
// tenant transaction, so RLS policies apply.
const tenantContext = new AsyncLocalStorage<QueryDb | null>();
// Deliberate cross-tenant work. Wins over tenantContext, same precedence as
// packages/db.
const platformContext = new AsyncLocalStorage<QueryDb | null>();

export function createDb(databaseUrl: string) {
  const base = drizzle(neon(databaseUrl), { schema });
  const proxy = new Proxy(base, {
    get(target, prop) {
      const ctx = platformContext.getStore() ?? tenantContext.getStore();
      const src = ctx ?? target;
      const value = Reflect.get(src, prop, src);
      return typeof value === "function" ? value.bind(src) : value;
    },
  }) as typeof base;
  return proxy;
}

export function resolveDatabaseUrl(): string {
  return (
    process.env.DATABASE_URL ||
    process.env.DATABASE_URL_LOCAL ||
    process.env.DATABASE_URL_PROD!
  );
}

export function resolveTenantDatabaseUrl(): string {
  return process.env.TENANT_DATABASE_URL || resolveDatabaseUrl();
}

// Runs `fn` inside a tenant-scoped transaction so `set_config('app.tenant_id')`
// + RLS apply. The Neon HTTP driver has no interactive transactions, so when a
// non-owner TENANT_DATABASE_URL is configured we open a short-lived WebSocket
// Pool for the request (Neon requires Pool/Client to live within one handler)
// and run a real transaction on it. Until that role is configured, the two-phase
// RLS model applies and `fn` runs without a tenant transaction — same behavior
// as the owner-role pg path.
export function withTenant<T>(tenantId: number, fn: () => Promise<T> | T): Promise<T> {
  if (tenantContext.getStore()) return Promise.resolve(fn());

  const tenantUrl = process.env.TENANT_DATABASE_URL;
  if (!tenantUrl) return Promise.resolve(fn());

  return runScopedTransaction(
    tenantUrl,
    sql`select set_config('app.tenant_id', ${String(tenantId)}, true)`,
    tenantContext,
    fn,
  );
}

/**
 * Deliberate cross-tenant work: a transaction carrying `app.scope='platform'`,
 * which the RLS policies admit. Same contract as packages/db's withPlatform —
 * every call site must be a reviewable one. Audit with:
 *   grep -rn "withPlatform(" --include=*.ts .
 * The Neon HTTP driver has no interactive transactions, so this opens the same
 * short-lived WebSocket Pool that withTenant uses.
 */
export function withPlatform<T>(fn: () => Promise<T> | T): Promise<T> {
  if (platformContext.getStore()) return Promise.resolve(fn());

  return runScopedTransaction(
    process.env.TENANT_DATABASE_URL || resolveDatabaseUrl(),
    sql`select set_config('app.scope', 'platform', true)`,
    platformContext,
    fn,
  );
}

async function runScopedTransaction<T>(
  url: string,
  scope: SQL,
  ctx: AsyncLocalStorage<QueryDb | null>,
  fn: () => Promise<T> | T,
): Promise<T> {
  const { Pool, neonConfig } = await import("@neondatabase/serverless");
  const { drizzle: drizzleWs } = await import("drizzle-orm/neon-serverless");

  if (typeof WebSocket !== "undefined") {
    neonConfig.webSocketConstructor = WebSocket;
  }

  const pool = new Pool({ connectionString: url });
  try {
    const wsDb = drizzleWs(pool, { schema });
    return await wsDb.transaction(async (tx) => {
      await tx.execute(scope);
      return ctx.run(tx as unknown as QueryDb, () => fn());
    });
  } finally {
    await pool.end();
  }
}

export const db = createDb(resolveDatabaseUrl());

export { schema };
export * from "@shopg41/db/schema";
export type { InferSelectModel, InferInsertModel } from "drizzle-orm";
