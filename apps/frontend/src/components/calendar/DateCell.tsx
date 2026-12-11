import { useSignal } from "@preact/signals"
import { eventsForDate, addEvent, type EventData } from "@/signals/events"
import { AppLink } from "@/components/ui"
import Event from "./EventDisplay"
import { useClickOutside } from "@/hooks/useClickOutside"

const now = new Date()
const TODAY = {
  year: now.getFullYear(),
  day: now.getDate(),
  month: now.toLocaleString("en-US", { month: "long" }),
}

const FIELD =
  "block w-full rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-sm text-white outline-none placeholder:text-white/40 focus:border-sky-400"

function Modal({ uuid, dist, onClose }: { uuid: string; dist: string; onClose: () => void }) {
  const emoji = useSignal("")
  const name = useSignal("")
  const desc = useSignal("")

  function getAltDist() {
    return dist === "gen" ? "cc" : "gen"
  }

  function handleSubmit() {
    const altDist = getAltDist()
    const [dayPart, monthPart, yearPart] = uuid.split("-")
    const start = new Date(`${monthPart} ${dayPart}, ${yearPart} 00:00:00`)
    const end = new Date(start)
    end.setDate(end.getDate() + 1)
    addEvent({
      emoji: emoji.value,
      name: name.value,
      desc: desc.value,
      destination: `${dist}-${uuid}`,
      altDestination: `${altDist}-${uuid}`,
      startTime: Number.isNaN(start.getTime()) ? null : start.toISOString(),
      endTime: Number.isNaN(end.getTime()) ? null : end.toISOString(),
      allDay: true,
    })
    desc.value = ""
    emoji.value = ""
    name.value = ""
    onClose()
  }

  return (
    <div
      role="dialog"
      aria-label="Add event"
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose()
      }}
      className="absolute left-0 top-full z-50 mt-2 w-56 space-y-3 rounded-xl border border-white/15 bg-slate-900/95 p-4 shadow-2xl backdrop-blur-xl"
    >
      <p className="text-center text-[11px] font-medium uppercase tracking-wider text-white/50">
        {uuid}
      </p>
      <div className="flex flex-col space-y-2">
        <input
          name="emoji"
          aria-label="Emoji"
          autoComplete="off"
          spellcheck={false}
          placeholder="Emoji"
          className={FIELD}
          value={emoji.value}
          onChange={(e) => (emoji.value = (e.target as HTMLInputElement).value)}
        />
        <input
          name="name"
          aria-label="Event name"
          autoComplete="off"
          placeholder="Event name"
          className={FIELD}
          value={name.value}
          onChange={(e) => (name.value = (e.target as HTMLInputElement).value)}
        />
        <input
          name="description"
          aria-label="Description"
          autoComplete="off"
          placeholder="Description"
          className={FIELD}
          value={desc.value}
          onChange={(e) => (desc.value = (e.target as HTMLInputElement).value)}
        />
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-3 py-1.5 text-sm text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="rounded-lg bg-sky-500 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-sky-400"
          >
            Add Event
          </button>
        </div>
      </div>
    </div>
  )
}

export default function TableDate({ uuid, dist }: { uuid: string; dist: string }) {
  const showModal = useSignal(false)
  const modalRef = useSignal<HTMLDivElement | null>(null)

  useClickOutside(modalRef, () => (showModal.value = false))

  const dayNum = uuid.match(/\d+/g)?.[0] ?? ""
  const parts = uuid.split("-")
  const day = parseInt(parts[0])
  const month = parts[1]
  const year = parseInt(parts[2])
  const dayEvents = eventsForDate(year, month, day).value

  const isToday = year === TODAY.year && month === TODAY.month && day === TODAY.day

  return (
    <div id={`${dist}-${uuid}`} className="group relative px-0.5">
      <div className="flex items-center gap-0.5">
        <AppLink
          href={`/calendar/${year}/${month}/${day}`}
          aria-label={`${month} ${day}, ${year}`}
          class={`grid h-7 w-7 place-items-center rounded-full text-[13px] no-underline transition-colors ${
            isToday
              ? "bg-sky-500 font-semibold text-white shadow-md shadow-sky-500/30"
              : "text-white/85 hover:bg-white/15 hover:text-white"
          }`}
        >
          {dayNum}
        </AppLink>
        <button
          type="button"
          aria-label={`Add event on ${month} ${day}, ${year}`}
          onClick={() => (showModal.value = true)}
          className="grid h-5 w-5 place-items-center rounded-full text-white/30 opacity-100 transition-all hover:bg-white/15 hover:text-white focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
        >
          +
        </button>
      </div>
      {showModal.value && (
        <div
          ref={(el) => {
            modalRef.value = el
          }}
        >
          <Modal uuid={uuid} onClose={() => (showModal.value = false)} dist={dist} />
        </div>
      )}
      {dayEvents.map((event: EventData) => (
        <Event key={event.id} event={event} />
      ))}
    </div>
  )
}
