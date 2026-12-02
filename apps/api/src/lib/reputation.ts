export interface SendStats {
  sent: number
  bounced: number
  complained?: number
}

// SES pauses an account at 5% bounces and 0.1% complaints, across everything the
// account sends. Stop a campaign well before that, on a real sample only.
export const BOUNCE_PAUSE_RATE = 0.02
export const COMPLAINT_PAUSE_RATE = 0.001
export const PAUSE_MIN_SENDS = 100

const rate = (part: number, whole: number) => (whole > 0 ? part / whole : 0)

export function bounceRate({ sent, bounced }: SendStats): number {
  return rate(bounced, sent)
}

export function complaintRate({ sent, complained = 0 }: SendStats): number {
  return rate(complained, sent)
}

export function shouldPauseSending(stats: SendStats): boolean {
  if (stats.sent < PAUSE_MIN_SENDS) return false
  return bounceRate(stats) > BOUNCE_PAUSE_RATE || complaintRate(stats) > COMPLAINT_PAUSE_RATE
}
