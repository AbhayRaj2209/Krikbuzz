import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { Store } from '../server/store.ts'
import { ensureAdmin } from '../server/auth.ts'
import { createApp } from '../server/app.ts'
import { nextPick, type Ball } from '../shared/cricket.ts'
import { testScores, sampleFeed } from './fixtures.ts'
import { createScores, readCricketData } from '../server/scores.ts'

test('real score feeds parse current fixtures, share requests and withhold credentials', async () => {
  let count = 0
  const feed = createScores(undefined, async () => {
    count++
    return new Response(sampleFeed)
  })
  const [a] = await Promise.all([feed.get(), feed.get(), feed.get()])
  assert.equal(count, 1)
  assert.equal(a.matches[0].teams[0].score, '101/2')
  assert.equal(a.matches[1].stage, 'Fixture')
  const provider = readCricketData(
    JSON.stringify({
      status: 'success',
      apikey: 'fake-secret',
      data: [
        {
          id: 'test',
          teams: ['North', 'South'],
          status: 'North batting',
          matchStarted: true,
          matchEnded: false,
          score: [{ inning: 'North Inning 1', r: 100, w: 2, o: 12.3 }],
        },
      ],
    }),
  )
  assert.equal(provider.matches[0].teams[0].score, '100/2 (12.3)')
  assert.ok(!JSON.stringify(provider).includes('fake-secret'))
  await assert.rejects(
    createScores('secret', async () => new Response('bad', { status: 429 })).get(),
    /Scores unavailable/,
  )
})

test('HTTP contract, fan and admin roles, realtime, locking and moderation', async (t) => {
  const store = new Store(':memory:')
  const { server, tick, hub } = createApp(store, undefined, { scores: testScores() })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    hub.close()
    server.close()
    store.db.close()
  })
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const url = 'http://127.0.0.1:' + address.port
  const root = '/matches/demo'
  async function request(path: string, body?: unknown, token?: string, status = 200) {
    const res = await fetch(url + '/api' + path, {
      method: body ? 'POST' : 'GET',
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (token || '') },
    })
    assert.equal(res.status, status, path)
    return res.status === 204 ? null : res.json()
  }
  assert.deepEqual(await request('/health'), { status: 'ok' })
  assert.equal((await request('/matches')).matches[0].id, 'demo')
  await request('/matches/other/balls', undefined, undefined, 404)
  const fan = { name: 'Sam', email: 'sam@example.org', password: 'testonly', role: 'admin' }
  const { token, user } = await request('/auth/signup', fan)
  assert.equal(user.role, 'fan')
  assert.ok(!user.password)
  await request('/auth/signup', fan, undefined, 409)
  await request('/auth/login', { ...fan, password: 'incorrect' }, undefined, 401)
  assert.equal((await request('/auth/login', fan)).user.id, user.id)
  const guessed = { email: 'guessed@example.org', password: 'incorrect' }
  for (let i = 0; i < 8; i++) await request('/auth/login', guessed, undefined, 401)
  await request('/auth/login', guessed, undefined, 429)
  await request(root + '/simulate', {}, undefined, 401)
  await request(root + '/simulate', {}, token, 403)
  await ensureAdmin(store, 'admin@example.org', 'admin-test')
  const admin = await request('/auth/login', { email: 'admin@example.org', password: 'admin-test' })
  const seq = store.last()!.seq
  const ws = new WebSocket(url.replace('http', 'ws') + '/ws?matchId=demo&since=' + (seq - 2))
  const events: any[] = []
  ws.on('message', (m) => events.push(JSON.parse(m.toString())))
  await once(ws, 'open')
  await request(root + '/simulate', {}, admin.token)
  const replay = await request(root + '/balls?since=' + (seq - 2))
  assert.deepEqual(
    replay.balls.map((b: Ball) => b.seq),
    [seq - 1, seq, seq + 1],
  )
  assert.deepEqual(
    events.filter((e) => e.type === 'ball').map((e) => e.seq),
    [seq - 1, seq, seq + 1],
  )
  const pick = { ...nextPick(store.last()), bucket: '0-5' }
  await request(root + '/predictions', pick, undefined, 401)
  await request(root + '/predictions', { ...pick, bucket: 'bad' }, token, 400)
  await request(root + '/predictions', pick, token)
  await request(root + '/predictions', pick, token, 409)
  while (store.last()!.legalBalls < (pick.over - 1) * 6) tick(0)
  tick('Wd')
  const second = await request('/auth/signup', { ...fan, email: 'fan2@example.org' })
  const desk = { batting: 'North', bowling: 'South', runs: 12, wickets: 0, balls: 8, target: null }
  await request('/studio', desk, undefined, 401)
  await request('/studio', { ...desk, wickets: 11 }, token, 400)
  const overlay = await request('/studio', desk, token, 201)
  const path = '/studio/' + overlay.id
  assert.deepEqual((await request(path)).score, desk)
  const put = (key: string) =>
    fetch(url + '/api' + path, {
      method: 'PUT',
      body: JSON.stringify({ revision: 1, score: { ...desk, runs: 13 } }),
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    })
  assert.equal((await put(second.token)).status, 409)
  assert.equal((await put(token)).status, 200)
  assert.equal((await put(token)).status, 409)
  assert.equal((await request(path)).score.runs, 13)
  const { matches } = await request('/scores')
  const room = '/matches/' + matches[0].id
  await request(room + '/chat', { text: 'Nice boundary' }, second.token)
  assert.equal((await request(room + '/chat')).chat.length, 1)
  assert.equal((await request('/matches/espn-999/chat')).chat.length, 0)
  await request(room + '/simulate', {}, admin.token, 404)
  await request(root + '/predictions', pick, second.token, 409)
  for (let i = 0; i < 6; i++) tick(0)
  assert.equal((await request(root + '/leaderboard')).leaderboard[0].points, 10)
  await request(root + '/chat', { text: 'you are an idiot' }, token, 422)
  for (let i = 0; i < 5; i++) await request(root + '/chat', { text: 'Great shot ' + i }, token)
  await request(root + '/chat', { text: 'sixth' }, token, 429)
  assert.equal(events.filter((e) => e.type === 'chat').length, 5)
  assert.equal((await request(root + '/chat')).chat.length, 5)
  assert.match((await request(root + '/ask', { question: 'Who is the top scorer?' })).answer, /runs/)
  assert.match((await request(root + '/ask', { question: 'Weather in Mumbai?' })).answer, /only answer/)
  await request('/scores')
  const fixture = '/matches/espn-888/ask'
  assert.match((await request(fixture, { question: 'What is the score?' })).answer, /Team North 101\/2/)
  assert.match((await request(fixture, { question: 'Who is the top scorer?' })).answer, /doesn’t include/)
  await request(root + '/ask', { question: 'What about him?', context: { innings: 5 } }, undefined, 400)
  await request(root + '/ask', { question: 'Who won?', round: 9999 }, undefined, 404)
  const round = store.last()!.round
  while (store.last()!.round === round) store.advance('W')
  const final = await request(root + '/ask', { question: 'Who won?', round })
  assert.match(final.answer, /won|tie/)
  assert.equal(final.round, round)
  assert.match((await request(root + '/ask', { question: 'Who won?' })).answer, /in progress/)
  await request('/auth/logout', {}, token, 204)
  await request('/auth/me', undefined, token, 401)
  ws.close()
})
