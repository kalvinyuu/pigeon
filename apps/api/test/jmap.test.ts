import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { expandUrl, getSession, jmapCall, jmapError } from "../src/lib/jmap.js"
import { seal, unseal } from "../src/lib/seal.js"

const originalFetch = globalThis.fetch

function mockFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) =>
    handler(String(input), init ?? {})) as typeof fetch
}

beforeEach(() => {
  process.env.INTEGRATIONS_MASTER_KEY = Buffer.alloc(32, 7).toString("base64")
})

afterEach(() => {
  globalThis.fetch = originalFetch
})

describe("seal", () => {
  test("round-trips and does not store the plaintext", async () => {
    const sealed = await seal("app-password")
    expect(sealed.startsWith("v1.")).toBe(true)
    expect(sealed).not.toContain("app-password")
    expect(await unseal(sealed)).toBe("app-password")
  })
})

describe("jmap session", () => {
  test("follows the .well-known redirect with auth intact", async () => {
    const seen: { url: string; auth: string | null }[] = []
    mockFetch((url, init) => {
      const headers = new Headers(init.headers)
      seen.push({ url, auth: headers.get("authorization") })
      if (url.endsWith("/.well-known/jmap")) {
        return new Response(null, { status: 307, headers: { location: "/jmap/session" } })
      }
      return Response.json({
        apiUrl: "https://mail.example.com/jmap/",
        downloadUrl: "https://mail.example.com/jmap/download/{accountId}/{blobId}/{name}",
        uploadUrl: "https://mail.example.com/jmap/upload/{accountId}/",
        capabilities: {},
        accounts: {},
        primaryAccounts: { "urn:ietf:params:jmap:mail": "acc-1" },
      })
    })

    const session = await getSession({
      url: "https://mail.example.com",
      username: "kalvin@example.com",
      password: "secret",
    })

    expect(session.primaryAccounts["urn:ietf:params:jmap:mail"]).toBe("acc-1")
    expect(seen).toHaveLength(2)
    expect(seen[0].url).toBe("https://mail.example.com/.well-known/jmap")
    expect(seen[0].auth).toBe(`Basic ${btoa("kalvin@example.com:secret")}`)
    expect(seen[1].auth).toBe(seen[0].auth)
  })

  test("surfaces JMAP method errors", async () => {
    mockFetch(() =>
      Response.json({
        methodResponses: [
          ["error", { type: "cannotCalculateChanges", description: "state too old" }, "0"],
        ],
      }),
    )
    const session = {
      apiUrl: "https://mail.example.com/jmap/",
      downloadUrl: "",
      uploadUrl: "",
      capabilities: {},
      accounts: {},
      primaryAccounts: {},
    }
    const err = await jmapCall(
      session,
      { url: "", username: "", password: "" },
      [],
      [["Email/changes", {}, "0"]],
    ).catch((e) => e)
    expect(err).toBeInstanceOf(Error)
    expect((err as { type: string }).type).toBe("cannotCalculateChanges")
    expect(jmapError("x", "y").type).toBe("x")
  })
})

describe("expandUrl", () => {
  test("encodes template variables", () => {
    expect(
      expandUrl("https://x/download/{accountId}/{blobId}/{name}?accept={type}", {
        accountId: "a 1",
        blobId: "b/2",
        name: "message.eml",
        type: "message/rfc822",
      }),
    ).toBe("https://x/download/a%201/b%2F2/message.eml?accept=message%2Frfc822")
  })
})
