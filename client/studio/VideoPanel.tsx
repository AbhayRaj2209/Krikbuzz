import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Video, Upload, Clapperboard, Square, Download, Trash2, ScanLine } from 'lucide-react'
import { downloadClip, listClips, record, removeClip, type Clip } from './recording'
import { analyse, whole, sampleBox, type Box, type Candidate, type Mode } from './vision'
import { sampleVideo } from './sample'
import type { Score } from './scoring'

type Source = 'camera' | 'clip' | 'sample'
export function VideoPanel({
  score,
  offer,
  clear,
  automatic,
  setAutomatic,
}: {
  score: Score
  offer: (c: Candidate) => void
  clear: () => void
  automatic: boolean
  setAutomatic: (a: boolean) => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const release = useRef(() => {})
  const recorder = useRef<MediaRecorder | undefined>(undefined)
  const [source, setSource] = useState<Source>()
  const [starting, setStarting] = useState(false)
  const [mic, setMic] = useState(false)
  const [hd, setHd] = useState(false)
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([])
  const [device, setDevice] = useState('')
  const [error, setError] = useState('')
  const [clips, setClips] = useState<Clip[]>([])
  const [since, setSince] = useState(0)
  const [seconds, setSeconds] = useState(0)
  const [mode, setMode] = useState<Mode>('board')
  const [status, setStatus] = useState('')
  const [scanning, setScanning] = useState(false)
  const [box, setBox] = useState<Box>(whole)
  const [drawing, setDrawing] = useState(false)
  const drag = useRef<{ x: number; y: number } | undefined>(undefined)
  const live = useRef({ score, offer })
  live.current = { score, offer }
  const refresh = () =>
    listClips()
      .then(setClips)
      .catch(() => setError('Local recordings need browser storage.'))
  useEffect(() => {
    refresh()
    return () => release.current()
  }, [])
  useEffect(() => {
    if (!since) return
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - since) / 1000)), 500)
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      clearInterval(timer)
      window.removeEventListener('beforeunload', warn)
    }
  }, [since])
  useEffect(() => {
    if (!scanning || !source || drawing) return
    return analyse(
      video.current!,
      box,
      mode,
      () => live.current.score,
      setStatus,
      (c) => live.current.offer(c),
    )
  }, [scanning, source, drawing, mode, box])
  function halt() {
    setScanning(false)
    setStatus('')
    clear()
    setAutomatic(false)
  }
  function disconnect() {
    halt()
    setDrawing(false)
    release.current()
    release.current = () => {}
    setSource(undefined)
    const el = video.current!
    el.pause()
    el.srcObject = null
    el.removeAttribute('src')
    el.load()
  }
  async function open(kind: Source, file?: File, deviceId = '', fallback = false): Promise<void> {
    if (starting || since) return
    disconnect()
    setStarting(true)
    setError('')
    const el = video.current!
    try {
      if (file) {
        const url = URL.createObjectURL(file)
        el.src = url
        release.current = () => URL.revokeObjectURL(url)
      } else {
        const test = kind === 'sample' ? sampleVideo() : null
        const stream =
          test?.stream ??
          (await navigator.mediaDevices.getUserMedia({
            video: {
              ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' } }),
              width: { ideal: fallback ? 640 : hd ? 1920 : 1280 },
              height: { ideal: fallback ? 480 : hd ? 1080 : 720 },
            },
            audio: mic,
          }))
        release.current = () => {
          test?.stop()
          stream.getTracks().forEach((t) => t.stop())
        }
        stream.getVideoTracks()[0].onended = () => {
          disconnect()
          setError('Camera disconnected.')
        }
        el.srcObject = stream
        if (kind === 'camera') setDevice(stream.getVideoTracks()[0].getSettings().deviceId ?? '')
      }
      setBox(kind === 'sample' ? sampleBox : whole)
      if (kind === 'sample') setMode('board')
      setSource(kind)
      await el.play()
      if (kind === 'camera')
        navigator.mediaDevices
          .enumerateDevices()
          .then((devices) => setCameras(devices.filter((d) => d.kind === 'videoinput')))
          .catch(() => setCameras([]))
    } catch (e) {
      disconnect()
      if (
        kind === 'camera' &&
        !fallback &&
        e instanceof DOMException &&
        ['AbortError', 'NotReadableError', 'OverconstrainedError'].includes(e.name)
      ) {
        await open('camera', undefined, deviceId, true)
        return
      }
      setError(
        kind === 'camera'
          ? 'Camera unavailable. Check permissions and use localhost or HTTPS.'
          : 'Unable to play this source. Try another video.',
      )
    } finally {
      setStarting(false)
    }
  }
  async function toggleRecord() {
    if (since) {
      if (recorder.current?.state === 'recording') recorder.current.stop()
      return
    }
    setStarting(true)
    setError('')
    setSeconds(0)
    try {
      recorder.current = await record(video.current!.srcObject as MediaStream, (issue) => {
        setSince(0)
        refresh()
        if (issue) setError(issue)
      })
      setSince(Date.now())
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setStarting(false)
    }
  }
  function point(e: PointerEvent<HTMLDivElement>) {
    const b = e.currentTarget.getBoundingClientRect()
    const clamp = (v: number) => Math.min(1, Math.max(0, v))
    return { x: clamp((e.clientX - b.left) / b.width), y: clamp((e.clientY - b.top) / b.height) }
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return
    const a = drag.current,
      b = point(e)
    setBox({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) })
  }
  function finish() {
    drag.current = undefined
    if (box.w < 0.03 || box.h < 0.025) setBox(whole)
    setDrawing(false)
  }
  const locked = starting || !!since
  return (
    <div className="studioStack">
      <section className="panel cameraPanel">
        <div className="sourceBar row">
          <button disabled={locked} onClick={() => open('camera')}>
            <Video />
            Camera
          </button>
          <button disabled={locked} onClick={() => input.current?.click()}>
            <Upload />
            Video file
          </button>
          <input
            hidden
            type="file"
            accept="video/*"
            ref={input}
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) open('clip', f)
              e.target.value = ''
            }}
          />
          <button disabled={locked} onClick={() => open('sample')}>
            <Clapperboard />
            Test feed
          </button>
        </div>
        <div className="monitor">
          <div className="imageFrame" hidden={!source}>
            <video ref={video} playsInline muted controls={source === 'clip' && !drawing} />
            <div
              className={'selection ' + (drawing ? 'drawing' : '')}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId)
                drag.current = point(e)
              }}
              onPointerMove={move}
              onPointerUp={finish}
              onPointerCancel={finish}
            >
              {box !== whole && (
                <div
                  style={{
                    left: box.x * 100 + '%',
                    top: box.y * 100 + '%',
                    width: box.w * 100 + '%',
                    height: box.h * 100 + '%',
                  }}
                />
              )}
            </div>
          </div>
          {!source && (
            <div className="standby">
              <Video size={36} />
              <h2>{starting ? 'Connecting…' : 'Choose a video source'}</h2>
              <span>Try the test feed to see score recognition without a camera.</span>
            </div>
          )}
          {!!since && (
            <strong className="recording">
              ● REC {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
            </strong>
          )}
        </div>
        <div className="sourceTools row">
          {!source ? (
            <>
              <label>
                <input type="checkbox" checked={mic} onChange={(e) => setMic(e.target.checked)} /> Include
                microphone
              </label>
              <label>
                <input type="checkbox" checked={hd} onChange={(e) => setHd(e.target.checked)} /> Request 1080p
              </label>
            </>
          ) : (
            <>
              {source === 'camera' && cameras.length > 1 ? (
                <select
                  aria-label="Camera device"
                  disabled={locked}
                  value={device}
                  onChange={(e) => open('camera', undefined, e.target.value)}
                >
                  {cameras.map((c, i) => (
                    <option key={c.deviceId} value={c.deviceId}>
                      {c.label || 'Camera ' + (i + 1)}
                    </option>
                  ))}
                </select>
              ) : (
                <span>{source === 'camera' ? 'Camera' : source === 'sample' ? 'Test feed' : 'Local video'}</span>
              )}
              <button onClick={disconnect} disabled={locked}>
                Disconnect
              </button>
              {source !== 'clip' && (
                <button className="record" disabled={starting} onClick={toggleRecord}>
                  {since ? (
                    <>
                      <Square size={14} />
                      Stop recording
                    </>
                  ) : (
                    'Start recording'
                  )}
                </button>
              )}
            </>
          )}
        </div>
        {error && <p role="alert">{error}</p>}
      </section>
      <section className="panel studioCard detector">
        <h2 className="row">
          <ScanLine size={20} />
          Camera scoring
        </h2>
        <div className="modes row">
          {(['board', 'umpire'] as const).map((v) => (
            <button
              key={v}
              aria-pressed={mode === v}
              onClick={() => {
                halt()
                setMode(v)
                setBox(v === 'board' && source === 'sample' ? sampleBox : whole)
              }}
            >
              {v === 'board' ? 'Scoreboard reader' : 'Umpire signals'}
            </button>
          ))}
        </div>
        <p>
          {mode === 'board'
            ? 'Frame a single line, like 86/2 or 86/2 10.4. Three matching readings are required. Missing overs stay blank.'
            : 'Frame one umpire from the front. Start with arms down, then hold a six or wide signal. Review every suggestion before scoring.'}
        </p>
        <div className="row scanButtons">
          <button
            className="outline"
            disabled={!source}
            onClick={() => {
              halt()
              setDrawing(!drawing)
            }}
          >
            {drawing ? 'Cancel selection' : 'Select area'}
          </button>
          <button
            disabled={!source || drawing}
            onClick={() => {
              halt()
              setBox(whole)
            }}
          >
            Full frame
          </button>
          <button
            className="primary"
            disabled={!source || drawing}
            onClick={() => (scanning ? halt() : setScanning(true))}
          >
            {scanning ? 'Stop reading' : 'Start reading'}
          </button>
        </div>
        {mode === 'board' && (
          <label>
            <input
              type="checkbox"
              checked={automatic}
              disabled={!source}
              onChange={(e) => setAutomatic(e.target.checked)}
            />
            Auto-apply plausible, high-confidence scores
          </label>
        )}
        <p className="readerStatus" role="status">
          {drawing ? 'Drag a box on the video.' : status || 'Reader off · all processing is local'}
        </p>
      </section>
      <section className="panel studioCard">
        <h2>Recordings on this device</h2>
        <p>
          Raw video is stored in this browser. Export clips before clearing storage. Check space before a long
          match.
        </p>
        {clips.map((c) => (
          <div key={c.id} className="row clip">
            <span>{new Date(c.id).toLocaleString()}</span>
            <button onClick={() => downloadClip(c).catch((e) => setError(e.message))}>
              <Download size={16} />
              Download
            </button>
            <button
              aria-label="Delete recording"
              onClick={async () => {
                if (confirm('Delete this local recording?')) {
                  await removeClip(c.id)
                  refresh()
                }
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
      </section>
    </div>
  )
}
