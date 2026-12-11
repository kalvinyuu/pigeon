import { useSignal, useComputed } from "@preact/signals"
import { queryClient, useQuery } from "@shopg41/ui"
import { api, type AddressBookContact, type Contact } from "../lib/api"
import { Button, Card, EmptyState, Field, INPUT, PageHeader } from "../components/ui"

function ContactsPage() {
  const search = useSignal("")
  const newEmail = useSignal("")
  const newName = useSignal("")
  const newConsent = useSignal("unknown")
  const saving = useSignal(false)
  const formError = useSignal("")
  const editingId = useSignal<number | null>(null)
  const editTags = useSignal("")
  const editConsent = useSignal("unknown")

  const contactsQuery = useQuery<Contact[]>(() => ({
    queryKey: ["contacts", search.value],
    staleTime: 0,
    queryFn: () => api.contacts(search.value.trim() || undefined),
  }))
  const contacts = useComputed(() => contactsQuery.data.value ?? [])
  const loading = useComputed(() => contactsQuery.isLoading.value)

  const bookQuery = useQuery<AddressBookContact[]>(() => ({
    queryKey: ["address-book", search.value],
    staleTime: 0,
    queryFn: () => api.addressBook(search.value.trim() || undefined),
  }))
  const book = useComputed(() => bookQuery.data.value ?? [])

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["contacts"] })
  }

  const createContact = async (e: Event) => {
    e.preventDefault()
    if (!newEmail.value.trim()) return
    saving.value = true
    formError.value = ""
    try {
      await api.createContact({
        email: newEmail.value.trim(),
        name: newName.value.trim() || undefined,
        consentStatus: newConsent.value,
      })
      newEmail.value = ""
      newName.value = ""
      newConsent.value = "unknown"
      await refresh()
    } catch (err: any) {
      formError.value = err.message || "Could not add contact"
    } finally {
      saving.value = false
    }
  }

  const startEdit = (contact: Contact) => {
    editingId.value = contact.id
    editTags.value = (contact.tags || []).join(", ")
    editConsent.value = contact.consentStatus
  }

  const saveEdit = async (id: number) => {
    try {
      await api.updateContact(id, {
        consentStatus: editConsent.value,
        tags: editTags.value
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      })
      editingId.value = null
      await refresh()
    } catch (err: any) {
      formError.value = err.message || "Could not update contact"
    }
  }

  const consentColor = (status: string) => {
    if (status === "subscribed") return "text-green-600"
    if (status === "unsubscribed") return "text-amber-600"
    if (status === "bounced" || status === "complained") return "text-red-600"
    return "text-sg-muted"
  }

  return (
    <div class="mx-auto max-w-4xl px-6 py-8">
      <PageHeader
        title="Contacts"
        meta={`${contacts.value.length} contact${contacts.value.length === 1 ? "" : "s"}`}
      />
      <Card class="mb-6 p-5">
        <form onSubmit={createContact} class="grid gap-3 sm:grid-cols-4">
          <Field label="Email" htmlFor="contact-email">
            <input
              id="contact-email"
              type="email"
              required
              class={INPUT}
              value={newEmail.value}
              onInput={(e) => (newEmail.value = (e.target as HTMLInputElement).value)}
            />
          </Field>
          <Field label="Name" htmlFor="contact-name">
            <input
              id="contact-name"
              type="text"
              class={INPUT}
              value={newName.value}
              onInput={(e) => (newName.value = (e.target as HTMLInputElement).value)}
            />
          </Field>
          <Field label="Consent" htmlFor="contact-consent">
            <select
              id="contact-consent"
              class={INPUT}
              value={newConsent.value}
              onChange={(e) => (newConsent.value = (e.target as HTMLSelectElement).value)}
            >
              <option value="unknown">Unknown</option>
              <option value="subscribed">Subscribed</option>
              <option value="unsubscribed">Unsubscribed</option>
            </select>
          </Field>
          <div class="flex items-end">
            <Button type="submit" disabled={saving.value}>
              {saving.value ? "Adding…" : "Add contact"}
            </Button>
          </div>
        </form>
        {formError.value && <p class="mt-3 text-sm text-sg-danger">{formError.value}</p>}
      </Card>

      <div class="mb-4">
        <input
          type="search"
          placeholder="Search contacts…"
          class={INPUT}
          value={search.value}
          onInput={(e) => (search.value = (e.target as HTMLInputElement).value)}
        />
      </div>

      {loading.value ? (
        <p class="py-8 text-center text-sm text-sg-muted">Loading…</p>
      ) : contacts.value.length === 0 ? (
        <EmptyState
          title="No contacts yet"
          body="Contacts are captured from mail you send and receive, or add them here."
        />
      ) : (
        <div class="overflow-x-auto rounded-sg-lg border border-sg-border bg-sg-surface">
          <table class="w-full text-sm">
            <thead>
              <tr class="border-b border-sg-border text-left text-xs uppercase tracking-wide text-sg-muted">
                <th class="px-3 py-2">Email</th>
                <th class="px-3 py-2">Name</th>
                <th class="px-3 py-2">Consent</th>
                <th class="px-3 py-2">Tags</th>
                <th class="px-3 py-2">Last activity</th>
                <th class="px-3 py-2"></th>
              </tr>
            </thead>
            <tbody>
              {contacts.value.map((contact) => (
                <tr key={contact.id} class="border-b border-sg-border last:border-b-0">
                  <td class="px-3 py-2 text-sg-text">{contact.email}</td>
                  <td class="px-3 py-2 text-sg-muted">{contact.name || "—"}</td>
                  <td class="px-3 py-2">
                    {editingId.value === contact.id ? (
                      <select
                        class={INPUT}
                        value={editConsent.value}
                        onChange={(e) =>
                          (editConsent.value = (e.target as HTMLSelectElement).value)
                        }
                      >
                        <option value="unknown">Unknown</option>
                        <option value="subscribed">Subscribed</option>
                        <option value="unsubscribed">Unsubscribed</option>
                        <option value="bounced">Bounced</option>
                        <option value="complained">Complained</option>
                      </select>
                    ) : (
                      <span class={consentColor(contact.consentStatus)}>
                        {contact.consentStatus}
                      </span>
                    )}
                  </td>
                  <td class="px-3 py-2 text-sg-muted">
                    {editingId.value === contact.id ? (
                      <input
                        class={INPUT}
                        value={editTags.value}
                        onInput={(e) => (editTags.value = (e.target as HTMLInputElement).value)}
                        placeholder="tag1, tag2"
                      />
                    ) : (
                      (contact.tags || []).join(", ") || "—"
                    )}
                  </td>
                  <td class="px-3 py-2 text-sg-muted">
                    {contact.lastActivity
                      ? new Date(contact.lastActivity).toLocaleDateString()
                      : "—"}
                  </td>
                  <td class="px-3 py-2">
                    {editingId.value === contact.id ? (
                      <div class="flex gap-2">
                        <Button variant="secondary" onClick={() => saveEdit(contact.id)}>
                          Save
                        </Button>
                        <Button variant="ghost" onClick={() => (editingId.value = null)}>
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button variant="ghost" onClick={() => startEdit(contact)}>
                        Edit
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Card class="mt-6 p-5">
        <h2 class="text-sm font-semibold text-sg-text">From your mail server</h2>
        <p class="mt-1 text-xs text-sg-muted">
          Address book synced from your mailbox. Edit it in your mail client.
        </p>
        {book.value.length === 0 ? (
          <p class="mt-4 text-sm text-sg-muted">No synced contacts yet.</p>
        ) : (
          <ul class="mt-4 divide-y divide-sg-border">
            {book.value.map((person) => (
              <li key={person.id} class="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-2">
                <span class="text-sm text-sg-text">{person.name || "Unnamed"}</span>
                <span class="text-sm text-sg-muted">
                  {person.emails.map((e) => e.address).join(", ")}
                </span>
                {person.organization && (
                  <span class="text-xs text-sg-muted">{person.organization}</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

export default ContactsPage
