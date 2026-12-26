import { advance, parseBoard, plausible, signal, signalGate, type Score } from './scoring'

export type Box = { x: number; y: number; w: number; h: number }
export const sampleBox: Box = { x: 0.07, y: 0.7, w: 0.38, h: 0.2 }
export const whole: Box = { x: 0, y: 0, w: 1, h: 1 }
export type Candidate = { score: Score; label: string; safe: boolean }
export type Mode = 'board' | 'umpire'
export function analyse(
  video: HTMLVideoElement,
  box: Box,
  mode: Mode,
  current: () => Score,
  status: (message: string) => void,
  offer: (value: Candidate) => void,
) {
  let closed = false,
    timer = 0,
    dispose = () => {}
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  function crop() {
    const w = video.videoWidth,
      h = video.videoHeight
    const sw = w * box.w,
      sh = h * box.h
    const scale = mode === 'board' ? Math.min(960 / sw, 130 / sh) : 448 / Math.max(sw, sh)
    const dw = Math.round(sw * scale),
      dh = Math.round(sh * scale)
    canvas.width = mode === 'board' ? dw : 448
    canvas.height = mode === 'board' ? dh : 448
    ctx.fillStyle = '#171717'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(video, w * box.x, h * box.y, sw, sh, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh)
  }
  async function board() {
    const { createWorker, PSM } = await import('tesseract.js')
    const base = location.origin + '/vision'
    const worker = await createWorker('eng', 1, {
      workerPath: base + '/worker.min.js',
      langPath: base,
      corePath: base + '/tesseract-core-lstm.wasm.js',
      workerBlobURL: false,
    })
    dispose = () => {
      void worker.terminate()
    }
    if (closed) {
      dispose()
      return
    }
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SINGLE_LINE,
      tessedit_char_whitelist: '0123456789/-(). ',
      preserve_interword_spaces: '1',
    })
    let last = '',
      count = 0,
      lowest = 100
    return async () => {
      const { data } = await worker.recognize(canvas)
      if (closed) return
      const reading = parseBoard(data.text)
      const key = JSON.stringify(reading)
      count = reading ? (last === key ? count + 1 : 1) : 0
      lowest = last === key ? Math.min(data.confidence, lowest) : data.confidence
      last = key
      if (!reading) {
        status('No clear score. Frame just the digits, e.g. 86/2 10.4.')
        return
      }
      status('Read ' + data.text.trim() + ' · ' + Math.round(data.confidence) + '% confidence')
      if (count !== 3) return
      const before = current()
      if (
        before.runs === reading.runs &&
        before.wickets === reading.wickets &&
        (reading.balls === null || before.balls === reading.balls)
      )
        return
      const score = { ...before, ...reading }
      offer({ score, label: 'Scoreboard', safe: lowest >= 80 && plausible(before, score) })
    }
  }
  async function umpire() {
    const { PoseLandmarker } = await import('@mediapipe/tasks-vision')
    const pose = await PoseLandmarker.createFromOptions(
      {
        wasmLoaderPath: '/vision/vision_wasm_internal.js',
        wasmBinaryPath: '/vision/vision_wasm_internal.wasm',
      },
      { baseOptions: { modelAssetPath: '/vision/pose_landmarker_lite.task' }, runningMode: 'VIDEO', numPoses: 2 },
    )
    dispose = () => pose.close()
    if (closed) {
      dispose()
      return
    }
    const gate = signalGate()
    return () => {
      const result = pose.detectForVideo(canvas, performance.now())
      const gesture = result.landmarks.length === 1 ? signal(result.landmarks[0]) : 'unclear'
      const event = gate(gesture)
      status(
        gesture === 'unclear'
          ? 'Frame one umpire with both arms visible.'
          : gesture === 'rest'
            ? 'Arms down · watching for a signal'
            : 'Signal detected · ' + gesture,
      )
      if (!event) return
      const score = advance(current(), event === 'six' ? 6 : 'Wd')
      offer({ score, label: event === 'six' ? 'Umpire · six' : 'Umpire · wide', safe: false })
    }
  }
  async function start() {
    try {
      status(mode === 'board' ? 'Loading local text recognition…' : 'Loading local pose model…')
      const read = await (mode === 'board' ? board() : umpire())
      if (!read || closed) return
      let previous = -1
      async function scan() {
        if (closed || !read) return
        if (video.readyState >= 2 && !video.paused && previous !== video.currentTime) {
          previous = video.currentTime
          crop()
          await read()
        }
        if (!closed) timer = window.setTimeout(() => scan().catch(fail), mode === 'board' ? 650 : 175)
      }
      await scan()
    } catch (e) {
      fail(e)
    }
  }
  function fail(e: unknown) {
    if (!closed) {
      console.error(e)
      status('Recognition unavailable. Stop and retry or score manually.')
    }
  }
  void start()
  return () => {
    closed = true
    clearTimeout(timer)
    dispose()
  }
}
