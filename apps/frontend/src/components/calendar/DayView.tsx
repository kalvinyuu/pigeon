import { useSignal, useSignalEffect } from "@preact/signals";
import { useQuery } from "@shopg41/ui";
import { eventsForDate, fetchEvents } from "@/signals/events";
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
    return <h1 className="text-center mt-20 text-xl">Invalid date</h1>;
  }

  const dayEvents = eventsForDate(year, month, day).value;
  const dateKey = `${year}-${String(monthIdx + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  return (
    <div className="bg-gray-800 min-h-screen pt-16 text-white">
      <div className="max-w-2xl mx-auto px-4">
        <a
          href={`/calendar/${year}/${month}`}
          className="text-sm text-blue-400 hover:underline"
        >
          ← {month} {year}
        </a>
        <h1 className="text-2xl font-bold mt-2 mb-6">
          {day} {month} {year}
        </h1>

        {dayEvents.length === 0 ? (
          <p className="text-gray-400 text-sm">No events this day.</p>
        ) : (
          <ul className="space-y-3">
            {dayEvents.map((event) => (
              <li
                key={event.id}
                className="relative bg-gray-700 rounded-lg p-4"
              >
                <Alt event={event} />
              </li>
            ))}
          </ul>
        )}

        <div className="mt-8">
          <h2 className="text-lg font-semibold mb-3">Todos</h2>
          {todos.value.length === 0 ? (
            <p className="text-gray-400 text-sm">No todos due this day.</p>
          ) : (
            <ul className="space-y-2">
              {todos.value.map((t) => (
                <li key={t.id} className="bg-gray-700 rounded-lg p-3 text-sm">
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
