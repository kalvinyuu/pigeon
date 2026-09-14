import { Hono } from "hono";
import { sql } from "drizzle-orm";
import { db } from "../auth/index.js";
import { getUserId, getTenantId } from "../lib/auth.js";

const search = new Hono();

search.get("/", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  const tenantId = getTenantId(c);

  const q = (c.req.query("q") || "").trim();
  const limit = Math.min(parseInt(c.req.query("limit") || "50") || 50, 100);
  if (!q) return c.json({ emails: [] });

  const tenantCond =
    tenantId == null ? sql`e.tenant_id IS NULL` : sql`e.tenant_id = ${tenantId}`;
  const pattern = `%${q}%`;

  const rows = await db.execute(sql`
    SELECT e.id, e.account_id AS "accountId", e.folder_id AS "folderId",
           e.from_name AS "fromName", e.from_address AS "fromAddress",
           e.to_address AS "toAddress", e.subject, e.preview,
           e.is_read AS "isRead", e.is_starred AS "isStarred",
           e.is_deleted AS "isDeleted", e.is_draft AS "isDraft",
           e.received_at AS "receivedAt", e.size,
           ts_rank(e.search_vector, websearch_to_tsquery('simple', ${q})) AS rank
    FROM emails e
    JOIN email_accounts ea ON e.account_id = ea.id
    WHERE ea.user_id = ${userId}
      AND ${tenantCond}
      AND e.is_deleted = FALSE
      AND (
        e.search_vector @@ websearch_to_tsquery('simple', ${q})
        OR e.subject ILIKE ${pattern}
        OR e.from_address ILIKE ${pattern}
        OR e.to_address ILIKE ${pattern}
        OR e.body_text ILIKE ${pattern}
      )
    ORDER BY rank DESC NULLS LAST, e.received_at DESC
    LIMIT ${limit}
  `);

  return c.json({ emails: rows.rows });
});

export default search;
