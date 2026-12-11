import { useSignal } from "@preact/signals"
import { updateEvent, deleteEvent, type EventData } from "@/signals/events"
import { useClickOutside } from "@/hooks/useClickOutside"

const FIELD =
  "w-full rounded-lg border border-white/15 bg-white/10 px-2 py-1 text-sm text-white outline-none placeholder:text-white/40 focus:border-sky-400"

function confirmDelete(id: number | string) {
  if (confirm("Delete this event?")) deleteEvent(id)
}

function EditFields({ event, onDone }: { event: EventData; onDone: () => void }) {
  const emoji = useSignal(event.emoji)
  const name = useSignal(event.name)
  const desc = useSignal(event.desc)
  return (
    <>
      <input
        name="emoji"
        aria-label="Emoji"
        autoComplete="off"
        placeholder="Emoji"
        class={FIELD}
        value={emoji.value}
        onInput={(e) => {
          emoji.value = (e.target as HTMLInputElement).value
          updateEvent(event.id, { emoji: emoji.value })
        }}
      />
      <input
        name="name"
        aria-label="Event name"
        autoComplete="off"
        placeholder="Event name"
        class={FIELD}
        value={name.value}
        onInput={(e) => {
          name.value = (e.target as HTMLInputElement).value
          updateEvent(event.id, { name: name.value })
        }}
      />
      <input
        name="description"
        aria-label="Description"
        autoComplete="off"
        placeholder="Description"
        class={FIELD}
        value={desc.value}
        onInput={(e) => {
          desc.value = (e.target as HTMLInputElement).value
          updateEvent(event.id, { desc: desc.value })
        }}
      />
      <div class="flex justify-end gap-3 pt-1 text-xs">
        <button
          type="button"
          onClick={onDone}
          class="rounded-lg px-2 py-1 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
        >
          Done
        </button>
        <button
          type="button"
          onClick={() => confirmDelete(event.id)}
          class="rounded-lg px-2 py-1 text-red-300 transition-colors hover:bg-white/10 hover:text-red-200"
        >
          Delete
        </button>
      </div>
    </>
  )
}

interface EventProps {
  event: EventData
}

export default function CalendarEvent({ event }: EventProps) {
  const isEditing = useSignal(false)
  const isVisible = useSignal(false)
  const ref = useSignal<HTMLDivElement | null>(null)

  useClickOutside(ref, () => (isVisible.value = false))

  if (isEditing.value && !event.readOnly) {
    return (
      <div class="absolute left-0 top-full z-50 mt-2 flex w-56 flex-col gap-2 rounded-xl border border-white/15 bg-slate-900/95 p-3 shadow-2xl backdrop-blur-xl">
        <EditFields event={event} onDone={() => (isEditing.value = false)} />
      </div>
    )
  }

  return (
    <span class="relative inline-block">
      <button
        type="button"
        aria-label={`Event: ${event.name || "untitled"}`}
        aria-expanded={isVisible.value}
        onClick={() => (isVisible.value = true)}
        class="mt-0.5 flex max-w-full items-center truncate rounded-full bg-white/10 px-1.5 py-px text-[11px] text-white/80 transition-colors hover:bg-white/20 hover:text-white"
      >
        {event.emoji || event.name || "•"}
      </button>
      {isVisible.value && (
        <div
          ref={(el) => {
            ref.value = el
          }}
          role="dialog"
          aria-label="Event details"
          class="absolute left-0 top-full z-50 mt-2 w-56 rounded-xl border border-white/15 bg-slate-900/95 p-4 text-white shadow-2xl backdrop-blur-xl"
        >
          <h3 class="truncate text-sm font-semibold">{event.name || "Untitled"}</h3>
          {event.location && <p class="mt-1 text-xs text-white/60">{event.location}</p>}
          {event.desc && (
            <p class="mt-1 max-h-32 overflow-y-auto text-xs leading-relaxed break-words text-white/70">
              {event.desc}
            </p>
          )}
          {!event.readOnly && (
            <div class="mt-3 flex justify-end gap-3 text-xs">
              <button
                type="button"
                onClick={() => (isEditing.value = true)}
                class="text-white/70 transition-colors hover:text-white"
              >
                Edit
              </button>
              <button
                type="button"
                onClick={() => confirmDelete(event.id)}
                class="text-red-300 transition-colors hover:text-red-200"
              >
                Delete
              </button>
            </div>
          )}
        </div>
      )}
    </span>
  )
}

interface AltProps {
  event: EventData
}

export function Alt({ event }: AltProps) {
  const isEditing = useSignal(false)

  if (isEditing.value && !event.readOnly) {
    return (
      <div class="flex flex-col gap-2">
        <EditFields event={event} onDone={() => (isEditing.value = false)} />
      </div>
    )
  }

  return (
    <div>
      <div class="flex items-start gap-3">
        {event.emoji && (
          <span class="text-xl" aria-hidden="true">
            {event.emoji}
          </span>
        )}
        <div class="min-w-0">
          <h3 class="truncate text-sm font-semibold text-white">{event.name || "Untitled"}</h3>
          {event.location && <p class="mt-1 text-xs text-white/60">{event.location}</p>}
          {event.desc && (
            <p class="mt-1 text-sm leading-relaxed break-words text-white/70">{event.desc}</p>
          )}
        </div>
      </div>
      {!event.readOnly && (
        <div class="mt-3 flex justify-end gap-3 text-xs">
          <button
            type="button"
            onClick={() => (isEditing.value = true)}
            class="text-white/70 transition-colors hover:text-white"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={() => confirmDelete(event.id)}
            class="text-red-300 transition-colors hover:text-red-200"
          >
            Delete
          </button>
        </div>
      )}
    </div>
  )
}
