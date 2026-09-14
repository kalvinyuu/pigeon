import { Hono } from "hono";
import { eq, and, asc, sql, type SQL } from "drizzle-orm";
import { schema } from "@shopg41/db";
import { db } from "../auth/index.js";
import { getUserId, getTenantId, tenantFilter } from "../lib/auth.js";

const deals = new Hono();

const DEFAULT_STAGES = ["Lead", "Contacted", "Proposal", "Negotiation", "Won"];

async function ensureDefaultPipeline(tenantId: number): Promise<number> {
  const rows = await db
    .select({ id: schema.pipelines.id })
    .from(schema.pipelines)
    .where(eq(schema.pipelines.tenantId, tenantId))
    .orderBy(asc(schema.pipelines.id))
    .limit(1);
  if (rows[0]) return rows[0].id;

  const pl = await db
    .insert(schema.pipelines)
    .values({ tenantId, name: "Sales Pipeline" })
    .returning({ id: schema.pipelines.id });
  const pipelineId = pl[0].id;
  for (let i = 0; i < DEFAULT_STAGES.length; i++) {
    await db.insert(schema.pipelineStages).values({
      pipelineId,
      tenantId,
      name: DEFAULT_STAGES[i],
      displayOrder: i,
    });
  }
  return pipelineId;
}

async function ownedStage(stageId: number, tenantId: number) {
  const rows = await db
    .select()
    .from(schema.pipelineStages)
    .where(and(eq(schema.pipelineStages.id, stageId), eq(schema.pipelineStages.tenantId, tenantId)))
    .limit(1);
  return rows[0] ?? null;
}

deals.get("/pipelines", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  const tenantId = getTenantId(c) as number;
  await ensureDefaultPipeline(tenantId);

  const pl = await db
    .select()
    .from(schema.pipelines)
    .where(eq(schema.pipelines.tenantId, tenantId))
    .orderBy(asc(schema.pipelines.id));

  const stages = await db
    .select()
    .from(schema.pipelineStages)
    .where(eq(schema.pipelineStages.tenantId, tenantId))
    .orderBy(asc(schema.pipelineStages.displayOrder), asc(schema.pipelineStages.id));

  const allDeals = await db
    .select()
    .from(schema.deals)
    .where(eq(schema.deals.tenantId, tenantId));

  return c.json({
    pipelines: pl,
    stages,
    deals: allDeals,
  });
});

deals.post("/pipelines", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  const tenantId = getTenantId(c) as number;

  const { name, stages } = await c.req.json();
  if (!name?.trim()) return c.json({ error: "name is required" }, 400);

  const pl = await db
    .insert(schema.pipelines)
    .values({ tenantId, name: name.trim() })
    .returning({ id: schema.pipelines.id });
  const pipelineId = pl[0].id;
  if (Array.isArray(stages)) {
    for (let i = 0; i < stages.length; i++) {
      await db.insert(schema.pipelineStages).values({
        pipelineId,
        tenantId,
        name: String(stages[i]).trim(),
        displayOrder: i,
      });
    }
  }
  return c.json({ success: true, id: pipelineId });
});

deals.post("/pipelines/:id/stages", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  const tenantId = getTenantId(c) as number;
  const pipelineId = parseInt(c.req.param("id"));

  const pl = await db
    .select({ id: schema.pipelines.id })
    .from(schema.pipelines)
    .where(and(eq(schema.pipelines.id, pipelineId), eq(schema.pipelines.tenantId, tenantId)))
    .limit(1);
  if (pl.length === 0) return c.json({ error: "Pipeline not found" }, 404);

  const { name } = await c.req.json();
  if (!name?.trim()) return c.json({ error: "name is required" }, 400);

  const maxOrder = await db
    .select({ max: sql`max(display_order)` })
    .from(schema.pipelineStages)
    .where(eq(schema.pipelineStages.pipelineId, pipelineId));
  const order = Number(maxOrder[0]?.max ?? -1) + 1;

  const stage = await db
    .insert(schema.pipelineStages)
    .values({ pipelineId, tenantId, name: name.trim(), displayOrder: order })
    .returning();
  return c.json({ success: true, stage: stage[0] });
});

deals.get("/", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  const tenantId = getTenantId(c);

  const rows = await db
    .select()
    .from(schema.deals)
    .where(tenantFilter(schema.deals.tenantId, tenantId))
    .orderBy(asc(schema.deals.id));
  return c.json({ deals: rows });
});

deals.post("/", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  const tenantId = getTenantId(c) as number;

  const { name, value, contactId, stageId, pipelineId } = await c.req.json();
  if (!name?.trim()) return c.json({ error: "name is required" }, 400);
  if (!contactId) return c.json({ error: "contactId is required" }, 400);

  const stage =
    stageId != null ? await ownedStage(Number(stageId), tenantId) : null;
  const pid = stage ? stage.pipelineId : pipelineId ?? (await ensureDefaultPipeline(tenantId));

  let stageRow = stage;
  if (!stageRow) {
    const srow = await db
      .select()
      .from(schema.pipelineStages)
      .where(and(eq(schema.pipelineStages.pipelineId, pid), eq(schema.pipelineStages.tenantId, tenantId)))
      .orderBy(asc(schema.pipelineStages.displayOrder))
      .limit(1);
    stageRow = srow[0] ?? null;
  }
  if (!stageRow) return c.json({ error: "No stage available" }, 400);

  const deal = await db
    .insert(schema.deals)
    .values({
      pipelineId: pid,
      stageId: stageRow.id,
      contactId: Number(contactId),
      name: name.trim(),
      value: value != null ? Number(value) : null,
      tenantId,
    })
    .returning();
  return c.json({ success: true, deal: deal[0] });
});

deals.patch("/:id", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  const tenantId = getTenantId(c) as number;
  const id = parseInt(c.req.param("id"));

  const existing = await db
    .select()
    .from(schema.deals)
    .where(and(eq(schema.deals.id, id), eq(schema.deals.tenantId, tenantId)))
    .limit(1);
  if (existing.length === 0) return c.json({ error: "Deal not found" }, 404);

  const { name, value, stageId, contactId } = await c.req.json();
  const updates: Record<string, any> = { updatedAt: new Date() };
  if (typeof name === "string" && name.trim()) updates.name = name.trim();
  if (value !== undefined) updates.value = value === null ? null : Number(value);
  if (contactId !== undefined) updates.contactId = Number(contactId);
  if (stageId !== undefined) {
    const stage = await ownedStage(Number(stageId), tenantId);
    if (!stage) return c.json({ error: "Stage not found" }, 404);
    updates.stageId = stage.id;
    updates.pipelineId = stage.pipelineId;
  }

  await db.update(schema.deals).set(updates).where(eq(schema.deals.id, id));
  const rows = await db
    .select()
    .from(schema.deals)
    .where(eq(schema.deals.id, id))
    .limit(1);
  return c.json({ success: true, deal: rows[0] });
});

deals.delete("/:id", async (c) => {
  const userId = await getUserId(c);
  if (!userId) return c.json({ error: "Unauthorized" }, 401);
  const tenantId = getTenantId(c);
  const id = parseInt(c.req.param("id"));

  const existing = await db
    .select({ id: schema.deals.id })
    .from(schema.deals)
    .where(and(eq(schema.deals.id, id), tenantFilter(schema.deals.tenantId, tenantId)))
    .limit(1);
  if (existing.length === 0) return c.json({ error: "Deal not found" }, 404);

  await db.delete(schema.deals).where(eq(schema.deals.id, id));
  return c.json({ success: true });
});

export default deals;