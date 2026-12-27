import { XMLParser } from 'fast-xml-parser'
import { z } from 'zod'
import type { Fixture, ScoreFeed, Side } from '../shared/scores.ts'

const rss = 'https://static.cricinfo.com/rss/livescores.xml'
const xml = new XMLParser({ isArray: (name) => name === 'item', parseTagValue: false, processEntities: false })
function side(text: string): Side {
  const clean = text.replace(/\*/g, '').trim()
  const split = clean.search(/\s\d+(?:\/\d+)?(?:\s|$|d)/)
  return {
    name: split < 0 ? clean : clean.slice(0, split),
    score: split < 0 ? '' : clean.slice(split + 1),
    batting: text.includes('*'),
  }
}
export function readRss(body: string) {
  if (body.includes('<!DOCTYPE')) throw Error('Unexpected XML')
  const channel = xml.parse(body).rss?.channel
  if (!channel?.title) throw Error('Missing feed')
  const matches: Fixture[] = []
  for (const item of channel.item ?? []) {
    const id = String(item.guid || item.link).match(/\/match\/(\d+)\.html/)?.[1]
    const teams = String(item.title)
      .replaceAll('&amp;', '&')
      .split(/\s+v(?:s\.?)?\s+/)
      .map(side)
    if (!id || teams.length !== 2 || teams.some((t) => !t.name)) continue
    const batting = teams.find((t) => t.batting)
    const scored = teams.some((t) => t.score)
    matches.push({
      id: 'espn-' + id,
      teams,
      stage: batting ? 'Live' : scored ? 'Scores' : 'Fixture',
      status: batting ? batting.name + ' batting' : scored ? 'Latest reported score' : 'Awaiting first score',
      link: 'https://www.espncricinfo.com/ci/engine/match/' + id + '.html',
    })
  }
  if (channel.item?.length && !matches.length) throw Error('Unknown score format')
  return { matches, updated: Date.parse(channel.pubDate) || Date.now() }
}

const current = z.object({
  status: z.literal('success'),
  data: z.array(
    z.object({
      id: z.string().regex(/^[\w-]+$/),
      teams: z.array(z.string()).length(2),
      status: z.string(),
      matchStarted: z.boolean(),
      matchEnded: z.boolean(),
      matchType: z.string().nullish(),
      venue: z.string().nullish(),
      score: z.array(z.object({ inning: z.string(), r: z.number(), w: z.number(), o: z.number() })).nullish(),
    }),
  ),
})
export function readCricketData(body: string) {
  const { data } = current.parse(JSON.parse(body))
  const matches = data.map((m): Fixture => ({
    id: 'cric-' + m.id,
    stage: m.matchEnded ? 'Result' : m.matchStarted ? 'Live' : 'Fixture',
    format: m.matchType?.toUpperCase(),
    venue: m.venue ?? undefined,
    status: m.status,
    teams: m.teams.map((name) => ({
      name,
      score: (m.score ?? [])
        .filter(
          (s) =>
            s.inning
              .replace(/\s+innings?\s*\d*$/i, '')
              .trim()
              .toLowerCase() === name.toLowerCase(),
        )
        .map((s) => `${s.r}/${s.w} (${s.o})`)
        .join(' & '),
    })),
  }))
  return { matches, updated: Date.now() }
}

// All fans share one provider request. Only fetch while the screen is in use.
export function createScores(
  key?: string,
  request = fetch,
  interval = Number(process.env.CRICKET_REFRESH_SECONDS),
) {
  const source = key ? 'CricketData' : 'ESPNcricinfo'
  // The ESPNcricinfo feed allows 30-second caching (Cache-Control: max-age=30).
  const ttl = key ? Math.max(60, interval || 900) * 1000 : 30000
  let cached: ScoreFeed | undefined
  let pending: Promise<ScoreFeed> | undefined
  let retryAt = 0
  async function refresh(): Promise<ScoreFeed> {
    try {
      const url = key ? 'https://api.cricapi.com/v1/currentMatches?offset=0&apikey=' + encodeURIComponent(key) : rss
      const response = await request(url, { signal: AbortSignal.timeout(7000), redirect: 'error' })
      if (!response.ok) throw Error('Feed unavailable')
      const body = await response.text()
      const result = key ? readCricketData(body) : readRss(body)
      cached = {
        source,
        ...result,
        stale: Date.now() - result.updated > Math.max(ttl * 2, 600000),
        nextCheck: Date.now() + ttl,
      }
      return cached
    } catch {
      retryAt = Date.now() + 60000
      if (!cached) throw Error('Scores unavailable')
      return (cached = { ...cached, stale: true, nextCheck: retryAt })
    }
  }
  async function load() {
    if (cached && cached.nextCheck > Date.now()) return cached
    if (Date.now() < retryAt) throw Error('Scores unavailable')
    pending ??= refresh().finally(() => {
      pending = undefined
    })
    return pending
  }
  async function get(): Promise<ScoreFeed> {
    const feed = await load()
    return { ...feed, refreshIn: Math.max(0, feed.nextCheck - Date.now()) }
  }
  return { get, has: (id: string) => cached?.matches.some((m) => m.id === id) ?? false }
}
