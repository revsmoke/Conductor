import { GestureTracker, type Detection, type Direction, type TrackingFrame } from './motion'
export type { Direction, Point, TrackingFrame } from './motion'

export interface CameraOptions {
  onFrame: (frame: TrackingFrame) => void
  onBeat: (time: number, direction: Direction, strength: number) => void
  onError: (message: string) => void
}

type Inference = Awaited<ReturnType<typeof import('./inference').loadInference>>
type WorkerReply = Detection | { ready: true } | { error: string }

function cameraMessage(error: unknown) {
  if (error instanceof DOMException) {
    switch (error.name) {
      case 'NotAllowedError':
      case 'SecurityError':
        return 'Camera access is blocked. Allow it in your browser or open the game in a new tab.'
      case 'NotFoundError':
        return 'No camera found. Connect a camera or switch to manual controls.'
      case 'NotReadableError':
      case 'AbortError':
        return 'The camera is busy or disconnected. Close other camera apps and try again.'
    }
  }
  return 'Could not start the camera. Check your device and browser permissions.'
}

export class CameraConductor {
  private active: AbortController | null = null
  private readonly options: CameraOptions

  constructor(options: CameraOptions) {
    this.options = options
  }

  stop() {
    this.active?.abort()
    this.active = null
  }

  async start(video: HTMLVideoElement) {
    this.stop()
    if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) {
      throw new Error('Camera input needs HTTPS and a browser with camera support.')
    }
    const session = (this.active = new AbortController())
    const signal = session.signal
    const tracker = new GestureTracker()
    let worker: Worker | undefined
    let engine: Inference | undefined
    let stream: MediaStream | undefined
    let raf = 0
    let timer = 0
    let lastFrame = -1
    let lastTime = -Infinity
    let busy = false
    let fallback = false
    const end = (message: string) => {
      if (signal.aborted) return
      this.stop()
      this.options.onError(message)
    }
    const cancelled = new Promise<never>((_, reject) => {
      signal.addEventListener(
        'abort',
        () => {
          cancelAnimationFrame(raf)
          clearTimeout(timer)
          worker?.terminate()
          engine?.close()
          stream?.getTracks().forEach((track) => track.stop())
          if (stream && video.srcObject === stream) video.srcObject = null
          reject(signal.reason)
        },
        { once: true },
      )
    })
    const apply = (result: Detection) => {
      if (signal.aborted) return
      clearTimeout(timer)
      busy = false
      const { frame, beat } = tracker.read(result, performance.now())
      this.options.onFrame(frame)
      if (beat && !signal.aborted) this.options.onBeat(beat.time, beat.direction, beat.strength)
    }
    const loadFallback = async () => {
      if (fallback || signal.aborted) return
      fallback = true
      busy = true
      clearTimeout(timer)
      worker?.terminate()
      worker = undefined
      const { loadInference } = await import('./inference')
      signal.throwIfAborted()
      const task = await loadInference()
      if (signal.aborted) task.close()
      else engine = task
      busy = false
    }
    const failed = 'Could not run hand tracking. Try a browser with WebGL enabled or use manual controls.'
    const recover = () => {
      if (fallback) end(failed)
      else void loadFallback().catch(() => end(failed))
    }

    const prepare = async () => {
      if (
        typeof Worker === 'undefined' ||
        typeof OffscreenCanvas === 'undefined' ||
        typeof createImageBitmap === 'undefined'
      )
        return loadFallback()
      try {
        await new Promise<void>((resolve, reject) => {
          let ready = false
          const thread = (worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }))
          timer = window.setTimeout(reject, 30000)
          const error = () => (ready ? recover() : reject())
          thread.onerror = error
          thread.onmessageerror = error
          thread.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
            if (worker !== thread || signal.aborted) return
            if ('error' in data) error()
            else if ('ready' in data) {
              clearTimeout(timer)
              ready = true
              resolve()
            } else apply(data)
          }
        })
      } catch {
        await loadFallback()
      }
    }

    // Never enqueue another frame until the previous one has been consumed.
    // A slow device discards stale camera frames instead of accumulating lag.
    const draw = (time: number) => {
      if (signal.aborted) return
      raf = requestAnimationFrame(draw)
      if (
        busy ||
        video.readyState < 2 ||
        video.currentTime === lastFrame ||
        time - lastTime < (worker ? 21 : 45)
      )
        return
      busy = true
      lastFrame = video.currentTime
      lastTime = time
      if (worker) {
        const thread = worker
        timer = window.setTimeout(recover, 4500)
        void createImageBitmap(video)
          .then((frame) => {
            if (signal.aborted || worker !== thread) frame.close()
            else thread.postMessage({ time, frame }, [frame])
          })
          .catch(recover)
      } else if (engine) {
        try {
          apply(engine.detect(video, time))
        } catch {
          end(failed)
        }
      }
    }

    try {
      const permission = navigator.mediaDevices
        .getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 640 },
            height: { ideal: 480 },
            frameRate: { ideal: 30 },
          },
          audio: false,
        })
        .then((feed) => {
          // A browser permission dialog may outlive the session.
          if (signal.aborted) feed.getTracks().forEach((track) => track.stop())
          return feed
        })
      stream = await Promise.race([permission, cancelled])
      signal.throwIfAborted()
      stream
        .getVideoTracks()[0]
        ?.addEventListener('ended', () => end('Camera disconnected. Try reconnecting it.'), { signal })
      video.playsInline = true
      video.muted = true
      video.srcObject = stream
      await Promise.race([
        Promise.all([
          video.play(),
          prepare().catch(() => {
            throw new Error(failed)
          }),
        ]),
        cancelled,
      ])
      signal.throwIfAborted()
      raf = requestAnimationFrame(draw)
    } catch (error) {
      if (signal.aborted) throw signal.reason
      this.stop()
      throw new Error(error instanceof Error && error.message === failed ? failed : cameraMessage(error))
    }
  }
}
