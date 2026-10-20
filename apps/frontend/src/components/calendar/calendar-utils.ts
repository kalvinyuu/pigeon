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
]

export interface CalendarCell {
  day: number
  monthIndex: number
  year: number
  inMonth: boolean
  key: string
}

export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate()
}

/**
 * Six weeks of cells for a month, including the leading and trailing days that
 * belong to the neighbouring months. Built from `Date` rather than arithmetic
 * so leap years and century rules are the platform's problem, not ours.
 */
export function monthCells(year: number, monthIndex: number): CalendarCell[][] {
  const lead = new Date(year, monthIndex, 1).getDay()

  return Array.from({ length: 6 }, (_, week) =>
    Array.from({ length: 7 }, (_, dayOfWeek) => {
      const offset = week * 7 + dayOfWeek - lead + 1
      const date = new Date(year, monthIndex, offset)
      const cellMonth = date.getMonth()
      const cellYear = date.getFullYear()
      return {
        day: date.getDate(),
        monthIndex: cellMonth,
        year: cellYear,
        inMonth: cellMonth === monthIndex && cellYear === year,
        key: `${cellYear}-${cellMonth}-${date.getDate()}`,
      }
    }),
  )
}

export function monthUuid(cell: CalendarCell): string {
  return `${cell.day}-${months[cell.monthIndex]}-${cell.year}`
}
