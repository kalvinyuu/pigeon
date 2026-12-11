// File-backed KVLike for the box deployment. The Worker uses its SYNC_STATE
// binding; Bun has none, and the memory fallback would lose the JMAP sync
// tokens on every restart (a full re-read, not data loss, but avoidable).
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"
import type { KVLike } from "./sync-store.js"

export function createFileKV(path: string): KVLike {
  const map = new Map<string, string>()
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string") map.set(key, value)
    }
  } catch {
    // First boot, or a corrupt/absent file: start empty.
  }

  // Write through a temp file so a crash mid-write cannot truncate the registry.
  const flush = () => {
    mkdirSync(dirname(path), { recursive: true })
    const tmp = `${path}.tmp`
    writeFileSync(tmp, JSON.stringify(Object.fromEntries(map)))
    renameSync(tmp, path)
  }

  return {
    async get(key) {
      return map.get(key) ?? null
    },
    async put(key, value) {
      map.set(key, value)
      flush()
    },
    async delete(key) {
      map.delete(key)
      flush()
    },
  }
}
