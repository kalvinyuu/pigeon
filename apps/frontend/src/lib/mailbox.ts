import { signal } from "@preact/signals"
import { queryClient } from "@shopg41/ui"
import { api, type EmailAccount, type Folder } from "./api"

export const accounts = signal<EmailAccount[]>([])
export const activeAccount = signal<EmailAccount | null>(null)
export const folders = signal<Folder[]>([])
export const mailboxLoaded = signal(false)

let loadPromise: Promise<void> | null = null

export function loadMailbox(force = false): Promise<void> {
  if (loadPromise && !force) return loadPromise
  loadPromise = (async () => {
    try {
      if (force) {
        await queryClient.invalidateQueries({ queryKey: ["mailbox-accounts"] })
        await queryClient.invalidateQueries({ queryKey: ["mailbox-folders"] })
      }
      accounts.value = await queryClient.fetchQuery({
        queryKey: ["mailbox-accounts"],
        staleTime: 0,
        queryFn: () => api.accounts(),
      })
      const current = activeAccount.value
        ? accounts.value.find((account) => account.id === activeAccount.value?.id)
        : undefined
      const next = current ?? accounts.value[0] ?? null
      const nextFolders = next
        ? await queryClient.fetchQuery({
            queryKey: ["mailbox-folders", next.id],
            staleTime: 0,
            queryFn: () => api.folders(next.id),
          })
        : []
      folders.value = nextFolders
      if (activeAccount.value?.id !== next?.id) activeAccount.value = next
    } catch (e) {
      loadPromise = null
      throw e
    } finally {
      mailboxLoaded.value = true
    }
  })()
  return loadPromise
}

export async function setActiveAccount(id: string): Promise<void> {
  const next = accounts.value.find((account) => account.id === id)
  if (!next || next.id === activeAccount.value?.id) return
  const nextFolders = await queryClient.fetchQuery({
    queryKey: ["mailbox-folders", next.id],
    staleTime: 0,
    queryFn: () => api.folders(next.id),
  })
  folders.value = nextFolders
  activeAccount.value = next
}

export function folderByName(name: string): Folder | undefined {
  return folders.value.find((f) => f.name.toLowerCase() === name.toLowerCase())
}

export async function refreshMailbox() {
  await loadMailbox(true)
}
