import { useSignal } from "@preact/signals";
import {
  eventsForDate,
  addEvent,
  type EventData,
} from "@/signals/events";
import Event from "./EventDisplay";
import { useClickOutside } from "@/hooks/useClickOutside";

function Modal({
  uuid,
  dist,
  onClose,
}: {
  uuid: string;
  dist: string;
  onClose: () => void;
}) {
  const emoji = useSignal("");
  const name = useSignal("");
  const desc = useSignal("");

  function getAltDist() {
    return dist === "gen" ? "cc" : "gen";
  }

  function handleSubmit() {
    const altDist = getAltDist();
    addEvent({
      emoji: emoji.value,
      name: name.value,
      desc: desc.value,
      destination: `${dist}-${uuid}`,
      altDestination: `${altDist}-${uuid}`,
    });
    desc.value = "";
    emoji.value = "";
    name.value = "";
    onClose();
  }

  return (
    <div className="flex-col absolute left-0 top-full z-50 mt-1 w-52 bg-slate-500 p-6 rounded-md space-y-2 overflow-visible shadow-lg">
      <p className="text-center">{uuid}</p>
      <div className="flex-col space-y-2">
        <input
          className="block"
          placeholder=" Symbol"
          value={emoji.value}
          onChange={(e) => (emoji.value = (e.target as HTMLInputElement).value)}
        />
        <input
          className="block"
          placeholder=" Event name"
          value={name.value}
          onChange={(e) => (name.value = (e.target as HTMLInputElement).value)}
        />
        <input
          className="block"
          placeholder=" Description"
          value={desc.value}
          onChange={(e) => (desc.value = (e.target as HTMLInputElement).value)}
        />
        <div className="block space-x-4">
          <button
            className="bg-slate-100 py-1 px-2 rounded-lg"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            className="bg-slate-100 py-1 px-2 rounded-lg"
            onClick={handleSubmit}
          >
            Confirm
          </button>
        </div>
      </div>
    </div>
  );
}

export default function TableDate({
  uuid,
  dist,
}: {
  uuid: string;
  dist: string;
}) {
  const showModal = useSignal(false);
  const modalRef = useSignal<HTMLDivElement | null>(null);

  useClickOutside(modalRef, () => (showModal.value = false));

  const dayNum = uuid.match(/\d+/g)?.[0] ?? "";
  const parts = uuid.split("-");
  const day = parseInt(parts[0]);
  const month = parts[1];
  const year = parseInt(parts[2]);
  const dayEvents = eventsForDate(year, month, day).value;

  return (
    <div id={`${dist}-${uuid}`} className="relative">
      <a
        href={`/calendar/${year}/${month}/${day}`}
        className="px-2 border-black border rounded-full m-2 w-min inline-block"
      >
        {dayNum}
      </a>
      <button
        onClick={() => (showModal.value = true)}
        className="px-1 text-sm hover:bg-slate-200 rounded"
      >
        +
      </button>
      {showModal.value && (
        <div
          ref={(el) => {
            modalRef.value = el;
          }}
        >
          <Modal
            uuid={uuid}
            onClose={() => (showModal.value = false)}
            dist={dist}
          />
        </div>
      )}
      {dayEvents.map((event: EventData) => (
        <Event key={event.id} event={event} />
      ))}
    </div>
  );
}
