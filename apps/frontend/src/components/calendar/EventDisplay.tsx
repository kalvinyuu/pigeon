import { useSignal } from "@preact/signals";
import { updateEvent, deleteEvent, type EventData } from "@/signals/events";
import { useClickOutside } from "@/hooks/useClickOutside";

interface EventProps {
  event: EventData;
}

export default function CalendarEvent({ event }: EventProps) {
  const isEditing = useSignal(false);
  const isVisible = useSignal(false);
  const ref = useSignal<HTMLDivElement | null>(null);

  useClickOutside(ref, () => (isVisible.value = false));

  if (isEditing.value) {
    return (
      <span className="flex flex-col absolute">
        <input
          value={event.emoji}
          onChange={(e) =>
            updateEvent(event.id, { emoji: (e.target as HTMLInputElement).value })
          }
        />
        <input
          value={event.name}
          onChange={(e) =>
            updateEvent(event.id, { name: (e.target as HTMLInputElement).value })
          }
        />
        <input
          value={event.desc}
          onChange={(e) =>
            updateEvent(event.id, { desc: (e.target as HTMLInputElement).value })
          }
        />
        <span>
          <button onClick={() => (isEditing.value = false)}>save</button>
          <button onClick={() => deleteEvent(event.id)}>remove</button>
        </span>
      </span>
    );
  }

  return (
    <span className="relative inline-block">
      <a
        onClick={() => (isVisible.value = true)}
        className="rounded border border-black inline max-h-11 whitespace-nowrap cursor-pointer"
      >
        {event.emoji}
      </a>
      {isVisible.value && (
        <div
          ref={(el) => {
            ref.value = el;
          }}
          className="overflow-visible absolute left-0 top-full z-50 mt-1 bg-white text-black p-8 rounded shadow-lg"
        >
          <div>
            <h3>{event.name}</h3>
            <p>{event.desc}</p>
          </div>
          <div>
            <button onClick={() => (isEditing.value = true)}>edit</button>
            <button onClick={() => deleteEvent(event.id)}>remove</button>
          </div>
        </div>
      )}
    </span>
  );
}

interface AltProps {
  event: EventData;
}

export function Alt({ event }: AltProps) {
  const isEditing = useSignal(false);

  return (
    <div>
      {isEditing.value ? (
        <div className="flex flex-col absolute">
          <input
            value={event.emoji}
            onChange={(e) =>
              updateEvent(event.id, { emoji: (e.target as HTMLInputElement).value })
            }
          />
          <input
            value={event.name}
            onChange={(e) =>
              updateEvent(event.id, { name: (e.target as HTMLInputElement).value })
            }
          />
          <input
            value={event.desc}
            onChange={(e) =>
              updateEvent(event.id, { desc: (e.target as HTMLInputElement).value })
            }
          />
          <div>
            <button onClick={() => (isEditing.value = false)}>save</button>
            <button onClick={() => deleteEvent(event.id)}>remove</button>
          </div>
        </div>
      ) : (
        <div>
          {event.emoji}
          <div>
            <h3>{event.name}</h3>
            <p>{event.desc}</p>
          </div>
          <div>
            <button onClick={() => (isEditing.value = true)}>edit</button>
            <button onClick={() => deleteEvent(event.id)}>remove</button>
          </div>
        </div>
      )}
    </div>
  );
}
