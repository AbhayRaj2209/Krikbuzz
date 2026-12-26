import { createScores } from '../server/scores.ts'
export const sampleFeed = `<rss><channel><title>Test cricket</title>
<item><title>Team North 101/2 * v Team South</title><guid>http://www.cricinfo.com/ci/engine/match/888.html</guid></item>
<item><title>Team East v Team West</title><guid>http://www.cricinfo.com/ci/engine/match/999.html</guid></item>
</channel></rss>`
export const testScores = () => createScores(undefined, async () => new Response(sampleFeed))
