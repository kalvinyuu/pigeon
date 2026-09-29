import { useSignalEffect } from "@preact/signals";
import TriGrid from "@/components/calendar/Grid";
import MonthView from "@/components/calendar/MonthView";
import DayView from "@/components/calendar/DayView";
import { AppLink } from "@/components/ui";
import { yearSignal, fetchEvents } from "@/signals/events";

const YEAR_BTN =
  "grid h-9 w-9 place-items-center rounded-full border border-white/15 text-lg text-white/70 transition-colors hover:bg-white/10 hover:text-white";

function YearBar({ year }: { year: number }) {
  return (
    <nav className="sticky top-0 z-30 flex items-center justify-center gap-5 border-b border-white/10 bg-slate-950/70 px-4 py-3 backdrop-blur-xl">
      <AppLink
        href={`/calendar/${year - 1}`}
        aria-label="Previous year"
        class={YEAR_BTN}
      >
        ‹
      </AppLink>
      <h1 className="font-display min-w-24 text-center text-3xl font-semibold tracking-tight text-white">
        {year}
      </h1>
      <AppLink
        href={`/calendar/${year + 1}`}
        aria-label="Next year"
        class={YEAR_BTN}
      >
        ›
      </AppLink>
    </nav>
  );
}

export function CalendarYearPage({ year }: { year?: string }) {
  const y = year && !isNaN(parseInt(year)) ? parseInt(year) : yearSignal.value;

  useSignalEffect(() => {
    yearSignal.value = y;
    fetchEvents();
  });

  return (
    <div className="calendar-root min-h-full bg-slate-950">
      <YearBar year={y} />
      <TriGrid year={y} />
    </div>
  );
}

export function CalendarMonthPage({
  year,
  month,
}: {
  year?: string;
  month?: string;
}) {
  const y = parseInt(year ?? "0");

  useSignalEffect(() => {
    fetchEvents();
  });

  return (
    <div className="calendar-root min-h-full bg-slate-950">
      <MonthView year={y} month={month ?? ""} />
    </div>
  );
}

export function CalendarDayPage({
  year,
  month,
  day,
}: {
  year?: string;
  month?: string;
  day?: string;
}) {
  const y = parseInt(year ?? "0");
  const d = parseInt(day ?? "0");

  useSignalEffect(() => {
    fetchEvents();
  });

  return (
    <div className="calendar-root min-h-full bg-slate-950">
      <DayView year={y} month={month ?? ""} day={d} />
    </div>
  );
}
