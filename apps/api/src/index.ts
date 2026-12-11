import { Hono } from "hono"
import { cors } from "hono/cors"
import { generateOpenApiSpec, renderScalarDocs } from "@shopg41/openapi"
import { tenantMiddleware, type AppVariables } from "@shopg41/auth"
import { auth } from "./auth/index.js"
import { hostConfig } from "./lib/openapi/host.js"
import "./lib/openapi/routes.js"
import accountsRoute from "./routes/accounts.js"
import emailsRoute from "./routes/emails.js"
import todosRoute from "./routes/todos.js"
import chatRoute from "./routes/chat.js"
import searchRoute from "./routes/search.js"
import foldersRoute from "./routes/folders.js"
import notesRoute from "./routes/notes.js"
import eventsRoute from "./routes/events.js"
import mailCalendarRoute from "./routes/mailCalendar.js"
import addressBookRoute from "./routes/addressBook.js"
import leadsRoute from "./routes/leads.js"
import contactsRoute from "./routes/contacts.js"
import dealsRoute from "./routes/deals.js"
import campaignsRoute from "./routes/campaigns.js"
import segmentsRoute from "./routes/segments.js"
import suppressionsRoute from "./routes/suppressions.js"
import unsubscribeRoute from "./routes/unsubscribe.js"
import trackingRoute from "./routes/tracking.js"
import webhookRoute from "./routes/webhook.js"
import subscribeRoute, { confirmRoute } from "./routes/subscribe.js"
import adminPluginsRoute from "./routes/plugins.js"
import ssoRoute from "./routes/sso.js"
import { registerPlugins } from "./plugins/registry.js"

const app = new Hono<{ Variables: AppVariables }>()

let specCache: ReturnType<typeof generateOpenApiSpec> | null = null

app.use(
  "*",
  cors({
    origin: ["http://localhost:5173", "http://localhost:3003", "http://localhost:8787"],
    credentials: true,
  }),
)

app.use("*", async (c, next) => {
  await next()
  c.header("X-Content-Type-Options", "nosniff")
  c.header("Referrer-Policy", "strict-origin-when-cross-origin")
  c.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
  c.header(
    "Content-Security-Policy",
    "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'",
  )
})

app.get("/", (c) => c.json({ name: "Pigeon API", version: "2.0.0", status: "running" }))
app.get("/health", (c) => c.json({ status: "ok", timestamp: new Date().toISOString() }))

app.on(["POST", "GET"], "/api/auth/*", (c) => auth.handler(c.req.raw))

app.get("/api/openapi.json", (c) => {
  specCache ??= generateOpenApiSpec(hostConfig)
  return c.json(specCache)
})
app.get("/api/docs", (c) => c.html(renderScalarDocs("Pigeon API Reference")))

// SSO hand-off must run before tenantMiddleware: it carries its own
// one-time auth and serves users who have no tenant on this host.
app.route("/api", ssoRoute)

// Public campaign endpoints: unsubscribe and tracking need no session.
app.route("/unsubscribe", unsubscribeRoute)
app.route("/api/track", trackingRoute)
app.route("/api/webhooks", webhookRoute)
app.route("/confirm", confirmRoute)

app.use("/api/*", tenantMiddleware)

app.route("/api/accounts", accountsRoute)
app.route("/api/folders", foldersRoute)
app.route("/api/emails", emailsRoute)
app.route("/api/todos", todosRoute)
app.route("/api/chat", chatRoute)
app.route("/api/search", searchRoute)
app.route("/api/notes", notesRoute)
app.route("/api/events", eventsRoute)
app.route("/api/calendar", mailCalendarRoute)
app.route("/api/address-book", addressBookRoute)
app.route("/api/leads", leadsRoute)
app.route("/api/contacts", contactsRoute)
app.route("/api/deals", dealsRoute)
app.route("/api/campaigns", campaignsRoute)
app.route("/api/segments", segmentsRoute)
app.route("/api/suppressions", suppressionsRoute)
app.route("/api/subscribe", subscribeRoute)
app.route("/api/admin/plugins", adminPluginsRoute)

await registerPlugins(app)

const port = parseInt(process.env.PORT || "3003")

export default app

console.log(`Pigeon API running on http://localhost:${port}`)
