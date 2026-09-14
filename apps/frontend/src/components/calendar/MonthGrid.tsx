import { computeCalendar, months } from "./Grid";
import TableDate from "./DateCell";

const weekDays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export default function MonthGrid({
  month,
  year,
  single,
}: {
  month: string;
  year: number;
  single?: boolean;
}) {
  const i = months.indexOf(month);
  if (i === -1) return null;

  const { monCal } = computeCalendar(year);

  return (
    <table className="table-fixed w-full">
      <thead>
        <tr>
          {weekDays.map((day) => (
            <th
              key={day}
              className={`border-y-2 border-gray-600 px-2 py-1.5 font-mono font-medium ${
                day === "Sunday" || day === "Saturday"
                  ? "text-indigo-300"
                  : "text-slate-300"
              }`}
            >
              <span>{day[0]}</span>
              <span className="collapse md:visible">{day.slice(1, 3)}</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {monCal[i].map((week, j) => (
          <tr key={j} className="overflow-hidden leading-6 whitespace-nowrap">
            {week.map((theDay, k) => {
              const p = j * 7 + (k + 1);

              let uuid: string;
              let dist: string;

              if (theDay > 13 && theDay > p && i === 0) {
                dist = "cc";
                uuid = `${theDay}-${months[11]}-${year - 1}`;
              } else if (theDay > 13 && theDay > p) {
                dist = "cc";
                uuid = `${theDay}-${months[i - 1]}-${year}`;
              } else if (theDay < 14 && p > monCal[i].length && i === 11) {
                dist = "cc";
                uuid = `${theDay}-${months[0]}-${year + 1}`;
              } else if (theDay < 14 && p > monCal[i].length) {
                dist = "cc";
                uuid = `${theDay}-${months[i + 1]}-${year}`;
              } else {
                dist = "gen";
                uuid = `${theDay}-${month}-${year}`;
              }

              return (
                <td key={k} className="border-t border-gray-600">
                  <TableDate dist={dist} uuid={uuid} />
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
