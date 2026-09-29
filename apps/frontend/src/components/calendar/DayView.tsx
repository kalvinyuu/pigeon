import { useSignal, useSignalEffect } from "@preact/signals";
import { useQuery } from "@shopg41/ui";
import { eventsForDate, fetchEvents } from "@/signals/events";
import { AppLink } from "@/components/ui";
import { Alt } from "./EventDisplay";
import { months } from "./Grid";

const monLen = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

interface Todo {
  id: string;
  title: string;
  status: string;
  dueDate: string | null;
}

export default function DayView({
  year,
  month,
  day,
}: {
  year: number;
  month: string;
  day: number;
}) {
  const monthIdx = months.indexOf(month);
  const todos = useSignal<Todo[]>([]);

  const todosQuery = useQuery<{ todos: Todo[] }>(() => ({
    queryKey: ["todos"],
    queryFn: async () => {
      const r = await fetch("/api/todos");
      return r.ok ? r.json() : { todos: [] };
    },
  }));

  useSignalEffect(() => {
    fetchEvents();
  });

  useSignalEffect(() => {
    const dateKey = `${year}-${String(monthIdx + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    todos.value = (todosQuery.data.value?.todos ?? []).filter(
      (t: Todo) => t.status === "pending" && (t.dueDate || "").startsWith(dateKey)
    );
  });

  if (monthIdx === -1 || day < 1 || day > monLen[monthIdx]) {
    return (
      <div className="py-20 text-center">
        <h1 className="text-xl text-white/70">Invalid date</h1>
      </div>
    );
  }

  const dayEvents = eventsForDate(year, month, day).value;
  const longDate = new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(new Date(year, monthIdx, day));

  return (
    <div className="py-10 text-white">
      <div className="mx-auto max-w-2xl px-4">
        <AppLink
          href={`/calendar/${year}/${month}`}
          class="text-sm text-sky-300 transition-colors hover:text-sky-200"
        >
          ← {month} {year}
        </AppLink>
        <h1 className="font-display mb-6 mt-2 text-2xl font-semibold tracking-tight">
          {longDate}
        </h1>

        {dayEvents.length === 0 ? (
          <p className="text-sm text-white/50">No events this day.</p>
        ) : (
          <ul className="space-y-3">
            {dayEvents.map((event) => (
              <li
                key={event.id}
                className="relative rounded-xl border border-white/10 bg-slate-900/55 p-4 shadow-lg backdrop-blur-xl"
              >
                <Alt event={event} />
              </li>
            ))}
          </ul>
        )}

        <div className="mt-8">
          <h2 className="mb-3 text-lg font-semibold">Todos</h2>
          {todos.value.length === 0 ? (
            <p className="text-sm text-white/50">No todos due this day.</p>
          ) : (
            <ul className="space-y-2">
              {todos.value.map((t) => (
                <li
                  key={t.id}
                  className="truncate rounded-xl border border-white/10 bg-slate-900/55 p-3 text-sm shadow-lg backdrop-blur-xl"
                >
                  {t.title}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
