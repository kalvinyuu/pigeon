import { and, eq, desc, or } from "drizzle-orm";
import { schema } from "@shopg41/db";
import { db } from "../auth/index.js";
import { tenantFilter } from "./auth.js";

const normalize = (addr: string) => (addr || "").trim().toLowerCase();

export async function captureContactFromEmail(
  email: string,
  name: string | null,
  tenantId: number | null,
  originalEmailId?: string | null,
): Promise<number | null> {
  const addr = normalize(email);
  if (!addr || !addr.includes("@")) return null;
  // contacts.tenant_id is NOT NULL, so there is no row we could write without a
  // tenant. Bail before the queries: eq(column, null) would match nothing and
  // the insert would fail on the constraint.
  if (tenantId == null) return null;

  const own = await db
    .select({ id: schema.emailAccounts.id })
    .from(schema.emailAccounts)
    .where(
      and(
        or(
          eq(schema.emailAccounts.email, addr),
          eq(schema.emailAccounts.domain, addr.split("@")[1]),
        ),
        eq(schema.emailAccounts.tenantId, tenantId),
      ),
    )
    .limit(1);
  if (own.length > 0) return null;

  const existing = await db
    .select()
    .from(schema.contacts)
    .where(
      and(eq(schema.contacts.email, addr), eq(schema.contacts.tenantId, tenantId)),
    )
    .limit(1);

  const now = new Date();
  if (existing[0]) {
    const c = existing[0];
    const updates: Record<string, any> = { lastActivity: now, updatedAt: now };
    if (!c.name && name) updates.name = name;
    if (!c.originalEmailId && originalEmailId)
      updates.originalEmailId = originalEmailId;
    await db.update(schema.contacts).set(updates).where(eq(schema.contacts.id, c.id));
    return c.id;
  }

  const rows = await db
    .insert(schema.contacts)
    .values({
      tenantId: tenantId as number,
      email: addr,
      name: name || null,
      source: "email",
      originalEmailId: originalEmailId || null,
      lastActivity: now,
    })
    .returning({ id: schema.contacts.id });
  return rows[0]?.id ?? null;
}

export async function contactEmails(
  contactEmail: string,
  tenantId: number | null,
  limit = 50,
): Promise<any[]> {
  const addr = normalize(contactEmail);
  const rows = await db
    .select()
    .from(schema.emails)
    .innerJoin(schema.emailAccounts, eq(schema.emails.accountId, schema.emailAccounts.id))
    .where(
      and(
        or(eq(schema.emails.fromAddress, addr), eq(schema.emails.toAddress, addr)),
        tenantFilter(schema.emails.tenantId, tenantId),
        eq(schema.emails.isDeleted, false),
      ),
    )
    .orderBy(desc(schema.emails.receivedAt))
    .limit(limit);
  return rows;
}
