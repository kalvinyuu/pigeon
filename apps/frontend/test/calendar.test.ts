import { describe, expect, test } from "bun:test"
import { daysInMonth, monthCells, monthUuid } from "../src/components/calendar/calendar-utils"

describe("monthCells", () => {
  test("keeps every October 2026 day in October", () => {
    const weeks = monthCells(2026, 9)
    const october = weeks
      .flat()
      .filter((cell) => cell.inMonth)
      .map((cell) => cell.day)
    expect(october).toEqual(Array.from({ length: 31 }, (_, i) => i + 1))
  })

  test("maps the first cell of October 2026 to September", () => {
    const first = monthCells(2026, 9)[0][0]
    expect(first.monthIndex).toBe(8)
    expect(first.day).toBe(27)
    expect(monthUuid(first)).toBe("27-September-2026")
  })

  test("never labels an in-month date as a different month", () => {
    for (let month = 0; month < 12; month++) {
      for (const cell of monthCells(2026, month).flat()) {
        if (cell.inMonth) {
          expect(
            monthUuid(cell).endsWith(
              `-${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][month]}-2026`,
            ),
          ).toBe(true)
        }
      }
    }
  })
})

describe("daysInMonth", () => {
  test("handles leap years", () => {
    expect(daysInMonth(2028, 1)).toBe(29)
    expect(daysInMonth(2026, 1)).toBe(28)
    expect(daysInMonth(2000, 1)).toBe(29)
    expect(daysInMonth(2100, 1)).toBe(28)
  })
})
