interface AssetFetcher {
  fetch(request: Request): Promise<Response>;
}

let appPromise: Promise<{ default: import("hono").Hono<any, any, any> }> | null = null;

export default {
  async fetch(request: Request, env: Record<string, unknown>): Promise<Response> {
    for (const [key, value] of Object.entries(env)) {
      if (typeof value === "string") {
        (process.env as Record<string, string>)[key] = value;
      }
    }
    appPromise ??= import("./src/index");

    const url = new URL(request.url);
    const assets = (env as { ASSETS?: AssetFetcher }).ASSETS;
    const accept = request.headers.get("accept") ?? "";
    const isApi = url.pathname.startsWith("/api/");
    // Serve the SPA shell for HTML navigations (not API), injecting the mount
    // prefix so relative assets resolve under shopg41.com/pigeon/ as well.
    const wantsHtml = !isApi && (accept.includes("text/html") || url.pathname === "/");

    if (wantsHtml && assets) {
      try {
        const res = await assets.fetch(
          new Request(new URL("/index.html", url), { headers: request.headers })
        );
        if (res.ok) {
          const prefix = (request.headers.get("x-forwarded-prefix") ?? "").replace(/\/$/, "");
          // Always inject, so relative assets resolve on deep links too
          // (empty prefix -> "/", e.g. the direct pigeon.shopg41.com host).
          const html = (await res.text()).replace(
            "<head>",
            `<head>\n    <base href="${prefix}/">`
          );
          return new Response(html, {
            headers: { "content-type": "text/html; charset=utf-8" },
          });
        }
      } catch {}
    }

    if (!wantsHtml && assets) {
      try {
        const res = await assets.fetch(request);
        if (res.status !== 404) return res;
      } catch {}
    }

    const { default: app } = await appPromise;
    return app.fetch(request);
  },
};
