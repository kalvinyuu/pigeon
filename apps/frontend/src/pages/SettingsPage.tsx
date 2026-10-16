import { useSignal, useComputed } from "@preact/signals"
import { queryClient, useQuery } from "@shopg41/ui"
import { api, type EmailAccount, type PluginInfo } from "../lib/api"
import "./Settings.css"

function SettingsPage() {
  const email = useSignal("")
  const domain = useSignal("")
  const saving = useSignal(false)

  const accountsQuery = useQuery<EmailAccount[]>(() => ({
    queryKey: ["settings-accounts"],
    queryFn: () => api.accounts(),
  }))
  const pluginsQuery = useQuery<PluginInfo[]>(() => ({
    queryKey: ["settings-plugins"],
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
    try {
      const res = await fetch("/api/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.value, domain: domain.value }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || "Failed to create account")
      }
      email.value = ""
      domain.value = ""
      await refresh()
    } catch (err: any) {
      alert(err.message || "Failed to create account")
    } finally {
      saving.value = false
    }
  }

  const handleApproveAccount = async (id: string) => {
    try {
      await api.verifyAccount(id)
      await refresh()
    } catch (err: any) {
      alert(err.message || "Failed to approve account")
    }
  }

  const handleDeleteAccount = async (id: string) => {
    if (!confirm("Remove this email account? This will delete all its emails.")) return
    const res = await fetch(`/api/accounts/${id}`, { method: "DELETE" })
    if (res.ok) await refresh()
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
        {loading.value ? (
          <p class="settings-loading">Loading…</p>
        ) : (
          <div class="accounts-list">
            {accounts.value.length === 0 && <p class="section-desc">No accounts yet.</p>}
            {accounts.value.map((account) => (
              <div key={account.id} class="account-item">
                <div class="account-info">
                  <span class="account-email">{account.email}</span>
                  <span class="account-domain">{account.domain}</span>
                </div>
                {account.isVerified ? (
                  <span class="status verified">Verified</span>
                ) : (
                  <button class="account-approve" onClick={() => handleApproveAccount(account.id)}>
                    Approve
                  </button>
                )}
                <button
                  class="account-delete"
                  aria-label={`Remove account ${account.email}`}
                  onClick={() => handleDeleteAccount(account.id)}
                >
                  ✕
                </button>
              </div>
            ))}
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
