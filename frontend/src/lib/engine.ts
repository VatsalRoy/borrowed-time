// Illustrative life of one engine, shaped like the model's behaviour on NASA test engines.
// Alert fires at flight 215, the crew arrives at 230, the engine would have failed at 252.
export const FIRST = 100
export const FAIL = 252
export const ALERT_AT = 215
export const CREW_AT = 230
export const TRIGGER = 25
export const LEAD = 15

export const median = (c: number) => Math.max(0, c < 140 ? 120 : 120 - (c - 140))
export const lower = (c: number) => Math.max(0, median(c) - 22)
export const upper = (c: number) => Math.min(125, median(c) + 20)

export type Stage = 'healthy' | 'wearing' | 'watch' | 'alert' | 'repaired' | 'broken'

export function stageAt(c: number): Stage {
  if (c >= FAIL) return 'broken'
  if (c >= CREW_AT) return 'repaired'
  if (c >= ALERT_AT) return 'alert'
  if (lower(c) <= TRIGGER) return 'watch'
  if (lower(c) <= 45) return 'wearing'
  return 'healthy'
}

export const STAGE_LABEL: Record<Stage, string> = {
  healthy: 'Healthy',
  wearing: 'Wearing',
  watch: 'Watch closely',
  alert: 'Send a crew',
  repaired: 'Repaired in time',
  broken: 'Would have broken',
}

export function storyAt(c: number): string {
  const s = stageAt(c)
  const L = lower(c)
  const M = Math.round(median(c))
  switch (s) {
    case 'broken':
      return 'This is where the engine would have failed: a $250k breakdown and a stopped line. In this story it never got here, because the part was swapped at flight 230.'
    case 'repaired':
      return 'Done. The crew swapped the worn part at flight 230, 22 flights before it would have failed. Cost: a $20k planned repair instead of a $250k breakdown. Keep dragging to see what was avoided.'
    case 'alert':
      return `Time to act. Even the low end of the range is ${L} flights, and a crew needs ${LEAD} flights to arrive. Booking now gets them here at flight ${CREW_AT}, with time to spare.`
    case 'watch':
      return `The low end of the range just reached ${L} flights. The app waits for 3 readings in a row before calling anyone, so one noisy reading never sends a crew out for nothing.`
    case 'wearing':
      return `Wear is starting to show: about ${M} flights left. No action needed yet, but the planner can already see it coming weeks ahead.`
    default:
      return `All good. About ${M} flights left. The range is wide this early, and the app says so instead of pretending to be precise.`
  }
}

// heat tint for the blades: bare titanium -> straw -> bronze as wear grows (0..1)
const STOPS: [number, [number, number, number]][] = [
  [0, [150, 158, 168]],
  [0.45, [150, 158, 168]],
  [0.7, [224, 165, 38]],
  [0.88, [221, 90, 36]],
  [1, [150, 40, 20]],
]
export function bladeTint(wear: number): string {
  const w = Math.min(1, Math.max(0, wear))
  for (let i = 1; i < STOPS.length; i++) {
    const [t1, c1] = STOPS[i]
    const [t0, c0] = STOPS[i - 1]
    if (w <= t1) {
      const k = (w - t0) / (t1 - t0)
      const c = c0.map((v, j) => Math.round(v + (c1[j] - v) * k))
      return `rgb(${c[0]} ${c[1]} ${c[2]})`
    }
  }
  return 'rgb(150 40 20)'
}