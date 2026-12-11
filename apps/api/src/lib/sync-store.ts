// JMAP account registry + per-account sync state. Lives in Workers KV so the
// minute cron never has to read Postgres to discover accounts (Neon would never
// sleep). Bun dev has no KV binding, so a process-local Map is the fallback.

export interface KVLike {
  get(key: string): Promise<string | null>
  put(key: string, value: string): Promise<void>
  delete(key: string): Promise<void>
}

export interface JmapAccountEntry {
  accountId: string
  tenantId: number | null
  email: string
  url: string
  username: string
  passwordEnc: string
}

export interface JmapSyncState {
  mailboxState?: string
  emailState?: string
  backfillPosition?: number
  calendarState?: string
  calendarEventState?: string
  contactCardState?: string
  lastSyncAt?: string
}

const ACCOUNTS_KEY = "jmap:accounts"
const stateKey = (accountId: string) => `jmap:state:${accountId}`

const memory = new Map<string, string>()
const memoryStore: KVLike = {
  async get(key) {
    return memory.get(key) ?? null
  },
  async put(key, value) {
    memory.set(key, value)
  },
  async delete(key) {
    memory.delete(key)
  },
}

let store: KVLike = memoryStore

export function configureSyncStore(namespace: KVLike | undefined | null): void {
  store = namespace ?? memoryStore
}

export function syncStore(): KVLike {
  return store
}

export async function listJmapAccounts(): Promise<JmapAccountEntry[]> {
  const raw = await store.get(ACCOUNTS_KEY)
  if (!raw) return []
  try {
    return JSON.parse(raw) as JmapAccountEntry[]
  } catch {
    return []
  }
}

export async function saveJmapAccount(entry: JmapAccountEntry): Promise<void> {
  const accounts = await listJmapAccounts()
  const next = accounts.filter((a) => a.accountId !== entry.accountId)
  next.push(entry)
  await store.put(ACCOUNTS_KEY, JSON.stringify(next))
}

export async function removeJmapAccount(accountId: string): Promise<void> {
  const accounts = await listJmapAccounts()
  await store.put(ACCOUNTS_KEY, JSON.stringify(accounts.filter((a) => a.accountId !== accountId)))
  await store.delete(stateKey(accountId))
}

export async function getJmapState(accountId: string): Promise<JmapSyncState> {
  const raw = await store.get(stateKey(accountId))
  if (!raw) return {}
  try {
    return JSON.parse(raw) as JmapSyncState
  } catch {
    return {}
  }
}

export async function saveJmapState(accountId: string, state: JmapSyncState): Promise<void> {
  await store.put(stateKey(accountId), JSON.stringify(state))
}
