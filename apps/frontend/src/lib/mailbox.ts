import { signal } from '@preact/signals';
import { queryClient } from '@shopg41/ui';
import { api, type EmailAccount, type Folder } from './api';

export const accounts = signal<EmailAccount[]>([]);
export const activeAccount = signal<EmailAccount | null>(null);
export const folders = signal<Folder[]>([]);
export const mailboxLoaded = signal(false);

let loadPromise: Promise<void> | null = null;

export function loadMailbox(force = false): Promise<void> {
  if (loadPromise && !force) return loadPromise;
  loadPromise = (async () => {
    try {
      if (force) {
        await queryClient.invalidateQueries({ queryKey: ['mailbox-accounts'] });
        await queryClient.invalidateQueries({ queryKey: ['mailbox-folders'] });
      }
      accounts.value = await queryClient.fetchQuery({
        queryKey: ['mailbox-accounts'],
        queryFn: () => api.accounts(),
      });
      activeAccount.value = accounts.value[0] || null;
      const accountId = activeAccount.value?.id;
      folders.value = accountId
        ? await queryClient.fetchQuery({
            queryKey: ['mailbox-folders', accountId],
            queryFn: () => api.folders(accountId),
          })
        : [];
    } catch (e) {
      loadPromise = null;
      throw e;
    } finally {
      mailboxLoaded.value = true;
    }
  })();
  return loadPromise;
}

export function folderByName(name: string): Folder | undefined {
  return folders.value.find((f) => f.name.toLowerCase() === name.toLowerCase());
}

export async function refreshMailbox() {
  await loadMailbox(true);
}
