import test from 'node:test'
import { advance, initial, parseBoard, plausible, signal, signalGate } from '../client/studio/scoring.ts'
import assert from 'node:assert/strict'
import { deliver } from '../server/simulator.ts'
import { matchAI } from '../server/ai.ts'
import { overs, rate, points, scorecard, nextPick, type Ball, type Outcome } from '../shared/cricket.ts'

function simulate(values: Outcome[]) {
  const balls: Ball[] = []
  for (const outcome of values) balls.push(deliver(balls, outcome))
  return balls
}
test('wides and no balls add to runs but never advance the over', () => {
  const history = simulate(['Wd', 'Nb', 1, 2, 0, 4, 'W', 1, 0])
  const last = history.at(-1)!
  assert.equal(last.over, 2)
  assert.equal(last.wickets, 1)
  assert.equal(last.total, 10)
  assert.equal(overs(last.legalBalls), '1.1')
  assert.equal(rate(last.total, last.legalBalls), '8.57')
  assert.equal(last.batter, history[7].batter)
  const card = scorecard(history)
  assert.equal(card.extras, 2)
  assert.equal(
    card.batters.reduce((s, b) => s + b.runs, 0),
    8,
  )
})
test('innings end, successful chase and next round keep sequence', () => {
  const history = simulate([...Array(120).fill(0), 1, 4])
  assert.equal(history[119].finished, true)
  assert.equal(history[120].target, 1)
  assert.equal(history[120].finished, true)
  assert.deepEqual(nextPick(history[120]), { round: 2, innings: 1, over: 1 })
  assert.equal(history[121].seq, 122)
  assert.equal(history[121].round, 2)
  assert.equal(history[121].total, 4)
  assert.equal(simulate(Array(10).fill('W')).at(-1)?.finished, true)
})
test('five, six, ten and eleven runs use inclusive buckets', () => {
  assert.deepEqual(
    [5, 6, 10, 11].map((n) => points('0-5', n)),
    [10, 3, 3, 0],
  )
  assert.equal(points('11+', 11), 10)
  assert.equal(points('6-10', 10), 10)
})
test('untrusted model output cannot supply facts or break the fallback', async () => {
  const balls = simulate([4, 1, 0])
  const ai = matchAI(async () => 'Score 999/1')
  assert.match(await ai.ask('Who is the top scorer?', balls), /Rohit Sharma.*5 runs/)
  assert.match(await ai.ask('Who will win?', balls), /only answer/)
  assert.match(await ai.ask('How many runs did Messi score?', balls), /only answer/)
  const chase = simulate([6, ...Array(10).fill('W'), 1])
  assert.match(await ai.ask('Who is the top scorer?', chase), /6 runs/)
  assert.match(await ai.ask('How many runs are needed to win?', chase), /need 6 from 119/)
  assert.match(await ai.ask('Who took the most wickets?', chase), /wickets/)
  assert.equal(await ai.commentary(balls[0]), balls[0].commentary)
  assert.equal((await ai.summary(balls)).length, 3)
  assert.equal(await matchAI(async () => '1').moderate('test'), false)
  assert.equal(
    await matchAI(async () => {
      throw Error()
    }).commentary(balls[1]),
    balls[1].commentary,
  )
})

test('match conversation resolves follow-ups against stored deliveries and the correct innings', async () => {
  const ai = matchAI()
  const balls = simulate(['Wd', 6, 4, 0, 1, 0, 'W', 2])
  const first = await ai.chat('Who is the top scorer?', balls)
  assert.match(first.answer, /Rohit Sharma.*13 runs/)
  const second = await ai.chat('How many sixes did he hit?', balls, first.context)
  assert.match(second.answer, /Rohit Sharma.*1 six/)
  assert.match((await ai.chat('And his strike rate?', balls, second.context)).answer, /260.00/)
  assert.match(await ai.ask('How many runs did Rohit score in over 1?', balls), /Rohit Sharma.*11 runs/)
  assert.match(await ai.ask('Who has the highest strike rate?', balls), /Rohit Sharma.*260.00/)
  assert.match(await ai.ask('What happened in over 1?', balls), /12 runs, 1 wicket in 6 legal balls/)
  assert.match(await ai.ask('How many runs in the last 2 balls?', balls), /2 runs, 1 wicket/)
  assert.match(await ai.ask('What happened at 0.1?', balls), /Wide.*\n.*SIX/)
  assert.match(await ai.ask('Who is on strike?', balls), /Rohit Sharma on strike/)
  assert.match(await ai.ask('What is the partnership?', balls), /Partnership 2 off 1/)
  assert.match(await ai.ask('What about over 19?', balls), /no recorded play/)
  assert.match(await ai.ask('What was the score after 5 overs?', balls), /hasn’t been reached/)
  assert.match(
    await ai.ask('What is the result?', simulate([4, ...Array(10).fill('W'), 6])),
    /Australia won by 10 wickets/,
  )
  assert.match(await ai.ask('Who won?', simulate([4, ...Array(20).fill('W')])), /India won by 4 runs/)
  assert.match(await ai.ask('Give me a recap', simulate(Array(20).fill('W'))), /tie/)
  assert.match(await ai.ask('Who won the toss?', balls), /only answer/)
})
test('studio validates scoreboard text and flags inconsistent changes', () => {
  assert.deepEqual(parseBoard('86/2 10.4'), { runs: 86, wickets: 2, balls: 64 })
  assert.equal(parseBoard('86-2')?.balls, null)
  for (const text of ['-1/2', '11/11', '84/0 5.6', '0', 'score 42']) assert.equal(parseBoard(text), null)
  assert.equal(plausible(initial, advance(initial, 6)), true)
  assert.equal(plausible(initial, { ...initial, runs: 100 }), false)
  assert.equal(plausible(advance(initial, 4), initial), false)
  assert.equal(advance(initial, 'Wd').balls, 0)
  assert.equal(advance(initial, 'W').wickets, 1)
})
test('studio requires a neutral umpire then one stable signal, with no duplicates', () => {
  const points = Array.from({ length: 17 }, () => ({ x: 0, y: 0, visibility: 1 }))
  const pose = (xs: number[], ys: number[]) => {
    xs.forEach((x, i) => {
      points[11 + i] = { x, y: ys[i], visibility: 1 }
    })
    return signal(points)
  }
  assert.equal(signal([]), 'unclear')
  assert.equal(pose([0.4, 0.6, 0.4, 0.6, 0.4, 0.6], [0.5, 0.5, 0.33, 0.33, 0.12, 0.12]), 'six')
  assert.equal(pose([0.4, 0.6, 0.25, 0.75, 0.07, 0.93], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5]), 'wide')
  assert.equal(pose([0.4, 0.6, 0.4, 0.6, 0.4, 0.6], [0.5, 0.5, 0.66, 0.66, 0.8, 0.8]), 'rest')
  const gate = signalGate()
  for (let i = 0; i < 6; i++) assert.equal(gate('six'), undefined)
  for (let i = 0; i < 3; i++) gate('rest')
  assert.deepEqual(Array.from({ length: 9 }, () => gate('wide')).filter(Boolean), ['wide'])
})
