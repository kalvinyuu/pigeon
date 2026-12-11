// The cron body shared by the Worker's `scheduled()` and the box server's
// timers, so the mail/lead sync cannot drift between the two deployments.
import { configureSyncStore, type KVLike } from "./sync-store.js"
import { configureStorage, type R2Like } from "./storage.js"

export interface CronEnv {
  SYNC_STATE?: KVLike
  STORAGE?: R2Like
}

export async function runCron(cron: string, env: CronEnv): Promise<void> {
  configureSyncStore(env.SYNC_STATE ?? null)
  configureStorage(env.STORAGE ?? null)

  if (cron === "*/10 * * * *") {
    const { syncHotLeads } = await import("./leads-sync.js")
    const result = await syncHotLeads()
    console.log(
      `[explee] ${result.total} hot lead(s): ${result.added} new, ${result.updated} updated`,
    )
    if (result.error) console.error("[explee]", result.error)
    return
  }

  const { syncAllJmapAccounts } = await import("./jmap-sync.js")
  const results = await syncAllJmapAccounts()
  const changed = results.filter((r) => r.touched).length
  console.log(`[jmap] synced ${results.length} account(s), ${changed} changed`)
  for (const f of results.filter((r) => r.error)) console.error(`[jmap] ${f.accountId}: ${f.error}`)
}
