import { Hono } from "hono"
import { eq } from "drizzle-orm"
import { schema } from "@shopg41/db"
import { db } from "../auth/index.js"

const tracking = new Hono()

const PIXEL = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64")

tracking.get("/open/:token", async (c) => {
  const token = c.req.param("token")
  const rows = await db
    .select({ id: schema.campaignMessages.id, openedAt: schema.campaignMessages.openedAt })
    .from(schema.campaignMessages)
    .where(eq(schema.campaignMessages.token, token))
    .limit(1)
  if (rows[0] && !rows[0].openedAt) {
    await db
      .update(schema.campaignMessages)
      .set({ openedAt: new Date() })
      .where(eq(schema.campaignMessages.id, rows[0].id))
  }
  return new Response(PIXEL, {
    headers: {
      "Content-Type": "image/gif",
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  })
})

tracking.get("/click/:token", async (c) => {
  const token = c.req.param("token")
  const url = c.req.query("url")
  const rows = await db
    .select({ id: schema.campaignMessages.id, clickedAt: schema.campaignMessages.clickedAt })
    .from(schema.campaignMessages)
    .where(eq(schema.campaignMessages.token, token))
    .limit(1)
  if (rows[0] && !rows[0].clickedAt) {
    await db
      .update(schema.campaignMessages)
      .set({ clickedAt: new Date() })
      .where(eq(schema.campaignMessages.id, rows[0].id))
  }
  if (!url) return c.text("missing url", 400)
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error("bad")
    return c.redirect(parsed.toString(), 302)
  } catch {
    return c.text("invalid url", 400)
  }
})

export default tracking
