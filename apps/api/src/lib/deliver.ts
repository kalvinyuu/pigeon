import { and, eq, or } from "drizzle-orm";
import { schema } from "@shopg41/db";
import { db } from "../auth/index.js";
import { putObject, putBody } from "./storage.js";
import { attachToEmail, type PendingAttachment } from "./attachments.js";

type Account = typeof schema.emailAccounts.$inferSelect;

const normalize = (addr: string) => (addr || "").trim().toLowerCase();

function makePreview(text: string): string {
  return (text || "").substring(0, 200).replace(/\s+/g, " ").trim();
}

export function computeThreadId(
  accountId: string,
  fromAddr: string,
  toAddr: string,
  subject: string
): string {
  const normSubject = (subject || "")
    .replace(/^(re|fwd?):\s*/i, "")
    .trim()
    .toLowerCase();
  const participants = [fromAddr.toLowerCase(), toAddr.toLowerCase()].sort().join("|");
  return `${accountId}:${normSubject}:${participants}`;
}

async function getInboxFolder(accountId: string, tenantId: number | null) {
  const rows = await db
    .select({ id: schema.folders.id })
    .from(schema.folders)
    .where(
      and(eq(schema.folders.accountId, accountId), eq(schema.folders.name, "Inbox")),
    )
    .limit(1);
  if (rows[0]) return rows[0].id;
  const id = crypto.randomUUID();
  await db.insert(schema.folders).values({
    id,
    accountId,
    name: "Inbox",
    syncUid: 1,
    uidValidity: Date.now(),
    tenantId,
  });
  return id;
}

export async function resolveLocalAccounts(
  recipients: string[],
): Promise<Map<string, Account>> {
  const addrs = [...new Set(recipients.map(normalize))].filter((a) => a.includes("@"));
  const local = new Map<string, Account>();
  for (const addr of addrs) {
    const domain = addr.split("@")[1];
    const rows = await db
      .select()
      .from(schema.emailAccounts)
      .where(
        and(
          eq(schema.emailAccounts.domain, domain),
          or(
            eq(schema.emailAccounts.email, addr),
            eq(schema.emailAccounts.isCatchAll, true),
          ),
        ),
      )
      .limit(2);
    const match = rows.find((r) => r.email.toLowerCase() === addr) ?? rows[0];
    if (match) local.set(addr, match);
  }
  return local;
}

export async function deliverLocally(
  local: Map<string, Account>,
  opts: {
    from: string;
    to: string[];
    cc?: string[];
    bcc?: string[];
    subject: string;
    text?: string;
    html?: string;
    inReplyTo?: string | null;
    messageId?: string | null;
    attachments?: PendingAttachment[];
  },
): Promise<void> {
  if (local.size === 0) return;

  const messageId =
    opts.messageId || `<${crypto.randomUUID()}@${opts.from.split("@")[1] || "local"}>`;

  for (const [addr, account] of local) {
    const inboxId = await getInboxFolder(account.id, account.tenantId);
    const id = crypto.randomUUID();
    const r2Key = `emails/${account.id}/${id}.eml`;
    await putObject(r2Key, opts.text || "", opts.html || "");
    await putBody(r2Key, opts.text || "", opts.html || "");

    await db.insert(schema.emails).values({
      id,
      accountId: account.id,
      folderId: inboxId,
      messageId,
      fromAddress: opts.from,
      toAddress: addr,
      cc: opts.cc?.length ? opts.cc.join(", ") : null,
      bcc: opts.bcc?.length ? opts.bcc.join(", ") : null,
      subject: opts.subject || "",
      preview: makePreview(opts.text || ""),
      bodyText: opts.text || "",
      r2Key,
      size: (opts.text || "").length,
      isRead: false,
      isStarred: false,
      isDeleted: false,
      isDraft: false,
      inReplyTo: opts.inReplyTo || null,
      threadId: computeThreadId(account.id, opts.from, addr, opts.subject || ""),
      tenantId: account.tenantId,
    });

    if (opts.attachments?.length) {
      await attachToEmail(id, account.id, account.tenantId, opts.attachments);
    }
  }
}
