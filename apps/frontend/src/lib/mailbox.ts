import { signal } from '@preact/signals';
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
      accounts.value = await api.accounts();
      activeAccount.value = accounts.value[0] || null;
      folders.value = activeAccount.value ? await api.folders(activeAccount.value.id) : [];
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
