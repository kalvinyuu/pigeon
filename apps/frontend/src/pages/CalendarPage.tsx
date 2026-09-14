import { useSignalEffect } from "@preact/signals";
import TriGrid from "@/components/calendar/Grid";
import MonthView from "@/components/calendar/MonthView";
import DayView from "@/components/calendar/DayView";
import { yearSignal, fetchEvents } from "@/signals/events";

function YearBar({ year }: { year: number }) {
  return (
    <div className="flex items-center justify-center gap-6 bg-gray-900 text-white py-3">
      <a href={`/calendar/${year - 1}`} className="text-2xl hover:text-blue-400">
        {"<"}
      </a>
      <span className="text-lg font-semibold">{year}</span>
      <a href={`/calendar/${year + 1}`} className="text-2xl hover:text-blue-400">
        {">"}
      </a>
    </div>
  );
}

export function CalendarYearPage({ year }: { year?: string }) {
  const y = year && !isNaN(parseInt(year)) ? parseInt(year) : yearSignal.value;

  useSignalEffect(() => {
    yearSignal.value = y;
    fetchEvents();
  });

  return (
    <div className="calendar-root">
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
    <div className="calendar-root">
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
    <div className="calendar-root">
      <DayView year={y} month={month ?? ""} day={d} />
    </div>
  );
}
