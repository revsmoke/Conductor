import CameraWorker from './worker.ts?worker&inline'
import { GestureTracker, type Detection, type Direction, type TrackingFrame } from './motion'
export type { Direction, Point, TrackingFrame } from './motion'

export interface CameraOptions {
  onFrame: (frame: TrackingFrame) => void
  onBeat: (time: number, direction: Direction, strength: number) => void
  onError: (message: string) => void
}

type Inference = Awaited<ReturnType<typeof import('./inference').loadInference>>
type WorkerReply = Detection | { ready: true } | { error: string }

type Thread = { worker: Worker; ready: Promise<boolean>; close(): void }
let waiting: Thread | undefined

function openThread(): Thread | undefined {
  if (
    typeof Worker === 'undefined' ||
    typeof OffscreenCanvas === 'undefined' ||
    typeof createImageBitmap === 'undefined'
  )
    return
  try {
    const worker = new CameraWorker()
    let finish: (ok: boolean) => void
    const ready = new Promise<boolean>((resolve) => {
      finish = resolve
    })
    const timer = window.setTimeout(() => close(), 30000)
    function close() {
      clearTimeout(timer)
      worker.terminate()
      finish(false)
    }
    worker.onerror = worker.onmessageerror = close
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if ('ready' in data) {
        clearTimeout(timer)
        finish(true)
      } else close()
    }
    return { worker, ready, close }
  } catch {
    // Some embedded browsers disable module workers.
    return
  }
}

// Setup can load the local hand model while the player chooses controls.
// The worker never sees camera frames until the player separately grants access.
export function prewarmCamera(): () => void {
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }
  ).connection
  if (
    !window.isSecureContext ||
    !navigator.mediaDevices?.getUserMedia ||
    document.hidden ||
    waiting ||
    connection?.saveData ||
    /2g/.test(connection?.effectiveType ?? '')
  )
    return () => {}
  const candidate = (waiting = openThread())
  const release = () => {
    if (candidate && waiting === candidate) {
      waiting = undefined
      candidate.close()
    }
    clearTimeout(timer)
  }
  const timer = window.setTimeout(release, 30000)
  return release
}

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
    let thread = waiting
    waiting = undefined
    let worker: Worker | undefined
    let reader: ReadableStreamDefaultReader<VideoFrame> | undefined
    let armWorker: Worker | undefined
    let armBusy = true,
      missing = false
    let lastPose = -Infinity
    let arm: Pick<Detection, 'arm' | 'time'> = { arm: [], time: -Infinity }
    function releaseArm() {
      armWorker?.terminate()
      armWorker = undefined
      armBusy = true
    }
    function prepareArm() {
      try {
        const aux = (armWorker = new Worker(new URL('./arm.ts', import.meta.url), { type: 'module' }))
        aux.onerror = aux.onmessageerror = releaseArm
        aux.onmessage = ({ data }) => {
          if ('error' in data) return releaseArm()
          if ('arm' in data) arm = data
          armBusy = false
        }
      } catch {
        releaseArm()
      }
    }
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
          releaseArm()
          void reader?.cancel().catch(() => {})
          thread?.close()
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
      missing = !result.hands.length
      if (armWorker && result.time - arm.time <= 190 && result.time >= arm.time) {
        result.arm = arm.arm
        result.armTime = arm.time
      }
      const { frame, beat } = tracker.read(result, performance.now())
      this.options.onFrame(frame)
      if (beat && !signal.aborted) this.options.onBeat(beat.time, beat.direction, beat.strength)
    }
    const loadFallback = async () => {
      if (fallback || signal.aborted) return
      fallback = true
      busy = true
      clearTimeout(timer)
      thread?.close()
      void reader?.cancel().catch(() => {})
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
      thread ??= openThread()
      if (!thread || !(await thread.ready)) return loadFallback()
      if (signal.aborted) return
      const active = (worker = thread.worker)
      active.onerror = active.onmessageerror = recover
      active.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
        if (worker !== active || signal.aborted) return
        if ('error' in data) recover()
        else if (!('ready' in data)) apply(data)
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
          const result = engine.detect(video, time)
          apply(result)
          if (result.hands.length && !signal.aborted) engine.updateArm(video, time)
        } catch {
          end(failed)
        }
      }
    }

    // At most one in-flight frame per detector. A VideoFrame clone for pose
    // references the same pixels. Hand recognition owns the transferred frame.
    const submit = (frame: VideoFrame, time: number) => {
      if (signal.aborted || !worker || busy || time - lastTime < 13) {
        frame.close()
        return
      }
      if (armWorker && !armBusy && time - lastPose > (missing ? 25 : 122)) {
        try {
          armWorker.postMessage({ frame, time })
          armBusy = true
          lastPose = time
        } catch {
          releaseArm()
        }
      }
      try {
        worker.postMessage({ frame, time, parallel: !!armWorker }, [frame])
        busy = true
        lastTime = time
        timer = window.setTimeout(recover, 4500)
      } catch (error) {
        frame.close()
        throw error
      }
    }

    // A fresh, transferable VideoFrame avoids waiting on the compositor and
    // copying the preview into an ImageBitmap. Older browsers use the preview.
    const consume = async () => {
      type Processor = new (opts: { track: MediaStreamTrack; maxBufferSize: number }) => {
        readable: ReadableStream<VideoFrame>
      }
      const { MediaStreamTrackProcessor: Processor } = window as Window & {
        MediaStreamTrackProcessor?: Processor
      }
      const track = stream?.getVideoTracks()[0]
      try {
        if (worker && Processor && track) {
          reader = new Processor({ track, maxBufferSize: 1 }).readable.getReader()
          prepareArm()
          // The preview is already playing. Seed the detector immediately.
          if (video.readyState >= 2 && typeof VideoFrame !== 'undefined') {
            try {
              submit(new VideoFrame(video), performance.now())
            } catch {
              /* Some browsers only allow frames from a processor. */
            }
          }
          let offset = Infinity
          while (worker && !signal.aborted) {
            const { done, value: frame } = await reader.read()
            if (done) break
            // Media timestamps are in microseconds on the track's own clock.
            // Anchor to the earliest delivery and avoid scoring main-thread stalls.
            const at = performance.now()
            const source = frame.timestamp / 1000
            if (source + offset < at - 250) offset = Infinity
            offset = Math.min(offset, at - source)
            submit(frame, source + offset)
          }
        }
      } catch {
        // Track processors aren't available on every camera/browser pair.
      } finally {
        releaseArm()
        void reader?.cancel().catch(() => {})
        if (!signal.aborted) raf = requestAnimationFrame(draw)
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
      void consume()
    } catch (error) {
      if (signal.aborted) throw signal.reason
      this.stop()
      throw new Error(error instanceof Error && error.message === failed ? failed : cameraMessage(error))
    }
  }
}
