import { signal, computed } from "@preact/signals"
import { runtimeBase, queryClient } from "@shopg41/ui"

export interface EventData {
  id: number | string
  emoji: string
  name: string
  desc: string
  destination: string
  altDestination: string
  // Synced JMAP events carry real start/end times and are read-only here; the
  // mail server stays the source of truth.
  startTime?: string | null
  endTime?: string | null
  allDay?: boolean
  location?: string | null
  readOnly?: boolean
}

function tenantHeader(): Record<string, string> {
  // Path-mounted (shopg41.com/pigeon): the host is the platform host, so let
  // the worker resolve the tenant from the proxy-rewritten Host header.
  if (runtimeBase() !== "/") return {}
  const host = window.location.hostname
  const parts = host.split(".")
  if (host === "localhost" || host === "127.0.0.1" || parts.length < 2) return {}
  const sub = parts[0]
  return { "x-tenant": sub }
}

export const eventsSignal = signal<EventData[]>([])
export const yearSignal = signal<number>(new Date().getFullYear())

interface MailEvent {
  id: string
  title: string | null
  description: string | null
  startTime: string | null
  endTime: string | null
  allDay: boolean | null
  location: string | null
}

function monthIndex(month: string, year: number): number {
  const parsed = new Date(`${month} 1, ${year}`).getMonth()
  return Number.isNaN(parsed) ? -1 : parsed
}

export function eventsForDate(year: number, month: string, day: number) {
  const monthIdx = monthIndex(month, year)
  const dest = `gen-${day}-${month}-${year}`
  const altDest = `cc-${day}-${month}-${year}`
  return computed(() =>
    eventsSignal.value.filter((e) => {
      if (e.startTime) {
        const d = new Date(e.startTime)
        if (Number.isNaN(d.getTime())) return false
        // All-day events are stored at UTC midnight; compare UTC parts so a
        // negative timezone does not move them to the previous day.
        const y = e.allDay ? d.getUTCFullYear() : d.getFullYear()
        const m = e.allDay ? d.getUTCMonth() : d.getMonth()
        const dd = e.allDay ? d.getUTCDate() : d.getDate()
        return y === year && m === monthIdx && dd === day
      }
      return e.destination === dest || e.altDestination === altDest
    }),
  )
}

export async function fetchEvents() {
  try {
    eventsSignal.value = await queryClient.fetchQuery({
      queryKey: ["events"],
      queryFn: async () => {
        const [localRes, mailRes] = await Promise.all([
          fetch("/api/events", { headers: tenantHeader() }),
          fetch("/api/calendar/events", { headers: tenantHeader() }),
        ])
        if (!localRes.ok) throw new Error(`Failed to load events (${localRes.status})`)
        const local = (await localRes.json()) as EventData[]
        const mail = mailRes.ok ? ((await mailRes.json()).events as MailEvent[]) : []
        const synced: EventData[] = mail.map((e) => ({
          id: `mail-${e.id}`,
          emoji: "",
          name: e.title || "Untitled",
          desc: e.description || "",
          destination: "",
          altDestination: "",
          startTime: e.startTime,
          endTime: e.endTime,
          allDay: Boolean(e.allDay),
          location: e.location,
          readOnly: true,
        }))
        return [...local, ...synced]
      },
    })
  } catch (err) {
    console.error("Failed to fetch events:", err)
  }
}

export async function addEvent(data: Omit<EventData, "id">) {
  const res = await fetch("/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...tenantHeader() },
    body: JSON.stringify(data),
  })
  if (res.ok) {
    const newEvent = await res.json()
    eventsSignal.value = [...eventsSignal.value, newEvent]
    queryClient.invalidateQueries({ queryKey: ["events"] })
    return newEvent
  }
  return null
}

export async function updateEvent(id: number | string, data: Partial<EventData>) {
  if (typeof id !== "number") return null
  const res = await fetch(`/api/events/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...tenantHeader() },
    body: JSON.stringify(data),
  })
  if (res.ok) {
    const updated = await res.json()
    eventsSignal.value = eventsSignal.value.map((e) => (e.id === id ? { ...e, ...updated } : e))
    queryClient.invalidateQueries({ queryKey: ["events"] })
    return updated
  }
  return null
}

export async function deleteEvent(id: number | string) {
  if (typeof id !== "number") return false
  const res = await fetch(`/api/events/${id}`, {
    method: "DELETE",
    headers: tenantHeader(),
  })
  if (res.ok) {
    eventsSignal.value = eventsSignal.value.filter((e) => e.id !== id)
    queryClient.invalidateQueries({ queryKey: ["events"] })
    return true
  }
  return false
}
