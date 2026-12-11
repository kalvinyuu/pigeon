import { afterEach, describe, expect, test } from "bun:test"
import { fetchHotLeads } from "../src/lib/explee.js"

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
})

function page(leads: any[], extra: Record<string, unknown> = {}) {
  return Response.json({
    leads,
    total: extra.total ?? leads.length,
    has_more: extra.has_more ?? false,
    next_offset: extra.next_offset ?? null,
  })
}

describe("fetchHotLeads", () => {
  test("sends the key, project and cursor, and pages through results", async () => {
    const calls: { url: URL; key: string | null }[] = []
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input))
      calls.push({ url, key: new Headers(init?.headers).get("x-api-key") })
      if (url.searchParams.get("offset") === "0") {
        return page(
          [
            {
              person_id: "p1",
              campaign_id: 1,
              became_hot_at: "2026-12-03T10:00:00Z",
            },
          ],
          { has_more: true, next_offset: 1, total: 2 },
        )
      }
      return page([
        { person_id: "p2", campaign_id: 2, became_hot_at: "2026-12-03T12:00:00Z" },
        { person_id: "p1", campaign_id: 1, became_hot_at: "2026-12-03T13:00:00Z" },
      ])
    }) as typeof fetch

    const result = await fetchHotLeads({
      apiKey: "sk_test",
      projectId: "79137",
      since: "2026-12-03T09:00:00Z",
    })

    expect(result.leads.map((lead) => lead.person_id)).toEqual(["p1", "p2", "p1"])
    expect(result.nextSince).toBe("2026-12-03T13:00:00Z")
    expect(result.total).toBe(2)
    expect(calls).toHaveLength(2)
    expect(calls[0].key).toBe("sk_test")
    expect(calls[0].url.origin).toBe("https://api.explee.com")
    expect(calls[0].url.pathname).toBe("/public/api/v1/autogtm/hot-leads")
    expect(calls[0].url.searchParams.get("project_id")).toBe("79137")
    expect(calls[0].url.searchParams.get("source")).toBe("agent")
    expect(calls[0].url.searchParams.get("since")).toBe("2026-12-03T09:00:00Z")
    expect(calls[1].url.searchParams.get("offset")).toBe("1")
  })

  test("surfaces a rejected key", async () => {
    globalThis.fetch = (async () => new Response("invalid key", { status: 401 })) as typeof fetch
    const error = await fetchHotLeads({ apiKey: "bad", projectId: "1" }).catch((e) => e)
    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toContain("401")
  })
})
