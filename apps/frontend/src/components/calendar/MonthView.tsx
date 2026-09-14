import { months } from "./Grid";
import Month from "./MonthGrid";

export default function MonthView({
  year,
  month,
}: {
  year: number;
  month: string;
}) {
  if (!months.includes(month)) {
    return <h1 className="text-center mt-20 text-xl">Month not found</h1>;
  }

  return (
    <div className="bg-gray-800 min-h-screen pt-16 text-white">
      <div className="max-w-4xl mx-auto">
        <Month month={month} year={year} single />
      </div>
    </div>
  );
}
