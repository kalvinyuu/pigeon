// Minimal JMAP client (RFC 8620 + 8621 mail, calendars, contacts). Stalwart
// serves it over the same HTTPS listener as the web UI, so a Cloudflare Worker
// can use it without IMAP sockets.

export const CORE = "urn:ietf:params:jmap:core"
export const MAIL = "urn:ietf:params:jmap:mail"
export const SUBMISSION = "urn:ietf:params:jmap:submission"
export const CALENDARS = "urn:ietf:params:jmap:calendars"
export const CONTACTS = "urn:ietf:params:jmap:contacts"

export interface JmapConnection {
  url: string
  username: string
  password: string
}

export interface JmapSession {
  apiUrl: string
  downloadUrl: string
  uploadUrl: string
  capabilities: Record<string, unknown>
  accounts: Record<string, { accountCapabilities?: Record<string, unknown> }>
  primaryAccounts: Record<string, string>
}

export interface JmapError extends Error {
  type: string
}

export function jmapError(type: string, message: string): JmapError {
  const err = new Error(message) as JmapError
  err.type = type
  return err
}

function basicAuth(username: string, password: string): string {
  const bytes = new TextEncoder().encode(`${username}:${password}`)
  let bin = ""
  for (const b of bytes) bin += String.fromCharCode(b)
  return `Basic ${btoa(bin)}`
}

function normalizeBase(url: string): string {
  return url.trim().replace(/\/+$/, "")
}

// Stalwart redirects /.well-known/jmap to /jmap/session. Follow redirects
// manually so the Authorization header is not dropped by fetch.
async function fetchWithAuth(
  url: string,
  conn: JmapConnection,
  init: RequestInit = {},
  hops = 0,
): Promise<Response> {
  const headers = new Headers(init.headers)
  headers.set("authorization", basicAuth(conn.username, conn.password))
  const res = await fetch(url, {
    ...init,
    redirect: "manual",
    headers,
  })
  if ([301, 302, 303, 307, 308].includes(res.status) && hops < 4) {
    const location = res.headers.get("location")
    if (location) return fetchWithAuth(new URL(location, url).toString(), conn, init, hops + 1)
  }
  return res
}

export async function getSession(conn: JmapConnection): Promise<JmapSession> {
  const base = normalizeBase(conn.url)
  const start = base.endsWith("/jmap/session")
    ? base
    : base.endsWith("/.well-known/jmap")
      ? base
      : `${base}/.well-known/jmap`
  const res = await fetchWithAuth(start, conn)
  if (!res.ok) {
    throw jmapError(
      `http_${res.status}`,
      `JMAP session failed (${res.status}): ${(await res.text()).slice(0, 200)}`,
    )
  }
  const session = (await res.json()) as JmapSession
  if (!session.apiUrl) throw jmapError("invalid_session", "JMAP session has no apiUrl")
  return session
}

export function accountIdFor(session: JmapSession, capability: string): string {
  const primary = session.primaryAccounts?.[capability]
  if (primary) return primary
  const accounts = Object.keys(session.accounts ?? {})
  if (accounts.length === 1) return accounts[0]
  throw jmapError("no_account", `No JMAP account for ${capability}`)
}

export async function jmapCall(
  session: JmapSession,
  conn: JmapConnection,
  using: string[],
  methodCalls: [string, Record<string, unknown>, string][],
): Promise<any[]> {
  const res = await fetchWithAuth(session.apiUrl, conn, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ using: [CORE, ...using.filter((u) => u !== CORE)], methodCalls }),
  })
  if (!res.ok) {
    throw jmapError(
      `http_${res.status}`,
      `JMAP call failed (${res.status}): ${(await res.text()).slice(0, 300)}`,
    )
  }
  const body = (await res.json()) as { methodResponses?: any[][] }
  const responses = body.methodResponses ?? []
  if (responses.length !== methodCalls.length) {
    throw jmapError("bad_response", "JMAP returned an unexpected number of responses")
  }
  return responses.map(([name, args]) => {
    if (name === "error" || (typeof name === "string" && name.endsWith("/error"))) {
      throw jmapError(args?.type ?? "error", args?.description ?? name)
    }
    return args
  })
}

export async function jmapGet(
  session: JmapSession,
  conn: JmapConnection,
  capability: string,
  type: string,
  accountId: string,
  ids: string[] | null,
  properties?: string[],
): Promise<{ list: any[]; state: string }> {
  const args: Record<string, unknown> = { accountId, ids }
  if (properties) args.properties = properties
  const [res] = await jmapCall(session, conn, [capability], [[`${type}/get`, args, "0"]])
  return { list: res.list ?? [], state: res.state }
}

export async function jmapChanges(
  session: JmapSession,
  conn: JmapConnection,
  capability: string,
  type: string,
  accountId: string,
  sinceState: string,
): Promise<{
  created: string[]
  updated: string[]
  destroyed: string[]
  newState: string
}> {
  const [res] = await jmapCall(
    session,
    conn,
    [capability],
    [[`${type}/changes`, { accountId, sinceState }, "0"]],
  )
  return {
    created: res.created ?? [],
    updated: res.updated ?? [],
    destroyed: res.destroyed ?? [],
    newState: res.newState,
  }
}

export async function jmapQuery(
  session: JmapSession,
  conn: JmapConnection,
  capability: string,
  type: string,
  accountId: string,
  filter: Record<string, unknown> | null,
  sort: { property: string; isAscending?: boolean }[] | null,
  limit: number,
  position = 0,
): Promise<{ ids: string[]; queryState: string }> {
  const args: Record<string, unknown> = { accountId, limit }
  if (position) args.position = position
  if (filter) args.filter = filter
  if (sort) args.sort = sort
  const [res] = await jmapCall(session, conn, [capability], [[`${type}/query`, args, "0"]])
  return { ids: res.ids ?? [], queryState: res.queryState }
}

export function expandUrl(template: string, vars: Record<string, string>): string {
  return template.replace(/\{([^}]+)\}/g, (_, name: string) => {
    const key = name.split("?")[0]
    return encodeURIComponent(vars[key] ?? "")
  })
}

export async function jmapDownload(
  session: JmapSession,
  conn: JmapConnection,
  accountId: string,
  blobId: string,
  name = "message.eml",
  type = "message/rfc822",
): Promise<Uint8Array> {
  const url = expandUrl(session.downloadUrl, { accountId, blobId, name, type })
  const res = await fetchWithAuth(url, conn)
  if (!res.ok) throw jmapError(`http_${res.status}`, `JMAP download failed (${res.status})`)
  return new Uint8Array(await res.arrayBuffer())
}

export async function jmapUpload(
  session: JmapSession,
  conn: JmapConnection,
  accountId: string,
  bytes: Uint8Array,
  type = "message/rfc822",
): Promise<string> {
  const url = expandUrl(session.uploadUrl, { accountId })
  const res = await fetchWithAuth(url, conn, {
    method: "POST",
    headers: { "content-type": type },
    body: bytes,
  })
  if (!res.ok) throw jmapError(`http_${res.status}`, `JMAP upload failed (${res.status})`)
  const body = (await res.json()) as { blobId?: string }
  if (!body.blobId) throw jmapError("upload", "JMAP upload returned no blobId")
  return body.blobId
}

// Appends an already-sent RFC 5322 message to a mailbox (used for Sent, since
// external mail goes out through SES).
export async function jmapImportEmail(
  session: JmapSession,
  conn: JmapConnection,
  accountId: string,
  raw: string,
  mailboxId: string,
): Promise<{ id: string; threadId?: string }> {
  const blobId = await jmapUpload(session, conn, accountId, new TextEncoder().encode(raw))
  const [res] = await jmapCall(
    session,
    conn,
    [MAIL],
    [
      [
        "Email/import",
        {
          accountId,
          emails: {
            e: {
              blobId,
              mailboxIds: { [mailboxId]: true },
              keywords: { $seen: true },
              receivedAt: new Date().toISOString(),
            },
          },
        },
        "0",
      ],
    ],
  )
  const created = res.created?.e
  if (!created?.id) {
    const reason = res.notCreated?.e?.description ?? res.notCreated?.e?.type ?? "unknown"
    throw jmapError("import_failed", `JMAP import failed: ${reason}`)
  }
  return { id: created.id, threadId: created.threadId }
}

export async function jmapEmailSet(
  session: JmapSession,
  conn: JmapConnection,
  accountId: string,
  emailId: string,
  update: Record<string, unknown>,
): Promise<void> {
  const [res] = await jmapCall(
    session,
    conn,
    [MAIL],
    [["Email/set", { accountId, update: { [emailId]: update } }, "0"]],
  )
  if (res.notUpdated?.[emailId]) {
    const reason = res.notUpdated[emailId].description ?? res.notUpdated[emailId].type
    throw jmapError("set_failed", `JMAP update failed: ${reason}`)
  }
}

export async function jmapDestroy(
  session: JmapSession,
  conn: JmapConnection,
  capability: string,
  type: string,
  accountId: string,
  id: string,
): Promise<void> {
  const [res] = await jmapCall(
    session,
    conn,
    [capability],
    [[`${type}/set`, { accountId, destroy: [id] }, "0"]],
  )
  if (res.notDestroyed?.[id]) {
    const reason = res.notDestroyed[id].description ?? res.notDestroyed[id].type
    throw jmapError("destroy_failed", `JMAP destroy failed: ${reason}`)
  }
}
