import { teams, type Ball, type Outcome } from '../shared/cricket.ts'

const pool: Outcome[] = [...Array(8).fill(0), ...Array(10).fill(1), 2, 2, 2, 3, 4, 4, 4, 4, 6, 6, 'W', 'Wd', 'Nb']

function caption(outcome: Outcome, batter: string, bowler: string) {
  switch (outcome) {
    case 'W':
      return `OUT! ${bowler} gets the wicket of ${batter}.`
    case 'Wd':
      return `Wide from ${bowler}. One extra.`
    case 'Nb':
      return `No-ball from ${bowler}. One extra.`
    case 0:
      return `${bowler} keeps ${batter} quiet. No run.`
    case 4:
      return `FOUR! ${batter} finds the boundary.`
    case 6:
      return `SIX! ${batter} clears the ropes against ${bowler}.`
    default:
      return `${batter} picks up ${outcome === 1 ? 'a single' : outcome + ' runs'} off ${bowler}.`
  }
}
export function deliver(history: Ball[], outcome = pool[Math.floor(Math.random() * pool.length)]): Ball {
  const last = history.at(-1)
  const round = (last?.round ?? 1) + Number(!!last?.finished && last.innings === 2)
  const innings = !last || round !== last.round ? 1 : last.finished ? 2 : last.innings
  const prior = last && !last.finished ? last : undefined
  const target = innings === 2 ? (prior?.target ?? last!.total + 1) : null
  const n = prior?.legalBalls ?? 0
  const over = Math.floor(n / 6) + 1
  const legal = outcome !== 'Wd' && outcome !== 'Nb'
  const wicket = outcome === 'W'
  const runs = typeof outcome === 'number' ? outcome : wicket ? 0 : 1
  const total = (prior?.total ?? 0) + runs
  const wickets = (prior?.wickets ?? 0) + Number(wicket)
  const legalBalls = n + Number(legal)
  const overRuns = (prior?.over === over ? prior.overRuns : 0) + runs
  const players = teams[innings - 1].players
  let striker = 0,
    partner = 1
  for (const b of history) {
    if (b.round !== round || b.innings !== innings) continue
    if (b.wicket) striker = b.wickets + 1
    if (b.legal && (b.runs % 2 === 1) !== (b.ball === 6)) [striker, partner] = [partner, striker]
  }
  const batter = players[striker]
  const bowler = teams[2 - innings].players[10 - ((over - 1) % 5)]
  const finished = wickets === 10 || legalBalls === 120 || (target !== null && total >= target)
  return {
    type: 'ball',
    matchId: 'demo',
    seq: (last?.seq ?? 0) + 1,
    round,
    innings,
    over,
    ball: (n % 6) + 1,
    batter,
    bowler,
    outcome,
    runs,
    legal,
    wicket,
    total,
    wickets,
    legalBalls,
    overRuns,
    target,
    finished,
    commentary: caption(outcome, batter, bowler),
    time: Date.now(),
  }
}
