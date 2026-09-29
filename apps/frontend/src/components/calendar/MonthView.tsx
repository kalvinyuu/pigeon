import { months } from "./Grid";
import Month from "./MonthGrid";
import { AppLink } from "@/components/ui";

export default function MonthView({
  year,
  month,
}: {
  year: number;
  month: string;
}) {
  if (!months.includes(month)) {
    return (
      <div className="py-20 text-center">
        <h1 className="text-xl text-white/70">Month not found</h1>
      </div>
    );
  }

  return (
    <div className="py-10 text-white">
      <div className="mx-auto max-w-4xl px-4">
        <AppLink
          href={`/calendar/${year}`}
          class="text-sm text-sky-300 transition-colors hover:text-sky-200"
        >
          ← {year}
        </AppLink>
        <h1 className="font-display mb-5 mt-2 text-3xl font-semibold tracking-tight">
          {month} {year}
        </h1>
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-slate-900/55 shadow-2xl backdrop-blur-xl">
          <Month month={month} year={year} single />
        </div>
      </div>
    </div>
  );
}
