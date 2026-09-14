import { eq, inArray } from "drizzle-orm";
import { schema } from "@shopg41/db";
import { db } from "../auth/index.js";
import { getBinary, putBinary, deleteObjects } from "./storage.js";

export interface PendingAttachment {
  id: string;
  filename: string;
  contentType: string | null;
  size: number | null;
  cid: string | null;
  bytes: Uint8Array;
}

export async function loadUploads(ids: string[]): Promise<PendingAttachment[]> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return [];
  const rows = await db
    .select()
    .from(schema.attachments)
    .where(inArray(schema.attachments.id, unique));
  const out: PendingAttachment[] = [];
  for (const r of rows) {
    const bytes = await getBinary(r.r2Key);
    if (bytes) {
      out.push({
        id: r.id,
        filename: r.filename,
        contentType: r.contentType,
        size: r.size,
        cid: r.cid,
        bytes,
      });
    }
  }
  return out;
}

export async function attachToEmail(
  emailId: string,
  accountId: string,
  tenantId: number | null,
  files: PendingAttachment[],
): Promise<void> {
  for (const f of files) {
    const attId = crypto.randomUUID();
    const safeName = f.filename.replace(/[\/\\]/g, "_");
    const r2Key = `attachments/${accountId}/${emailId}/${attId}_${safeName}`;
    await putBinary(r2Key, f.bytes, f.contentType || "application/octet-stream");
    await db.insert(schema.attachments).values({
      id: attId,
      emailId,
      filename: f.filename,
      contentType: f.contentType,
      size: f.size ?? f.bytes.byteLength,
      r2Key,
      cid: f.cid,
      tenantId,
    });
  }
}

export async function cleanupUploads(ids: string[]): Promise<void> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return;
  const rows = await db
    .select({ r2Key: schema.attachments.r2Key })
    .from(schema.attachments)
    .where(inArray(schema.attachments.id, unique));
  await db.delete(schema.attachments).where(inArray(schema.attachments.id, unique));
  await deleteObjects(rows.map((r) => r.r2Key));
}

export async function repointUploads(emailId: string, ids: string[]): Promise<void> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return;
  await db
    .update(schema.attachments)
    .set({ emailId })
    .where(inArray(schema.attachments.id, unique));
}