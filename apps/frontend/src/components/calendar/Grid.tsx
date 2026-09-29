import { AppLink } from "@/components/ui";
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

export function WeekHead() {
  return (
    <tr>
      {weekDays.map((day) => (
        <th
          key={day}
          className={`px-1 pb-1.5 pt-3 text-[11px] font-medium ${
            day === "Sunday" || day === "Saturday"
              ? "text-sky-300/60"
              : "text-white/35"
          }`}
        >
          <span>{day[0]}</span>
          <span className="collapse md:visible">{day.slice(1, 3)}</span>
        </th>
      ))}
    </tr>
  );
}

function Month({ i, month, year, monCal }: MonthProps) {
  return (
    <table className="table-fixed w-full wrapper">
      <caption className="sr-only">
        {month} {year}
      </caption>
      <thead>
        <WeekHead />
      </thead>
      <tbody>
        {monCal[i].map((week, j) => (
          <tr key={j} className="overflow-hidden leading-6 whitespace-nowrap">
            {week.map((theDay, k) => {
              const p = j * 7 + (k + 1);
              if (theDay > 13 && theDay > p && i === 0) {
                return (
                  <td key={k} className="p-0.5 align-top whitespace-nowrap">
                    <TableDate
                      dist="cc"
                      uuid={`${theDay}-${months[11]}-${year - 1}`}
                    />
                  </td>
                );
              } else if (theDay > 13 && theDay > p) {
                return (
                  <td key={k} className="p-0.5 align-top whitespace-nowrap">
                    <TableDate
                      dist="cc"
                      uuid={`${theDay}-${months[i - 1]}-${year}`}
                    />
                  </td>
                );
              } else if (theDay < 14 && p > monCal[i].length && i === 11) {
                return (
                  <td key={k} className="p-0.5 align-top whitespace-nowrap">
                    <TableDate
                      dist="cc"
                      uuid={`${theDay}-${months[0]}-${year + 1}`}
                    />
                  </td>
                );
              } else if (theDay < 14 && p > monCal[i].length) {
                return (
                  <td key={k} className="p-0.5 align-top whitespace-nowrap">
                    <TableDate
                      dist="cc"
                      uuid={`${theDay}-${months[i + 1]}-${year}`}
                    />
                  </td>
                );
              } else {
                return (
                  <td key={k} className="p-0.5 align-top whitespace-nowrap">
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
  year,
  monCal,
}: {
  year: number;
  pic: string;
  start: number;
  end: number;
  monCal: number[][][];
}) {
  return (
    <section className={`relative bg-scroll bg-center bg-cover md:bg-fixed ${pic}`}>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/75 via-slate-950/30 to-slate-950/75" />
      <div className="relative grid grid-cols-1 gap-6 p-6 md:grid-cols-2 md:gap-8 md:p-10">
        {months.slice(start, end + 1).map((month, i) => (
          <div
            key={i}
            className="overflow-hidden rounded-2xl border border-white/10 bg-slate-900/55 shadow-2xl backdrop-blur-xl"
          >
            <AppLink
              class="font-display block border-b border-white/10 py-2.5 text-center text-lg text-white/90 transition-colors hover:bg-white/5 hover:text-white"
              href={`/calendar/${year}/${month}`}
            >
              {month}
            </AppLink>
            <Month i={i + start} month={month} year={year} monCal={monCal} />
          </div>
        ))}
      </div>
    </section>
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
    <div id="home" className="bg-slate-950 overflow-visible">
      <GridSection
        start={0}
        end={3}
        pic="bg-snow"
        year={year}
        monCal={monCal}
      />
      <GridSection
        start={4}
        end={7}
        pic="bg-summer"
        year={year}
        monCal={monCal}
      />
      <GridSection
        start={8}
        end={11}
        pic="bg-autumn"
        year={year}
        monCal={monCal}
      />
    </div>
  );
}
