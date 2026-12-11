import { useSignal, useComputed } from "@preact/signals"
import { queryClient, useQuery } from "@shopg41/ui"
import { api, type EmailAccount, type PluginInfo } from "../lib/api"
import { loadMailbox } from "../lib/mailbox"
import "./Settings.css"

function SettingsPage() {
  const email = useSignal("")
  const domain = useSignal("")
  const saving = useSignal(false)
  const formError = useSignal("")
  const listError = useSignal("")
  const pendingDelete = useSignal<string | null>(null)
  const jmapFor = useSignal<string | null>(null)
  const jmapUrl = useSignal("https://mail.shopg41.com")
  const jmapUser = useSignal("")
  const jmapPass = useSignal("")
  const jmapBusy = useSignal(false)
  const jmapError = useSignal("")

  const accountsQuery = useQuery<EmailAccount[]>(() => ({
    queryKey: ["settings-accounts"],
    staleTime: 0,
    queryFn: () => api.accounts(),
  }))
  const pluginsQuery = useQuery<PluginInfo[]>(() => ({
    queryKey: ["settings-plugins"],
    staleTime: 0,
    queryFn: () => api.plugins(),
  }))
  const accounts = useComputed(() => accountsQuery.data.value ?? [])
  const plugins = useComputed(() => pluginsQuery.data.value ?? [])
  const loading = useComputed(() => accountsQuery.isLoading.value || pluginsQuery.isLoading.value)

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["settings-accounts"] })
    await queryClient.invalidateQueries({ queryKey: ["settings-plugins"] })
  }

  const togglePlugin = async (name: string, enabled: boolean) => {
    await api.updatePlugin(name, { enabled }).catch(() => {})
    await refresh()
  }

  const setConfig = async (name: string, key: string, value: unknown) => {
    await api.updatePlugin(name, { config: { [key]: value } }).catch(() => {})
    await refresh()
  }

  const handleCreateAccount = async (e: Event) => {
    e.preventDefault()
    if (!email.value || !domain.value) return
    saving.value = true
    formError.value = ""
    try {
      await api.createAccount({ email: email.value, domain: domain.value })
      email.value = ""
      domain.value = ""
      await Promise.all([refresh(), loadMailbox(true)])
    } catch (err: any) {
      formError.value = err.message || "Failed to create account"
    } finally {
      saving.value = false
    }
  }

  const handleApproveAccount = async (id: string) => {
    listError.value = ""
    try {
      await api.verifyAccount(id)
      await refresh()
    } catch (err: any) {
      listError.value = err.message || "Failed to approve account"
    }
  }

  const handleDeleteAccount = async (id: string) => {
    listError.value = ""
    try {
      await api.deleteAccount(id)
      pendingDelete.value = null
      await Promise.all([refresh(), loadMailbox(true)])
    } catch (err: any) {
      listError.value = err.message || "Failed to remove account"
    }
  }

  const openJmap = (account: EmailAccount) => {
    jmapFor.value = account.id
    jmapUser.value = account.jmapUsername || account.email
    jmapUrl.value = account.jmapUrl || "https://mail.shopg41.com"
    jmapPass.value = ""
    jmapError.value = ""
  }

  const handleConnectJmap = async (account: EmailAccount) => {
    jmapBusy.value = true
    jmapError.value = ""
    try {
      await api.connectJmap(account.id, {
        url: jmapUrl.value.trim(),
        username: jmapUser.value.trim(),
        password: jmapPass.value,
      })
      jmapFor.value = null
      jmapPass.value = ""
      await refresh()
    } catch (err: any) {
      jmapError.value = err.message || "Could not connect"
    } finally {
      jmapBusy.value = false
    }
  }

  const handleDisconnectJmap = async (id: string) => {
    jmapBusy.value = true
    jmapError.value = ""
    try {
      await api.disconnectJmap(id)
      await refresh()
    } catch (err: any) {
      jmapError.value = err.message || "Could not disconnect"
    } finally {
      jmapBusy.value = false
    }
  }

  const handleSyncJmap = async (id: string) => {
    jmapBusy.value = true
    jmapError.value = ""
    try {
      await api.syncJmap(id)
      await Promise.all([refresh(), loadMailbox(true)])
    } catch (err: any) {
      jmapError.value = err.message || "Sync failed"
    } finally {
      jmapBusy.value = false
    }
  }

  return (
    <div class="settings">
      <h2>Settings</h2>
      <section class="settings-section">
        <h3>Email Accounts</h3>
        <p class="section-desc">Add custom domain email addresses</p>
        <form onSubmit={handleCreateAccount} class="add-account-form">
          <input
            type="email"
            aria-label="Email address"
            autoComplete="off"
            spellcheck={false}
            placeholder="email@yourdomain.com"
            value={email}
            onInput={(e) => (email.value = (e.target as HTMLInputElement).value)}
            required
          />
          <input
            type="text"
            aria-label="Domain"
            autoComplete="off"
            spellcheck={false}
            placeholder="yourdomain.com"
            value={domain}
            onInput={(e) => (domain.value = (e.target as HTMLInputElement).value)}
            required
          />
          <button type="submit" disabled={saving.value}>
            {saving.value ? "Adding…" : "Add Account"}
          </button>
        </form>
        {formError.value && (
          <p class="settings-error" role="alert">
            {formError.value}
          </p>
        )}
        {listError.value && (
          <p class="settings-error" role="alert">
            {listError.value}
          </p>
        )}
        {loading.value ? (
          <p class="settings-loading">Loading…</p>
        ) : (
          <div class="accounts-list">
            {accounts.value.length === 0 && <p class="section-desc">No accounts yet.</p>}
            {accounts.value.map((account) => (
              <div key={account.id}>
                <div class="account-item">
                  <div class="account-info">
                    <span class="account-email">{account.email}</span>
                    <span class="account-domain">
                      {account.domain}
                      {account.jmapConnected ? " · mail server connected" : ""}
                    </span>
                  </div>
                  {account.isVerified ? (
                    <span class="status verified">Verified</span>
                  ) : (
                    <button
                      class="account-approve"
                      onClick={() => handleApproveAccount(account.id)}
                    >
                      Approve
                    </button>
                  )}
                  {account.jmapConnected ? (
                    <span class="account-confirm">
                      <button
                        class="account-approve"
                        disabled={jmapBusy.value}
                        onClick={() => handleSyncJmap(account.id)}
                      >
                        Sync
                      </button>
                      <button
                        class="account-delete"
                        disabled={jmapBusy.value}
                        onClick={() => handleDisconnectJmap(account.id)}
                      >
                        Disconnect
                      </button>
                    </span>
                  ) : (
                    <button class="account-approve" onClick={() => openJmap(account)}>
                      Connect mail server
                    </button>
                  )}
                  {pendingDelete.value === account.id ? (
                    <span class="account-confirm">
                      <button
                        class="account-approve"
                        onClick={() => handleDeleteAccount(account.id)}
                      >
                        Remove
                      </button>
                      <button class="account-delete" onClick={() => (pendingDelete.value = null)}>
                        Cancel
                      </button>
                    </span>
                  ) : (
                    <button
                      class="account-delete"
                      aria-label={`Remove account ${account.email}`}
                      onClick={() => (pendingDelete.value = account.id)}
                    >
                      ✕
                    </button>
                  )}
                </div>
                {jmapFor.value === account.id && (
                  <form
                    class="add-account-form"
                    onSubmit={(e) => {
                      e.preventDefault()
                      handleConnectJmap(account)
                    }}
                  >
                    <input
                      type="url"
                      aria-label="Mail server URL"
                      placeholder="https://mail.example.com"
                      value={jmapUrl.value}
                      onInput={(e) => (jmapUrl.value = (e.target as HTMLInputElement).value)}
                    />
                    <input
                      type="text"
                      aria-label="Mail server username"
                      autoComplete="username"
                      placeholder={account.email}
                      value={jmapUser.value}
                      onInput={(e) => (jmapUser.value = (e.target as HTMLInputElement).value)}
                    />
                    <input
                      type="password"
                      aria-label="App password"
                      autoComplete="current-password"
                      placeholder="App password"
                      value={jmapPass.value}
                      onInput={(e) => (jmapPass.value = (e.target as HTMLInputElement).value)}
                      required
                    />
                    <button type="submit" disabled={jmapBusy.value}>
                      {jmapBusy.value ? "Connecting…" : "Connect"}
                    </button>
                    <button type="button" onClick={() => (jmapFor.value = null)}>
                      Cancel
                    </button>
                  </form>
                )}
              </div>
            ))}
            {jmapError.value && (
              <p class="settings-error" role="alert">
                {jmapError.value}
              </p>
            )}
          </div>
        )}
      </section>
      <section class="settings-section">
        <h3>Plugins</h3>
        <p class="section-desc">Enable optional features for this workspace</p>
        {plugins.value.length === 0 && <p class="section-desc">No plugins available.</p>}
        {plugins.value.map((plugin) => (
          <div key={plugin.name} class="plugin-item">
            <div class="plugin-head">
              <label class="plugin-toggle">
                <input
                  type="checkbox"
                  checked={plugin.enabled}
                  onChange={(e) =>
                    togglePlugin(plugin.name, (e.target as HTMLInputElement).checked)
                  }
                />
                <span class="plugin-name">{plugin.name}</span>
              </label>
              <span class="plugin-version">v{plugin.version}</span>
            </div>
            {plugin.enabled && plugin.config.length > 0 && (
              <div class="plugin-config">
                {plugin.config.map((field) => {
                  const value = plugin.values[field.key] ?? field.default ?? ""
                  return (
                    <label key={field.key} class="plugin-field">
                      <span class="plugin-field-label">{field.label}</span>
                      {field.type === "boolean" ? (
                        <input
                          type="checkbox"
                          checked={Boolean(value)}
                          onChange={(e) =>
                            setConfig(
                              plugin.name,
                              field.key,
                              (e.target as HTMLInputElement).checked,
                            )
                          }
                        />
                      ) : field.type === "select" ? (
                        <select
                          value={String(value)}
                          onChange={(e) =>
                            setConfig(plugin.name, field.key, (e.target as HTMLSelectElement).value)
                          }
                        >
                          {(field.options || []).map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type={field.type === "number" ? "number" : "text"}
                          defaultValue={String(value)}
                          onBlur={(e) =>
                            setConfig(plugin.name, field.key, (e.target as HTMLInputElement).value)
                          }
                        />
                      )}
                    </label>
                  )
                })}
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  )
}

export default SettingsPage
