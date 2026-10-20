interface AssetFetcher {
  fetch(request: Request): Promise<Response>
}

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

let appPromise: Promise<{ default: import("hono").Hono<any, any, any> }> | null = null

export default {
  async fetch(request: Request, env: Record<string, unknown>): Promise<Response> {
    for (const [key, value] of Object.entries(env)) {
      if (typeof value === "string") {
        ;(process.env as Record<string, string>)[key] = value
      }
    }
    appPromise ??= import("./src/index")

    const url = new URL(request.url)
    const assets = (env as { ASSETS?: AssetFetcher }).ASSETS
    const accept = request.headers.get("accept") ?? ""
    const isApi = url.pathname.startsWith("/api/")
    // Serve the SPA shell for HTML navigations (not API), injecting the mount
    // prefix so relative assets resolve under shopg41.com/pigeon/ as well.
    const wantsHtml = !isApi && (accept.includes("text/html") || url.pathname === "/")

    if (wantsHtml && assets) {
      try {
        const res = await assets.fetch(
          new Request(new URL("/index.html", url), { headers: request.headers }),
        )
        if (res.ok) {
          const prefix = (request.headers.get("x-forwarded-prefix") ?? "").replace(/\/$/, "")
          // Always inject, so relative assets resolve on deep links too
          // (empty prefix -> "/", e.g. the direct pigeon.shopg41.com host).
          const html = (await res.text()).replace("<head>", `<head>\n    <base href="${prefix}/">`)
          return new Response(html, {
            headers: {
              "content-type": "text/html; charset=utf-8",
              "content-security-policy": HTML_CSP,
              ...SECURITY_HEADERS,
            },
          })
        }
      } catch {}
    }

    // Only ever ask the assets binding for a file, and never for an API path.
    // Handing it a request with a body makes it consume the stream: it 404s,
    // we fall through to the app, and better-auth's `request.json()` then throws
    // "This ReadableStream is currently locked to a reader" — which is why every
    // POST /api/auth/* (sign-in, sign-up, sign-out) 500s while GETs work.
    if (!wantsHtml && !isApi && assets && (request.method === "GET" || request.method === "HEAD")) {
      try {
        const res = await assets.fetch(request)
        if (res.status !== 404) {
          const headers = new Headers(res.headers)
          for (const [key, value] of Object.entries(SECURITY_HEADERS)) headers.set(key, value)
          return new Response(res.body, {
            status: res.status,
            statusText: res.statusText,
            headers,
          })
        }
      } catch {}
    }

    const { default: app } = await appPromise
    return app.fetch(request)
  },
}
