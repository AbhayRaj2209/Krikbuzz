import type { Outcome } from '../../shared/cricket'

export type Score = {
  batting: string
  bowling: string
  runs: number
  wickets: number
  balls: number | null
  target: number | null
}
export const initial: Score = { batting: 'Home', bowling: 'Visitors', runs: 0, wickets: 0, balls: 0, target: null }
export const actions: Outcome[] = [0, 1, 2, 3, 4, 6, 'W', 'Wd', 'Nb']
export function advance(s: Score, action: Outcome): Score {
  const extra = action === 'Nb' || action === 'Wd'
  return {
    ...s,
    runs: s.runs + (typeof action === 'number' ? action : Number(extra)),
    wickets: s.wickets + Number(action === 'W'),
    balls: s.balls === null ? null : s.balls + Number(!extra),
  }
}
export function parseBoard(text: string) {
  const match = text.trim().match(/^(\d{1,4})\s*[/\-]\s*(10|\d)(?:\s+\(?(\d{1,3})\.([0-5])\)?)?$/)
  if (!match) return null
  return { runs: +match[1], wickets: +match[2], balls: match[3] ? 6 * Number(match[3]) + Number(match[4]) : null }
}
export function plausible(a: Score, b: Score) {
  const dr = b.runs - a.runs,
    dw = b.wickets - a.wickets
  if (dr < 0 || dr > 6 || dw < 0 || dw > 1 || (dw && dr)) return false
  if (a.balls !== null && b.balls !== null) {
    const db = b.balls - a.balls
    if (db < 0 || db > 1 || (db === 0 && (dw > 0 || dr > 1))) return false
  }
  return true
}
type Point = { x: number; y: number; visibility?: number }
export type Signal = 'six' | 'wide' | 'rest' | 'unclear'
// Require both shoulders, elbows and wrists within the operator-selected area.
export function signal(points: Point[]): Signal {
  const limbs = [11, 12, 13, 14, 15, 16].map((i) => points[i])
  if (limbs.some((p) => !p || (p.visibility ?? 0) < 0.7 || p.x < 0 || p.y < 0 || p.x > 1 || p.y > 1))
    return 'unclear'
  const [left, right, le, re, lw, rw] = limbs
  const size = Math.abs(left.x - right.x)
  if (size < 0.09) return 'unclear'
  if (lw.y < left.y - size && rw.y < right.y - size && le.y < left.y && re.y < right.y) return 'six'
  if (
    Math.abs(lw.x - rw.x) > size * 3 &&
    Math.abs(le.x - re.x) > size * 1.9 &&
    Math.abs(lw.y - left.y) < size * 0.35 &&
    Math.abs(rw.y - right.y) < size * 0.35
  )
    return 'wide'
  return lw.y > left.y + size * 0.5 && rw.y > right.y + size * 0.5 ? 'rest' : 'unclear'
}
export function signalGate() {
  let armed = false,
    last: Signal = 'unclear',
    count = 0
  return (s: Signal) => {
    count = s === last ? count + 1 : 1
    last = s
    if (s === 'rest' && count >= 3) armed = true
    if (armed && (s === 'six' || s === 'wide') && count >= 4) {
      armed = false
      return s
    }
  }
}
