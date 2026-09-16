import { signal, computed } from "@preact/signals";
import { runtimeBase, queryClient } from "@shopg41/ui";

export interface EventData {
  id: number;
  emoji: string;
  name: string;
  desc: string;
  destination: string;
  altDestination: string;
}

function tenantHeader(): Record<string, string> {
  // Path-mounted (shopg41.com/pigeon): the host is the platform host, so let
  // the worker resolve the tenant from the proxy-rewritten Host header.
  if (runtimeBase() !== "/") return {};
  const host = window.location.hostname;
  const parts = host.split(".");
  if (host === "localhost" || host === "127.0.0.1" || parts.length < 2) return {};
  const sub = parts[0];
  return { "x-tenant": sub };
}

export const eventsSignal = signal<EventData[]>([]);
export const yearSignal = signal<number>(new Date().getFullYear());

export function eventsForDate(year: number, month: string, day: number) {
  return computed(() => {
    const dest = `gen-${day}-${month}-${year}`;
    const altDest = `cc-${day}-${month}-${year}`;
    return eventsSignal.value.filter(
      (e) => e.destination === dest || e.altDestination === altDest
    );
  });
}

export async function fetchEvents() {
  try {
    eventsSignal.value = await queryClient.fetchQuery({
      queryKey: ["events"],
      queryFn: async () => {
        const res = await fetch("/api/events", { headers: tenantHeader() });
        if (!res.ok) throw new Error(`Failed to load events (${res.status})`);
        return (await res.json()) as EventData[];
      },
    });
  } catch (err) {
    console.error("Failed to fetch events:", err);
  }
}

export async function addEvent(data: Omit<EventData, "id">) {
  const res = await fetch("/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...tenantHeader() },
    body: JSON.stringify(data),
  });
  if (res.ok) {
    const newEvent = await res.json();
    eventsSignal.value = [...eventsSignal.value, newEvent];
    queryClient.invalidateQueries({ queryKey: ["events"] });
    return newEvent;
  }
  return null;
}

export async function updateEvent(id: number, data: Partial<EventData>) {
  const res = await fetch(`/api/events/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...tenantHeader() },
    body: JSON.stringify(data),
  });
  if (res.ok) {
    const updated = await res.json();
    eventsSignal.value = eventsSignal.value.map((e) =>
      e.id === id ? { ...e, ...updated } : e
    );
    queryClient.invalidateQueries({ queryKey: ["events"] });
    return updated;
  }
  return null;
}

export async function deleteEvent(id: number) {
  const res = await fetch(`/api/events/${id}`, {
    method: "DELETE",
    headers: tenantHeader(),
  });
  if (res.ok) {
    eventsSignal.value = eventsSignal.value.filter((e) => e.id !== id);
    queryClient.invalidateQueries({ queryKey: ["events"] });
    return true;
  }
  return false;
}
