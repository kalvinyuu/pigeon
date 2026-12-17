// Box entry: the Worker's fetch + asset shell + two crons in one Bun process.
// Deployed by deploy/deploy.sh pigeon; Caddy fronts it on :3003.
import { serve } from "@hono/node-server"
import { readFile, stat } from "node:fs/promises"
import { extname, resolve, sep } from "node:path"
import app from "./index.js"
import { runCron } from "./lib/cron.js"
import { createFileKV } from "./lib/file-kv.js"
import { configureStorage } from "./lib/storage.js"
import { configureSyncStore } from "./lib/sync-store.js"

const SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
}

const HTML_CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self'",
].join("; ")

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
}

const distDir = resolve(process.env.FRONTEND_DIST || "dist")
const storePath = process.env.SYNC_STATE_FILE
const store = storePath ? createFileKV(storePath) : null
configureSyncStore(store)
// null -> storage.ts uses R2_* (S3 API) when set, else the local filesystem.
configureStorage(null)

function filePath(pathname: string): string | null {
  let decoded: string
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return null
  }
  const full = resolve(distDir, "." + decoded)
  if (full !== distDir && !full.startsWith(distDir + sep)) return null
  return full
}

async function handler(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const isApi = url.pathname.startsWith("/api/")
  const accept = request.headers.get("accept") ?? ""
  const wantsHtml = !isApi && (accept.includes("text/html") || url.pathname === "/")

  if (wantsHtml) {
    try {
      const html = await readFile(resolve(distDir, "index.html"), "utf8")
      const prefix = (request.headers.get("x-forwarded-prefix") ?? "").replace(/\/$/, "")
      return new Response(html.replace("<head>", `<head>\n    <base href="${prefix}/">`), {
        headers: {
          "content-type": MIME[".html"],
          "content-security-policy": HTML_CSP,
          ...SECURITY_HEADERS,
        },
      })
    } catch {}
  }

  if (!isApi && (request.method === "GET" || request.method === "HEAD")) {
    const path = filePath(url.pathname)
    if (path) {
      try {
        if ((await stat(path)).isFile()) {
          const headers: Record<string, string> = {
            "content-type": MIME[extname(path).toLowerCase()] ?? "application/octet-stream",
            ...SECURITY_HEADERS,
          }
          if (url.pathname.startsWith("/assets/")) {
            headers["cache-control"] = "public, max-age=31536000, immutable"
          }
          const body = request.method === "HEAD" ? null : await readFile(path)
          return new Response(body, { headers })
        }
      } catch {}
    }
  }

  return app.fetch(request)
}

const port = parseInt(process.env.PORT || "3003")
serve({ fetch: handler, port })
console.log(`Pigeon running on http://localhost:${port} (dist ${distDir})`)

// Two crons: the JMAP sync every minute and hot leads every 10. A tick that
// lands while the previous run is still going is skipped, not queued: the syncs
// are idempotent, and queueing would just pile up work after a slow mailbox.
function schedule(cron: string, everyMs: number): void {
  let running = false
  const tick = () => {
    if (running) return
    running = true
    runCron(cron, { SYNC_STATE: store ?? undefined })
      .catch((err) => console.error(`[cron ${cron}] failed:`, err))
      .finally(() => {
        running = false
      })
  }
  setTimeout(tick, 5_000)
  setInterval(tick, everyMs)
}

schedule("* * * * *", 60_000)
schedule("*/10 * * * *", 600_000)
