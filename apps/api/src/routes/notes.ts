import { Hono } from "hono";
import { eq, and, desc } from "drizzle-orm";
import { schema } from "@shopg41/db";
import { db } from "../auth/index.js";
import { getUserId, getTenantId, tenantFilter } from "../lib/auth.js";
import { putObject, putBody } from "../lib/storage.js";

const notes = new Hono();

function makePreview(text: string): string {
  return (text || "").substring(0, 200).replace(/\s+/g, " ").trim();
}

async function getAccountByEmail(email: string, userId: string, tenantId: number | null) {
  const rows = await db
    .select()
    .from(schema.emailAccounts)
    .where(
      and(
        eq(schema.emailAccounts.userId, userId),
        eq(schema.emailAccounts.email, email),
        tenantFilter(schema.emailAccounts.tenantId, tenantId),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

async function getFirstAccount(userId: string, tenantId: number | null) {
  const rows = await db
    .select()
    .from(schema.emailAccounts)
    .where(
      and(
        eq(schema.emailAccounts.userId, userId),
        tenantFilter(schema.emailAccounts.tenantId, tenantId),
      ),
    )
    .orderBy(desc(schema.emailAccounts.createdAt))
    .limit(1);
  return rows[0] ?? null;
}

async function getFolderByName(accountId: string, name: string) {
  const rows = await db
    .select()
    .from(schema.folders)
    .where(
      and(eq(schema.folders.accountId, accountId), eq(schema.folders.name, name)),
    )
    .limit(1);
  return rows[0] ?? null;
}

notes.get("/", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  const tenantId = getTenantId(c);

  const rows = await db
    .select({ emails: schema.emails })
    .from(schema.emails)
    .innerJoin(schema.emailAccounts, eq(schema.emails.accountId, schema.emailAccounts.id))
    .innerJoin(schema.folders, eq(schema.emails.folderId, schema.folders.id))
    .where(
      and(
        eq(schema.emailAccounts.userId, userId),
        eq(schema.folders.name, "Notes"),
        tenantFilter(schema.emails.tenantId, tenantId),
      ),
    )
    .orderBy(desc(schema.emails.receivedAt));

  return c.json({ notes: rows.map((r) => r.emails) });
});

notes.post("/", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  const tenantId = getTenantId(c);

  const { from, title, text, html } = await c.req.json();
  if (!title?.trim()) return c.json({ error: "title is required" }, 400);

  const account = from
    ? await getAccountByEmail(from, userId, tenantId)
    : await getFirstAccount(userId, tenantId);
  if (!account) {
    return c.json(
      { error: "No email account found. Add one in Settings first." },
      400,
    );
  }

  let notesFolder = await getFolderByName(account.id, "Notes");
  if (!notesFolder) {
    const nId = crypto.randomUUID();
    await db.insert(schema.folders).values({
      id: nId,
      accountId: account.id,
      name: "Notes",
      syncUid: 6,
      uidValidity: Date.now(),
      tenantId,
    });
    notesFolder = { id: nId } as any;
  }

  const id = crypto.randomUUID();
  const r2Key = `notes/${account.id}/${id}.eml`;
  await putObject(r2Key, text || "", html || "");
  await putBody(r2Key, text || "", html || "");

  await db.insert(schema.emails).values({
    id,
    accountId: account.id,
    folderId: notesFolder.id,
    fromAddress: account.email,
    toAddress: account.email,
    subject: title.trim(),
    preview: makePreview(text || ""),
    bodyText: text || "",
    r2Key,
    size: (text || "").length,
    isRead: true,
    isStarred: false,
    isDeleted: false,
    isDraft: false,
    tenantId,
  });

  return c.json({ success: true, id });
});

export default notes;
