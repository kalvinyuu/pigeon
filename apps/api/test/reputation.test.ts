import { describe, expect, test } from "bun:test"
import { bounceRate, complaintRate, shouldPauseSending } from "../src/lib/reputation"

describe("bounceRate", () => {
  test("no sends is 0, not a division error", () => {
    expect(bounceRate({ sent: 0, bounced: 0 })).toBe(0)
  })
  test("is bounced / sent", () => {
    expect(bounceRate({ sent: 200, bounced: 4 })).toBe(0.02)
  })
})

describe("complaintRate", () => {
  test("missing complaints are 0", () => {
    expect(complaintRate({ sent: 1000, bounced: 0 })).toBe(0)
  })
  test("is complained / sent", () => {
    expect(complaintRate({ sent: 1000, bounced: 0, complained: 2 })).toBe(0.002)
  })
})

describe("shouldPauseSending", () => {
  test("ignores a sample smaller than the floor", () => {
    expect(shouldPauseSending({ sent: 99, bounced: 50 })).toBe(false)
  })
  test("stops above the bounce rate on a real sample", () => {
    expect(shouldPauseSending({ sent: 100, bounced: 3 })).toBe(true)
  })
  test("keeps sending at exactly the bounce rate", () => {
    expect(shouldPauseSending({ sent: 100, bounced: 2 })).toBe(false)
  })
  test("stops on complaints even when bounces are fine", () => {
    expect(shouldPauseSending({ sent: 2000, bounced: 4, complained: 3 })).toBe(true)
  })
  test("tolerates complaints at the threshold", () => {
    expect(shouldPauseSending({ sent: 2000, bounced: 4, complained: 2 })).toBe(false)
  })
})
