// Keep compressed chunks on disk during long recordings instead of retaining the full video in memory.
export type Clip = { id: number; mime: string; name: string }
const database = () =>
  new Promise<IDBDatabase>((ok, fail) => {
    const req = indexedDB.open('krikbuzz-recordings', 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('clips', { keyPath: 'id' })
      req.result.createObjectStore('parts')
    }
    req.onerror = () => fail(req.error)
    req.onsuccess = () => ok(req.result)
  })
const parts = (id: number) => IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER])
export async function listClips() {
  const db = await database()
  return new Promise<Clip[]>((ok, fail) => {
    const req = db.transaction('clips').objectStore('clips').getAll()
    req.onsuccess = () => ok(req.result.reverse())
    req.onerror = () => fail(req.error)
    db.close()
  })
}
export async function removeClip(id: number) {
  const db = await database()
  return new Promise<void>((ok, fail) => {
    const tx = db.transaction(['clips', 'parts'], 'readwrite')
    tx.objectStore('parts').delete(parts(id))
    tx.objectStore('clips').delete(id)
    tx.oncomplete = () => ok()
    tx.onabort = () => fail(tx.error)
    db.close()
  })
}
export async function downloadClip(clip: Clip) {
  const db = await database()
  const req = db.transaction('parts').objectStore('parts').getAll(parts(clip.id))
  db.close()
  return new Promise<void>((ok, fail) => {
    req.onerror = () => fail(req.error)
    req.onsuccess = () => {
      if (!req.result.length) {
        fail(Error('No video data saved.'))
        return
      }
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob(req.result, { type: clip.mime }))
      a.download = clip.name
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 60000)
      ok()
    }
  })
}
export async function record(stream: MediaStream, finish: (error?: string) => void) {
  if (!window.MediaRecorder) throw Error('This browser cannot record video.')
  const preferred = stream.getAudioTracks().length ? 'video/webm;codecs=vp8,opus' : 'video/webm;codecs=vp8'
  const mimeType = [preferred, 'video/webm', 'video/mp4'].find((t) => MediaRecorder.isTypeSupported(t))
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4000000 })
  const db = await database()
  const id = Date.now()
  let part = 0,
    error = '',
    bytes = 0
  recorder.ondataavailable = (e) => {
    if (!e.data.size || error) return
    const tx = db.transaction(['clips', 'parts'], 'readwrite')
    bytes += e.data.size
    if (!part)
      tx.objectStore('clips').put({
        id,
        mime: e.data.type,
        name: 'Krikbuzz-' + id + (e.data.type.includes('mp4') ? '.mp4' : '.webm'),
      })
    tx.objectStore('parts').add(e.data, [id, part++])
    tx.onabort = () => {
      error = 'Storage failed. Check free space and export any saved footage.'
      if (recorder.state !== 'inactive') recorder.stop()
    }
  }
  recorder.onerror = () => {
    error = 'Recording interrupted. Check the local clip.'
  }
  recorder.onstop = async () => {
    db.close()
    if (bytes < 256) {
      if (part) await removeClip(id).catch(() => {})
      finish(error || 'No video captured. Try a longer recording.')
      return
    }
    // This read waits for pending writes, including the final encoded chunk.
    await listClips().catch(() => {
      error = 'Could not confirm the saved recording.'
    })
    finish(error || undefined)
  }
  recorder.start(2000)
  return recorder
}
