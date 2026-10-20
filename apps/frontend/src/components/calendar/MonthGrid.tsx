import { months, monthCells, monthUuid } from "./calendar-utils"
import { WeekHead } from "./Grid"
import TableDate from "./DateCell"

export default function MonthGrid({ month, year }: { month: string; year: number }) {
  const i = months.indexOf(month)
  if (i === -1) return null

  const weeks = monthCells(year, i)

  return (
    <table className="table-fixed w-full">
      <thead>
        <WeekHead />
      </thead>
      <tbody>
        {weeks.map((week, j) => (
          <tr key={j} className="overflow-visible leading-6 whitespace-nowrap">
            {week.map((cell) => (
              <td key={cell.key} className="p-0.5 align-top">
                <TableDate dist={cell.inMonth ? "gen" : "cc"} uuid={monthUuid(cell)} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
