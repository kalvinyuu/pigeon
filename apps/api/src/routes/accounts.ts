import { Hono } from "hono";
import { eq, and } from "drizzle-orm";
import { schema } from "@shopg41/db";
import { db } from "../auth/index.js";
import { getUserId, getTenantId, tenantFilter } from "../lib/auth.js";
import { deleteObjects } from "../lib/storage.js";

const accounts = new Hono();

accounts.get("/", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  const tenantId = getTenantId(c);

  const rows = await db
    .select()
    .from(schema.emailAccounts)
    .where(
      and(
        eq(schema.emailAccounts.userId, userId),
        tenantFilter(schema.emailAccounts.tenantId, tenantId),
      ),
    )
    .orderBy(schema.emailAccounts.createdAt);

  return c.json({ accounts: rows });
});

accounts.post("/", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  const tenantId = getTenantId(c);

  const { email, domain, isCatchAll } = await c.req.json();

  const existing = await db
    .select({ id: schema.emailAccounts.id })
    .from(schema.emailAccounts)
    .where(eq(schema.emailAccounts.email, email))
    .limit(1);
  if (existing.length > 0) return c.json({ error: "Email already exists" }, 400);

  const id = crypto.randomUUID();
  await db.insert(schema.emailAccounts).values({
    id,
    userId,
    email,
    domain,
    isCatchAll: isCatchAll ?? false,
    tenantId,
  });

  const defaultFolders = [
    { name: "Inbox", syncUid: 1 },
    { name: "Sent", syncUid: 2 },
    { name: "Drafts", syncUid: 3 },
    { name: "Trash", syncUid: 4 },
    { name: "Junk", syncUid: 5 },
    { name: "Notes", syncUid: 6 },
  ];

  for (const folder of defaultFolders) {
    await db.insert(schema.folders).values({
      id: crypto.randomUUID(),
      accountId: id,
      name: folder.name,
      syncUid: folder.syncUid,
      uidValidity: Date.now(),
      tenantId,
    });
  }

  return c.json({ success: true, id });
});

// Manual approval. There is no domain-control check behind this: the owner of
// the mailbox confirms the address themselves. `is_verified` is advisory — the
// email worker accepts mail for any matching account row.
accounts.post("/:id/verify", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  const tenantId = getTenantId(c);
  const id = c.req.param("id");

  const owned = await db
    .select({ id: schema.emailAccounts.id })
    .from(schema.emailAccounts)
    .where(
      and(
        eq(schema.emailAccounts.id, id),
        eq(schema.emailAccounts.userId, userId),
        tenantFilter(schema.emailAccounts.tenantId, tenantId),
      ),
    )
    .limit(1);
  if (owned.length === 0) return c.json({ error: "Not found" }, 404);

  await db
    .update(schema.emailAccounts)
    .set({ isVerified: true, updatedAt: new Date() })
    .where(eq(schema.emailAccounts.id, id));

  return c.json({ success: true, isVerified: true });
});

accounts.delete("/:id", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  const tenantId = getTenantId(c);
  const id = c.req.param("id");

  const owned = await db
    .select({ id: schema.emailAccounts.id })
    .from(schema.emailAccounts)
    .where(
      and(
        eq(schema.emailAccounts.id, id),
        eq(schema.emailAccounts.userId, userId),
        tenantFilter(schema.emailAccounts.tenantId, tenantId),
      ),
    )
    .limit(1);
  if (owned.length === 0) return c.json({ error: "Not found" }, 404);

  const emailRows = await db
    .select({ r2Key: schema.emails.r2Key })
    .from(schema.emails)
    .where(eq(schema.emails.accountId, id));
  const attRows = await db
    .select({ r2Key: schema.attachments.r2Key })
    .from(schema.attachments)
    .innerJoin(schema.emails, eq(schema.attachments.emailId, schema.emails.id))
    .where(eq(schema.emails.accountId, id));
  const sentRows = await db
    .select({ r2Key: schema.sentEmails.r2Key })
    .from(schema.sentEmails)
    .where(eq(schema.sentEmails.accountId, id));

  const keys = [
    ...emailRows.map((r) => r.r2Key),
    ...attRows.map((r) => r.r2Key),
    ...sentRows.map((r) => r.r2Key),
  ].filter((key): key is string => Boolean(key));

  await deleteObjects(keys);
  await db.delete(schema.emailAccounts).where(eq(schema.emailAccounts.id, id));
  return c.json({ success: true });
});

export default accounts;
