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

interface MonthProps {
  i: number;
  month: string;
  year: number;
  monCal: number[][][];
}

function Month({ i, month, year, monCal }: MonthProps) {
  return (
    <table className="table-fixed w-full wrapper">
      <thead>
        <tr>
          {weekDays.map((day) => (
            <th
              key={day}
              className={`border-y-2 border-black px-2 py-1.5 font-mono font-medium mx-2 ${
                day === "Sunday" || day === "Saturday"
                  ? "text-indigo-900"
                  : "text-slate-900"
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
              if (theDay > 13 && theDay > p && i === 0) {
                return (
                  <td key={k} className="border-t border-black whitespace-nowrap">
                    <TableDate
                      dist="cc"
                      uuid={`${theDay}-${months[11]}-${year - 1}`}
                    />
                  </td>
                );
              } else if (theDay > 13 && theDay > p) {
                return (
                  <td key={k} className="border-t border-black whitespace-nowrap">
                    <TableDate
                      dist="cc"
                      uuid={`${theDay}-${months[i - 1]}-${year}`}
                    />
                  </td>
                );
              } else if (theDay < 14 && p > monCal[i].length && i === 11) {
                return (
                  <td key={k} className="border-t border-black whitespace-nowrap">
                    <TableDate
                      dist="cc"
                      uuid={`${theDay}-${months[0]}-${year + 1}`}
                    />
                  </td>
                );
              } else if (theDay < 14 && p > monCal[i].length) {
                return (
                  <td key={k} className="border-t border-black whitespace-nowrap">
                    <TableDate
                      dist="cc"
                      uuid={`${theDay}-${months[i + 1]}-${year}`}
                    />
                  </td>
                );
              } else {
                return (
                  <td key={k} className="border-t border-black whitespace-nowrap">
                    <TableDate
                      dist="gen"
                      uuid={`${theDay}-${month}-${year}`}
                    />
                  </td>
                );
              }
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function GridSection({
  start,
  end,
  pic,
  col,
  year,
  monCal,
}: {
  year: number;
  pic: string;
  col: string;
  start: number;
  end: number;
  monCal: number[][][];
}) {
  return (
    <div
      className={`block relative max-md:flex max-md:flex-col md:grid md:grid-cols-2 place-content-evenly bg-fixed gap-y-16 bg-center bg-no-repeat w-full place-items-center p-8 gap-x-4 ${pic} bg-cover`}
    >
      {months.slice(start, end + 1).map((month, i) => (
        <div
          key={i}
          className={`relative block w-full mx-8 border border-black ${col}`}
        >
          <a className="block text-center py-1.5" href={`/calendar/${year}/${month}`}>
            {month}
          </a>
          <Month i={i + start} month={month} year={year} monCal={monCal} />
        </div>
      ))}
    </div>
  );
}

export const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const days = [28, 30, 31];
const doomsDay = [3, 28, 14, 4, 9, 6, 11, 8, 5, 10, 7, 12];

function buildMonth(
  i: number,
  firstDay: number[],
  monLen: number[]
): number[][] {
  const flat: number[] = [];
  let k: number = monLen[(i + 11) % 12];
  for (let j = firstDay[i]; j > 0; j--) {
    flat.push(k);
    k--;
  }
  for (let j = 1; j <= monLen[i]; j++) {
    flat.push(j);
  }
  k = 1;
  for (let j = flat.length; j < 42; j++) {
    flat.push(k);
    k++;
  }

  const weeks: number[][] = [];
  for (let j = 0; j < 42; j += 7) {
    weeks.push(flat.slice(j, j + 7));
  }
  return weeks;
}

export function computeCalendar(year: number) {
  const monLen: number[] = [];
  const firstDay: number[] = [];

  const ld = doomsDay.slice();
  const dy = days.slice();

  if (year % 4 === 0) {
    dy[0] = 29;
    ld[0] += 1;
    ld[1] += 1;
  }

  for (let i = 0; i <= 11; i++) {
    if (i === 1) monLen.push(dy[0]);
    else if (i === 3 || i === 5 || i === 8 || i === 10) monLen.push(dy[1]);
    else monLen.push(dy[2]);
  }

  const dayOfDoom = new Date(year, 2, 14).getDay();

  for (let i = 0; i < 12; i++) {
    const ans = (ld[i] % 7) - (dayOfDoom + 1);
    firstDay.push(ans > 0 ? 7 - ans : -ans);
  }

  const monCal: number[][][] = [];
  for (let i = 0; i < 12; i++) {
    monCal.push(buildMonth(i, firstDay, monLen));
  }

  return { monCal };
}

export default function TriGrid({ year }: { year: number }) {
  const { monCal } = computeCalendar(year);

  return (
    <div id="home" className="bg-slate-400 overflow-visible pt-12">
      <GridSection
        start={0}
        end={3}
        pic="bg-snow"
        col="bg-[#666666]/60"
        year={year}
        monCal={monCal}
      />
      <GridSection
        start={4}
        end={7}
        pic="bg-summer"
        col="bg-[#666666]/60"
        year={year}
        monCal={monCal}
      />
      <GridSection
        start={8}
        end={11}
        pic="bg-autumn"
        col="bg-[#666666]/60"
        year={year}
        monCal={monCal}
      />
    </div>
  );
}
