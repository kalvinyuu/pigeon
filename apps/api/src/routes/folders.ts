import { Hono } from "hono";
import { eq, and, asc } from "drizzle-orm";
import { schema } from "@shopg41/db";
import { db } from "../auth/index.js";
import { getUserId, getTenantId, tenantFilter } from "../lib/auth.js";

const folders = new Hono();

folders.get("/", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  const tenantId = getTenantId(c);

  const accountId = c.req.query("accountId");
  if (!accountId) return c.json({ error: "accountId is required" }, 400);

  const owned = await db
    .select({ id: schema.emailAccounts.id })
    .from(schema.emailAccounts)
    .where(
      and(
        eq(schema.emailAccounts.id, accountId),
        eq(schema.emailAccounts.userId, userId),
        tenantFilter(schema.emailAccounts.tenantId, tenantId),
      ),
    )
    .limit(1);
  if (owned.length === 0) return c.json({ error: "Account not found" }, 404);

  const rows = await db
    .select()
    .from(schema.folders)
    .where(
      and(
        eq(schema.folders.accountId, accountId),
        tenantFilter(schema.folders.tenantId, tenantId),
      ),
    )
    .orderBy(asc(schema.folders.syncUid));

  return c.json({ folders: rows });
});

export default folders;
