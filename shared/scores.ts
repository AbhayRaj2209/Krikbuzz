export type Side = { name: string; score: string; batting?: boolean }
export type Fixture = {
  id: string
  teams: Side[]
  status: string
  stage: 'Live' | 'Fixture' | 'Result' | 'Scores'
  link?: string
  venue?: string
  format?: string
}
export type ScoreFeed = {
  source: 'ESPNcricinfo' | 'CricketData'
  updated: number
  stale: boolean
  matches: Fixture[]
  nextCheck: number
  /** Milliseconds until the next check, so clients don't depend on their own clock. */
  refreshIn?: number
}
