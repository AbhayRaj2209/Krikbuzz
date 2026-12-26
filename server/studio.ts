import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { Router, type RequestHandler } from 'express'
import { z } from 'zod'
import type { Store } from './store.ts'
import type { createHub } from './hub.ts'

const score = z.object({
  batting: z.string().trim().min(1).max(32),
  bowling: z.string().trim().min(1).max(32),
  runs: z.number().int().min(0).max(9999),
  wickets: z.number().int().min(0).max(10),
  balls: z.number().int().min(0).max(5999).nullable(),
  target: z.number().int().min(1).max(9999).nullable(),
})
export function studio(store: Store, requireUser: RequestHandler, hub: ReturnType<typeof createHub>) {
  const router = Router()
  // Only explicitly published score data goes through this API. Camera media stays local.
  function emit(id: string, revision: number, body: z.infer<typeof score> | null) {
    hub.publish({ matchId: id, type: 'overlay', revision, score: body })
  }
  router.post('/', requireUser, (req, res) => {
    const body = score.parse(req.body)
    const id = 'studio-' + randomUUID()
    store.run(
      'INSERT INTO overlays(id,owner,body,revision) VALUES (?,?,?,1)',
      id,
      res.locals.user.id,
      JSON.stringify(body),
    )
    res.status(201).json({ id, revision: 1, score: body })
  })
  router.get('/:id', (req, res) => {
    const row = store.one<{ body: string; revision: number }>(
      'SELECT body,revision FROM overlays WHERE id=?',
      String(req.params.id),
    )
    if (!row) return res.status(404).json({ error: 'Overlay unavailable.' })
    res.json({ score: JSON.parse(row.body), revision: row.revision })
  })
  router.put('/:id', requireUser, (req, res) => {
    const body = score.parse(req.body?.score)
    const revision = z.number().int().positive().parse(req.body.revision)
    const result = store.run(
      'UPDATE overlays SET body=?, revision=revision+1 WHERE id=? AND owner=? AND revision=?',
      JSON.stringify(body),
      String(req.params.id),
      res.locals.user.id,
      revision,
    )
    if (!result.changes)
      return res.status(409).json({ error: 'The overlay changed or was closed. Reopen the studio.' })
    emit(String(req.params.id), revision + 1, body)
    res.json({ revision: revision + 1 })
  })
  router.delete('/:id', requireUser, (req, res) => {
    const result = store.run(
      'DELETE FROM overlays WHERE id=? AND owner=?',
      String(req.params.id),
      res.locals.user.id,
    )
    if (!result.changes) return res.status(404).json({ error: 'Overlay unavailable.' })
    emit(String(req.params.id), 0, null)
    res.sendStatus(204)
  })
  return router
}

// Serve the exact browser worker assets from installed packages, with no remote model calls.
export function visionAssets() {
  const router = Router()
  const files: Record<string, string> = {
    'worker.min.js': 'tesseract.js/dist/worker.min.js',
    'eng.traineddata.gz': '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
    'tesseract-core-lstm.wasm.js': 'tesseract.js-core/tesseract-core-lstm.wasm.js',
  }
  for (const [name, path] of Object.entries(files))
    router.get('/' + name, (_, res) => res.sendFile(resolve('node_modules', path)))
  for (const suffix of ['js', 'wasm']) {
    const name = 'vision_wasm_internal.' + suffix
    router.get('/' + name, (_, res) => res.sendFile(resolve('node_modules/@mediapipe/tasks-vision/wasm', name)))
  }
  return router
}
