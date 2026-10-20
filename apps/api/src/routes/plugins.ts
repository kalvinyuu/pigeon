import { Hono } from "hono"
import { and, eq } from "drizzle-orm"
import { schema } from "@shopg41/db"
import { db } from "../auth/index.js"
import { getUserId, getTenantId } from "../lib/auth.js"
import { getTenant } from "@shopg41/auth"
import { plugins as registry, invalidatePluginCache } from "../plugins/registry.js"

const adminPlugins = new Hono()

adminPlugins.get("/", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  if (tenantId == null) return c.json({ error: "Tenant required" }, 400)
  if (getTenant(c)?.userId !== userId) return c.json({ error: "Forbidden" }, 403)

  const rows = await db
    .select()
    .from(schema.tenantPlugins)
    .where(eq(schema.tenantPlugins.tenantId, tenantId))
  const state = new Map(rows.map((r) => [r.pluginName, r]))

  return c.json({
    plugins: registry.map((p) => ({
      name: p.name,
      version: p.version,
      nav: p.nav ?? [],
      config: p.config ?? [],
      enabled: state.get(p.name)?.enabled ?? false,
      values: state.get(p.name)?.config ?? {},
    })),
  })
})

adminPlugins.patch("/:name", async (c) => {
  const userId = await getUserId(c)
  if (!userId) return c.json({ error: "Unauthorized" }, 401)
  const tenantId = getTenantId(c)
  if (tenantId == null) return c.json({ error: "Tenant required" }, 400)
  if (getTenant(c)?.userId !== userId) return c.json({ error: "Forbidden" }, 403)

  const name = c.req.param("name")
  const plugin = registry.find((p) => p.name === name)
  if (!plugin) return c.json({ error: "Unknown plugin" }, 404)

  const body = await c.req.json().catch(() => ({}) as Record<string, unknown>)
  const existing = await db
    .select()
    .from(schema.tenantPlugins)
    .where(
      and(eq(schema.tenantPlugins.tenantId, tenantId), eq(schema.tenantPlugins.pluginName, name)),
    )
    .limit(1)
  const current = existing[0]

  const enabled = typeof body.enabled === "boolean" ? body.enabled : (current?.enabled ?? false)
  const config =
    body.config && typeof body.config === "object"
      ? { ...(current?.config ?? {}), ...(body.config as Record<string, unknown>) }
      : (current?.config ?? {})

  if (current) {
    await db
      .update(schema.tenantPlugins)
      .set({ enabled, config, updatedAt: new Date() })
      .where(eq(schema.tenantPlugins.id, current.id))
  } else {
    await db.insert(schema.tenantPlugins).values({ tenantId, pluginName: name, enabled, config })
  }

  invalidatePluginCache()
  return c.json({ success: true, name, enabled, config })
})

export default adminPlugins
