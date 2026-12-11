import { AppLink } from "@/components/ui"
import TableDate from "./DateCell"
import { monthCells, monthUuid, months } from "./calendar-utils"

export { months }

const weekDays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

interface MonthProps {
  i: number
  month: string
  year: number
}

export function WeekHead() {
  return (
    <tr>
      {weekDays.map((day) => (
        <th
          key={day}
          className={`px-1 pb-1.5 pt-3 text-[11px] font-medium ${
            day === "Sunday" || day === "Saturday" ? "text-sky-300/60" : "text-white/35"
          }`}
        >
          <span>{day[0]}</span>
          <span className="collapse md:visible">{day.slice(1, 3)}</span>
        </th>
      ))}
    </tr>
  )
}

function Month({ i, month, year }: MonthProps) {
  const weeks = monthCells(year, i)
  return (
    <table className="table-fixed w-full wrapper">
      <caption className="sr-only">
        {month} {year}
      </caption>
      <thead>
        <WeekHead />
      </thead>
      <tbody>
        {weeks.map((week, j) => (
          <tr key={j} className="overflow-visible leading-6 whitespace-nowrap">
            {week.map((cell) => (
              <td key={cell.key} className="p-0.5 align-top whitespace-nowrap">
                <TableDate dist={cell.inMonth ? "gen" : "cc"} uuid={monthUuid(cell)} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function GridSection({
  start,
  end,
  pic,
  year,
}: {
  year: number
  pic: string
  start: number
  end: number
}) {
  return (
    <section className={`relative bg-scroll bg-center bg-cover md:bg-fixed ${pic}`}>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/75 via-slate-950/30 to-slate-950/75" />
      <div className="relative grid grid-cols-1 gap-6 p-6 md:grid-cols-2 md:gap-8 md:p-10">
        {months.slice(start, end + 1).map((month, i) => (
          <div
            key={month}
            className="overflow-visible rounded-2xl border border-white/10 bg-slate-900/55 shadow-2xl backdrop-blur-xl"
          >
            <AppLink
              class="font-display block border-b border-white/10 py-2.5 text-center text-lg text-white/90 no-underline transition-colors hover:bg-white/5 hover:text-white"
              href={`/calendar/${year}/${month}`}
            >
              {month}
            </AppLink>
            <Month i={i + start} month={month} year={year} />
          </div>
        ))}
      </div>
    </section>
  )
}

export default function TriGrid({ year }: { year: number }) {
  return (
    <div id="home" className="bg-slate-950 overflow-visible">
      <GridSection start={0} end={3} pic="bg-snow" year={year} />
      <GridSection start={4} end={7} pic="bg-summer" year={year} />
      <GridSection start={8} end={11} pic="bg-autumn" year={year} />
    </div>
  )
}
