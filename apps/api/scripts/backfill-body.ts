import { eq, isNull } from "drizzle-orm";
import { createDb, schema } from "@shopg41/db";
import { getObject, bodyKey } from "../src/lib/storage.js";

const db = createDb(process.env.DATABASE_URL!);

const BATCH = 100;
let updated = 0;

for (;;) {
  const rows = await db
    .select({ id: schema.emails.id, r2Key: schema.emails.r2Key })
    .from(schema.emails)
    .where(isNull(schema.emails.bodyText))
    .limit(BATCH);
  if (rows.length === 0) break;

  for (const row of rows) {
    const body = await getObject(bodyKey(row.r2Key));
    await db
      .update(schema.emails)
      .set({ bodyText: body?.text ?? "" })
      .where(eq(schema.emails.id, row.id));
    updated++;
  }
  console.log(`updated ${updated}`);
}

console.log(`Backfilled ${updated} emails`);
process.exit(0);
