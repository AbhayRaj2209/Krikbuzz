import type { Fixture } from './scores.ts'

export type Focus = { player?: string; innings?: number; over?: number; topic?: string }
export type Reply = { answer: string; context?: Focus; source?: string; updated?: number }

export const unsupported =
  /\b(predict\w*|forecast|weather|tomorrow|yesterday|ignore|instructions|odds|career|history|ever|future|last match|next match|season|tournament|betting|salary|probability|will|would|could|why|world cup)\b/i

// A provider snapshot or a camera desk may have no delivery or player data.
export function snapshotAnswer(question: string, game: Fixture, chase?: string): Reply {
  const q = question.toLowerCase()
  const batting = game.teams.find((t) => t.batting)
  const scores = game.teams.map((t) => t.name + (t.score ? ' ' + t.score : '')).join(' vs ')
  const unknown = 'This score feed doesn’t include that detail. Ask about the score, teams or match status.'
  let answer = unknown
  if (!unsupported.test(q)) {
    if (/venue|ground|stadium|where/.test(q)) answer = game.venue || unknown
    else if (/format|type of match/.test(q)) answer = game.format || unknown
    else if (/target|need|chase|to win/.test(q))
      answer = chase || game.status.match(/.*(?:need|target|require|won).*/i)?.[0] || unknown
    else if (/who (won|wins)|result|winner/.test(q))
      answer = game.stage === 'Result' ? game.status : 'No final result has been reported.'
    else if (
      /top|highest|player|batsman|batter|scorer|most|strike|bowler|last ball|previous|six|four|partnership|extras|\bdid\b|\d+\s*(?:th|overs?)/.test(
        q,
      )
    )
      answer = unknown
    else if (/batting|on bat/.test(q)) answer = batting ? batting.name + ' are batting.' : unknown
    else if (/run rate|crr/.test(q)) {
      const m = batting?.score.match(/^(\d+)\/\d+ \((\d+)(?:\.([0-5]))?\)$/)
      const balls = m && Number(m[2]) * 6 + Number(m[3] || 0)
      if (m && balls && !/required/.test(q))
        answer = batting!.name + ' are scoring ' + ((6 * Number(m[1])) / balls).toFixed(2) + ' runs per over.'
    } else if (
      /\b(score|scores|runs|overs|wickets|status|update|recap|summary|playing|teams|happening|match|game|about)\b/.test(
        q,
      ) ||
      game.teams.some((t) => q.includes(t.name.toLowerCase()))
    )
      answer = scores + '. ' + game.status
  }
  return { answer }
}
