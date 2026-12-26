import { teams, rate, overs, scorecard, type Ball } from '../shared/cricket.ts'
import { unsupported, type Focus, type Reply } from '../shared/assistant.ts'

const players = teams.flatMap((t) => t.players)
const refusal = {
  answer: 'I can only answer from this match’s recorded play. Try asking about a player, an over or the chase.',
}
type Choose = (prompt: string, fallback: number) => Promise<number>

function playerNames(q: string) {
  const words = q.split(/[^a-z]+/)
  const names = players.filter((name) => q.includes(name.toLowerCase()))
  for (const word of words) {
    const matches = players.filter((name) => name.toLowerCase().split(' ').includes(word))
    if (matches.length === 1 && !names.includes(matches[0])) names.push(matches[0])
  }
  return names
}

function plural(n: number, word: string, many = word + 's') {
  return n + ' ' + (n === 1 ? word : many)
}

function outcome(b: Ball) {
  if (!b.finished || !b.target) return ''
  if (b.total >= b.target)
    return 'Australia won by ' + (10 - b.wickets) + ' wickets with ' + (120 - b.legalBalls) + ' balls left.'
  if (b.total === b.target - 1) return 'The match ended in a tie.'
  return 'India won by ' + (b.target - 1 - b.total) + ' runs.'
}

function spell(balls: Ball[]) {
  const runs = balls.reduce((n, b) => n + b.runs, 0)
  const wickets = balls.filter((b) => b.wicket).length
  const legal = balls.filter((b) => b.legal).length
  return runs + ' runs, ' + wickets + ' wicket' + (wickets === 1 ? '' : 's') + ' in ' + legal + ' legal balls'
}
const position = (b: Ball) => b.over - 1 + '.' + b.ball
const describe = (b: Ball) => position(b) + ' · ' + b.bowler + ' to ' + b.batter + ' — ' + b.commentary

export async function answerMatch(question: string, history: Ball[], prior: Focus, choose: Choose): Promise<Reply> {
  const last = history.at(-1)
  if (!last || unsupported.test(question)) return refusal
  const q = question
    .toLowerCase()
    .replace(/\b(what|who|how|where)[’']s\b/g, '$1 is')
    .replace(/[’']s\b/g, '')
    .replace(/[’']/g, '')
    .replace(/-/g, ' ')
    .trim()
  if (
    /\b(pakistan|england|new zealand|south africa|bangladesh|sri lanka|football|soccer|ipl|toss|captain|coach|umpire|venue|pitch|injury|speed|distance|catch(?! me up)|caught|lbw|man of the match|player of the match|next ball|next over)\b/.test(
      q,
    )
  )
    return refusal
  if (/^(hi|hello|hey|help|what can you do)[!?. ]*$/.test(q))
    return {
      answer:
        'Ask me about the score, a player’s innings, wickets, a specific over or the chase. I can also recap this match.',
    }
  const sides = teams.filter((t) => new RegExp('\\b(' + t.name + '|' + t.code + ')\\b', 'i').test(q))
  const side =
    sides.length === 1
      ? teams.indexOf(sides[0]) + 1
      : /first innings|1st innings/.test(q)
        ? 1
        : /second innings|2nd innings/.test(q)
          ? 2
          : 0
  const follow = /^(and|what about|how about|also|then)\b|\b(he|him|his|that|there|they|their|them|those)\b/.test(q)
  const names = playerNames(q)
  const carry =
    prior.player &&
    players.includes(prior.player) &&
    !side &&
    !names.length &&
    (follow || /^(strike rate|how many (sixes|fours|balls)|is he out)/.test(q))
  if (
    carry &&
    !/that over|this over|there|in it|what about (the )?(score|target|chase)|(?:their|they|them)\b/.test(q)
  )
    names.push(prior.player!)
  if (
    !names.length &&
    !side &&
    (/\b(did|has) (?!the team|the match)[a-z]+( [a-z]+)? (score|take|hit)/.test(q) ||
      /\b(?!team|match|game|today|innings)[a-z]+[’']s (?:score|runs|wickets)/i.test(question) ||
      /\b(he|his|him)\b/.test(q))
  )
    return refusal
  const innings = side || (follow && prior.innings) || last.innings
  const team = teams[innings - 1]
  const balls = history.filter((b) => b.innings === innings)
  const end = balls.at(-1)
  const all = scorecard(history)
  const scoped = !!side || /this innings|current innings/.test(q) || !!(follow && prior.innings)
  const reply = (answer: string, context: Focus = {}): Reply => ({ answer, context })
  const player = (name: string, selected = history) => {
    const stats = selected === history ? all : scorecard(selected)
    const p = stats.batters.find((p) => p.name === name)
    const bowler = stats.bowlers.find((p) => p.name === name)
    const out = selected.find((b) => b.batter === name && b.wicket)
    const lines = []
    if (p) {
      const sr = p.balls ? ` Strike rate ${((100 * p.runs) / p.balls).toFixed(2)}.` : ''
      const status = out
        ? ` Dismissed by ${out.bowler} at ${position(out)}.`
        : selected === history
          ? ' Not out.'
          : ''
      lines.push(
        `${p.runs} runs off ${p.balls} balls, ${plural(p.fours, 'four')} and ${plural(p.sixes, 'six', 'sixes')}.${sr}${status}`,
      )
    }
    if (bowler) {
      const econ = bowler.balls ? `, economy ${rate(bowler.runs, bowler.balls)}` : ''
      lines.push(
        `Bowling — ${plural(bowler.wickets, 'wicket')} for ${bowler.runs} runs in ${overs(bowler.balls)} overs${econ}.`,
      )
    }
    return name + ' — ' + (lines.join(' ') || 'no batting or bowling figures recorded for this selection.')
  }
  const overNumber = q.match(/\bover\s+(\d+)\b/)?.[1] ?? q.match(/\b(\d+)(?:st|nd|rd|th)\s+over\b/)?.[1]
  const interval = q.match(/\b(last|past|first|after)\s+(\d+)\s+(balls?|overs?|deliveries)\b/)
  const at = q.match(/\b(\d+)\.([1-6])\b/)
  if (/\d/.test(q) && !overNumber && !interval && !at && !/\b(1st|2nd) innings|4s|6s|t20\b/.test(q)) return refusal
  if (
    names.length &&
    !interval &&
    !overNumber &&
    !at &&
    !/power ?play|this over|current over|last over|previous over/.test(q)
  ) {
    if (names.length === 2 && /against|versus|\bvs\b|off/.test(q)) {
      const duels = history.filter((b) => names.includes(b.batter) && names.includes(b.bowler))
      if (!duels.length) return reply('There are no recorded deliveries between these two players.')
      const p = scorecard(duels).batters[0]
      return reply(
        `${p.name} against ${duels[0].bowler} — ${p.runs} runs off ${p.balls} legal balls, ${p.out ? 'dismissed' : 'not dismissed'}.`,
        { player: p.name },
      )
    }
    return reply(
      names
        .slice(0, 3)
        .map((n) => player(n))
        .join('\n'),
      names.length === 1 ? { player: names[0] } : {},
    )
  }
  const result = outcome(last)
  const board = history
    .filter((b, i) => b.finished || i === history.length - 1)
    .map((b) => teams[b.innings - 1].name + ' ' + b.total + '/' + b.wickets + ' (' + overs(b.legalBalls) + ' ov)')
    .join(' · ')
  if (/who (won|wins)|winner|result|victory|margin/.test(q))
    return reply(result || 'The match is still in progress. ' + board)
  if (/winning|ahead|who is leading|in front|compare (the )?(teams|innings)/.test(q)) {
    if (result) return reply(result)
    const first = history.find((b) => b.innings === 1 && b.legal && b.legalBalls === last.legalBalls)
    if (!last.target || !first) return reply(board + '. There is no comparable chase yet.')
    return reply(
      `After ${overs(last.legalBalls)} overs India were ${first.total}/${first.wickets}. Australia are ${last.total}/${last.wickets} and need ${last.target - last.total} from ${120 - last.legalBalls} balls.`,
    )
  }
  if (
    /summary|summari[sz]e|recap|highlights|catch me up|what happened so far|hows (the )?(game|match)|how is (the )?(game|match)|match so far/.test(
      q,
    )
  ) {
    const top = [...all.batters].sort((a, b) => b.runs - a.runs)[0]
    const state =
      result ||
      (last.target ? `Australia need ${last.target - last.total} from ${120 - last.legalBalls} balls.` : '')
    return reply(
      `${board}. ${state}\nTop scorer — ${top.name}, ${top.runs} off ${top.balls}.\nLatest ball — ${describe(last)}`,
      { player: top.name },
    )
  }
  if (/target|need|to win|chase|equation|required|rrr|runs left/.test(q)) {
    if (result) return reply(result + ' Target was ' + last.target + '.')
    if (!last.target)
      return reply(
        last.finished
          ? 'Australia need ' + (last.total + 1) + ' from 120 balls.'
          : 'The target is set after the first innings.',
      )
    const need = last.target - last.total,
      left = 120 - last.legalBalls
    return reply(
      `Target ${last.target}. Australia need ${need} from ${left} balls. Required rate ${rate(need, left)} per over.`,
    )
  }
  const leaders = scoped ? scorecard(balls).batters : all.batters
  const bowlers = all.bowlers.filter((p) => !side || team.players.includes(p.name))
  if (
    /most wickets|leading wicket|top wicket|best bowl|top bowl|most successful bowl|highest wicket/.test(q) ||
    (follow && prior.topic === 'bowler' && side)
  ) {
    const best = bowlers.sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0]
    if (!best?.wickets) return reply('No wickets recorded for ' + (side ? team.name : 'either side') + ' yet.')
    return reply(best.name + ' has taken ' + best.wickets + ' wickets for ' + best.runs + ' runs.', {
      player: best.name,
      topic: 'bowler',
    })
  }
  if (/playing (xi|eleven)|line ?up|squad|players|team list/.test(q))
    return reply((side ? [team] : teams).map((t) => t.name + ' — ' + t.players.join(', ')).join('\n'))
  if (!end) return reply(team.name + ' have not batted yet.')
  const ctx = { innings }
  const teamReply = (answer: string, topic?: string) => reply(answer, { ...ctx, topic })
  const score = team.name + ' ' + end.total + '/' + end.wickets + ' after ' + overs(end.legalBalls) + ' overs.'

  if (at) {
    const found = balls.filter((b) => b.over === +at[1] + 1 && b.ball === +at[2])
    return found.length
      ? reply(found.map(describe).join('\n'), { ...ctx, over: found[0].over, player: found.at(-1)!.batter })
      : refusal
  }
  if (interval || /power ?play/.test(q)) {
    const [, when, count, kind] = interval || ['', 'first', '6', 'overs']
    const n = +count,
      byOver = kind.startsWith('over')
    if (!n || n > (byOver ? 20 : 120)) return refusal
    const recent = when === 'last' || when === 'past'
    const sample = byOver
      ? balls.filter((b) => (recent ? b.over > end.over - n : b.over <= n))
      : recent
        ? balls.slice(-n)
        : when === 'after'
          ? balls.slice(0, balls.findIndex((b) => b.legalBalls === n) + 1)
          : balls.slice(0, n)
    const finish = sample.at(-1)!
    if (!finish || (when === 'after' && finish.legalBalls < n * (byOver ? 6 : 1)))
      return teamReply('That point hasn’t been reached in this innings.')
    const range = `${team.name} · ${position(sample[0])} to ${position(finish)}`
    if (names.length) return reply(range + ' — ' + player(names[0], sample), { player: names[0], innings })
    return teamReply(`${range} — ${spell(sample)}. Score ${finish.total}/${finish.wickets}.`)
  }
  const completed = end.legal && end.ball === 6
  const bestOver = /biggest over|best over|most (expensive|productive) over|which over.*most/.test(q)
  const over =
    overNumber !== undefined
      ? +overNumber
      : bestOver
        ? balls.reduce((a, b) => (a.overRuns >= b.overRuns ? a : b)).over
        : /last over|previous over/.test(q)
          ? end.over - Number(!completed)
          : /this over|current over/.test(q)
            ? end.over
            : follow && /that over|there|in it/.test(q)
              ? prior.over
              : undefined
  if (over !== undefined) {
    const group = balls.filter((b) => b.over === over)
    if (!group.length) return teamReply('There’s no recorded play for that over in this innings.')
    const finish = group.at(-1)!
    if (names.length) return reply(`Over ${over} · ${player(names[0], group)}`, { ...ctx, over, player: names[0] })
    const events = group.map((b) => b.outcome).join(' · ')
    const line = `${team.name} · Over ${over} by ${finish.bowler} — ${spell(group)}. ${events}. Score ${finish.total}/${finish.wickets}.`
    return reply(line, { ...ctx, over })
  }
  if (/last wicket|last out|got out|dismissals|fall of wickets|who (is|was) out|who took|who dismissed/.test(q)) {
    const outs = balls.filter((b) => b.wicket)
    if (!outs.length) return teamReply('No wickets have fallen for ' + team.name + '.')
    const w = outs.at(-1)!
    return reply(
      (/last/.test(q) ? [w] : outs)
        .map(
          (b) =>
            position(b) + ' · ' + b.batter + ' dismissed by ' + b.bowler + ' at ' + b.total + '/' + b.wickets + '.',
        )
        .join('\n'),
      { ...ctx, player: w.batter },
    )
  }
  const event = /last (six|four|boundary)|hit (the )?(last|latest) (six|four|boundary)/.test(q)
  if (event || /last (ball|delivery)|just happened|latest ball|previous ball|bowling|bowled|facing/.test(q)) {
    const b = event
      ? balls.findLast((b) =>
          q.includes('six') ? b.outcome === 6 : q.includes('four') ? b.outcome === 4 : b.runs >= 4,
        )
      : end
    return b
      ? reply(describe(b), { ...ctx, player: /bowl/.test(q) ? b.bowler : b.batter })
      : teamReply('No such boundary recorded yet.')
  }
  if (/partnership|batting now|who.*batting|on strike|at the crease|current bat/.test(q)) {
    if (end.finished) return teamReply('The innings is complete. ' + score)
    const stand = balls.slice(balls.findLastIndex((b) => b.wicket) + 1)
    const pair = team.players
      .slice(0, end.wickets + 2)
      .filter((name) => !balls.some((b) => b.wicket && b.batter === name))
    const strike = end.wicket ? team.players[end.wickets + 1] : end.batter
    const next = end.legal && (end.runs % 2 === 1) !== (end.ball === 6) ? pair.find((p) => p !== strike)! : strike
    const runs = stand.reduce((n, b) => n + b.runs, 0)
    const count = stand.filter((b) => b.legal).length
    return reply(
      `${team.name} — ${pair.join(' and ')}. ${next} on strike. Partnership ${runs} off ${count} balls.`,
      { ...ctx, player: next },
    )
  }
  if (/^(who is playing|who are playing|which teams|who.s playing)/.test(q))
    return reply('India vs Australia · T20. ' + board)
  if (/most dots|most dot balls|best economy|highest strike rate|best strike rate|fastest scor/.test(q)) {
    const economy = q.includes('economy')
    const dots = q.includes('dot')
    const candidates = economy || dots ? bowlers : leaders
    const value = (p: (typeof candidates)[number]) =>
      dots ? history.filter((b) => b.bowler === p.name && b.outcome === 0).length : p.runs / p.balls
    const best = [...candidates]
      .filter((p) => p.balls)
      .sort((a, b) => (economy ? -1 : 1) * (value(b) - value(a)))[0]
    if (!best) return refusal
    return reply(dots ? best.name + ' has bowled ' + value(best) + ' dot balls.' : player(best.name), {
      player: best.name,
    })
  }
  const metric = /most six|most 6/.test(q) ? 'sixes' : /most four|most 4/.test(q) ? 'fours' : 'runs'
  const top = [...leaders].sort((a, b) => b[metric] - a[metric])[0]
  const topTeam = teams.find((t) => t.players.includes(top.name))!.name
  const card = scorecard(balls)
  const count = (n: number | string) => balls.filter((b) => b.outcome === n).length
  const facts: [RegExp, string, string][] = [
    [
      /top (run |leading )?(scor|bat)|most (runs|six|four|4s|6s)|highest (scor|run)|leading (batt|run|scor)|who.*scored.*(most|highest)|best bat|leading the scoring|leading scorer|maximum runs/,
      'leader',
      top.name + ' leads for ' + topTeam + ' with ' + top[metric] + ' ' + metric + ' from ' + top.balls + ' balls.',
    ],
    [
      /run rate|crr|runs per over|scoring rate|how fast/,
      'rate',
      end.legalBalls
        ? team.name + ' are scoring ' + rate(end.total, end.legalBalls) + ' runs per over.'
        : 'No legal balls yet.',
    ],
    [
      /sixes|fours|boundar|4s|6s/,
      'boundaries',
      team.name + ' have hit ' + count(4) + ' fours and ' + count(6) + ' sixes.',
    ],
    [
      /extras|wides|no balls/,
      'extras',
      team.name + ' have ' + card.extras + ' extras — ' + count('Wd') + ' wides and ' + count('Nb') + ' no-balls.',
    ],
    [/dots|dot ball|scoreless/, 'dots', team.name + ' have faced ' + count(0) + ' dot balls.'],
    [
      /balls (left|remaining)|overs (left|remaining)|wickets (left|remaining|in hand)/,
      'remaining',
      end.finished
        ? 'The innings is over.'
        : team.name + ' have ' + (120 - end.legalBalls) + ' balls and ' + (10 - end.wickets) + ' wickets left.',
    ],
    [
      /\b(score|scores|total|runs|wickets|overs|status|update|scorecard|situation|playing|teams)\b/,
      'score',
      side || scoped ? score : board + '. ' + result,
    ],
  ]
  const options = facts.filter(([re]) => re.test(q))
  // A generic word like "runs" must not override a more specific request.
  if (options.length > 1 && options.at(-1)?.[1] === 'score') options.pop()
  if (options[0]?.[1] === 'leader') options.splice(1)
  const inherited =
    follow && prior.topic && (side || /them|their|they/.test(q))
      ? facts.find((f) => f[1] === prior.topic)
      : undefined
  if (!options.length && inherited) options.push(inherited)
  if (!options.length && side && /^(what about |and |how about )?(india|australia|ind|aus)[?. ]*$/.test(q))
    options.push(facts.at(-1)!)
  if (
    !options.length &&
    !/\b(batters?|batsmen|cricket|scoring|batsman|innings|batting|match|game|scored|chasing|bat)\b/.test(q)
  )
    return refusal
  const choices = options.length ? options : facts
  const index = await choose(
    'Which cricket statistic answers ' +
      JSON.stringify(question) +
      '? ' +
      choices.map(([, label], i) => i + ' ' + label).join(', ') +
      '. 9 unsupported question.',
    options.length ? 0 : 9,
  )
  const fact = choices[index] ?? options[0]
  if (!fact) return refusal
  const [, topic, answer] = fact
  return topic === 'leader' ? reply(answer, { player: top.name, topic }) : teamReply(answer, topic)
}
