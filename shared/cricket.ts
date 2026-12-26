export const teams = [
  {
    name: 'India',
    code: 'IND',
    players: [
      'Rohit Sharma',
      'Shubman Gill',
      'Virat Kohli',
      'Suryakumar Yadav',
      'Rishabh Pant',
      'Hardik Pandya',
      'Ravindra Jadeja',
      'Axar Patel',
      'Jasprit Bumrah',
      'Arshdeep Singh',
      'Kuldeep Yadav',
    ],
  },
  {
    name: 'Australia',
    code: 'AUS',
    players: [
      'Travis Head',
      'Mitchell Marsh',
      'Josh Inglis',
      'Glenn Maxwell',
      'Tim David',
      'Marcus Stoinis',
      'Matthew Wade',
      'Pat Cummins',
      'Mitchell Starc',
      'Adam Zampa',
      'Josh Hazlewood',
    ],
  },
]
export const buckets = ['0-5', '6-10', '11+'] as const
export type Bucket = (typeof buckets)[number]
export const overs = (n: number) => Math.floor(n / 6) + '.' + (n % 6)
export const rate = (runs: number, balls: number) => (balls ? (6 * runs) / balls : 0).toFixed(2)
export const bucketOf = (runs: number): Bucket => (runs < 6 ? '0-5' : runs < 11 ? '6-10' : '11+')
export function points(pick: Bucket, runs: number) {
  return [10, 3, 0][Math.abs(buckets.indexOf(pick) - buckets.indexOf(bucketOf(runs)))]
}

export type Outcome = 0 | 1 | 2 | 3 | 4 | 6 | 'W' | 'Wd' | 'Nb'
export interface Ball {
  type: 'ball'
  matchId: 'demo'
  seq: number
  round: number
  innings: number
  over: number
  ball: number
  batter: string
  bowler: string
  outcome: Outcome
  runs: number
  legal: boolean
  wicket: boolean
  total: number
  wickets: number
  legalBalls: number
  overRuns: number
  target: number | null
  finished: boolean
  commentary: string
  time: number
}
export interface User {
  id: number
  name: string
  email: string
  role: 'fan' | 'admin'
}
export interface Chat {
  id: number
  name: string
  text: string
  time: number
}
export interface Entry {
  id: number
  name: string
  points: number
  correct: number
  played: number
}
export interface Pick {
  round: number
  innings: number
  over: number
  bucket: Bucket
  points: number | null
}
export interface Summary {
  round: number
  innings: number
  highlights: string[]
}

export function nextPick(last?: Ball) {
  if (!last || (last.finished && last.innings === 2)) return { round: (last?.round ?? 0) + 1, innings: 1, over: 1 }
  if (last.finished || (last.over === 20 && !last.target)) return { round: last.round, innings: 2, over: 1 }
  if (last.over === 20) return { round: last.round + 1, innings: 1, over: 1 }
  return { round: last.round, innings: last.innings, over: last.over + 1 }
}

export function scorecard(balls: Ball[]) {
  const bat = new Map<
    string,
    { name: string; runs: number; balls: number; fours: number; sixes: number; out: boolean }
  >()
  const bowl = new Map<string, { name: string; runs: number; balls: number; wickets: number }>()
  let extras = 0
  for (const b of balls) {
    const player = bat.get(b.batter) ?? { name: b.batter, runs: 0, balls: 0, fours: 0, sixes: 0, out: false }
    const bowler = bowl.get(b.bowler) ?? { name: b.bowler, runs: 0, balls: 0, wickets: 0 }
    if (b.legal) {
      player.runs += b.runs
      player.balls++
      player.fours += Number(b.runs === 4)
      player.sixes += Number(b.runs === 6)
      player.out = b.wicket
      bowler.balls++
    } else extras += b.runs
    bowler.runs += b.runs
    bowler.wickets += Number(b.wicket)
    bat.set(b.batter, player)
    bowl.set(b.bowler, bowler)
  }
  return { batters: [...bat.values()], bowlers: [...bowl.values()], extras }
}
