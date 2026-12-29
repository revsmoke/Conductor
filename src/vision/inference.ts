import { GestureRecognizer, PoseLandmarker } from '@mediapipe/tasks-vision'
import wasmBinaryPath from '@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.wasm?url'
import loaderPath from '@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.js?url'
import type { Detection, Point } from './motion'

const mirror = ({ x, y }: Point): Point => ({
  x: Math.min(1, Math.max(0, 1 - x)),
  y: Math.min(1, Math.max(0, y)),
})

type Image = ImageBitmap | HTMLVideoElement | VideoFrame
const asset = (path: string) => new URL(path, self.location.origin).href
const fileset = { wasmLoaderPath: '', wasmBinaryPath: asset(wasmBinaryPath) }

async function model(name: string) {
  // Download the model concurrently with WASM initialization. The two tasks
  // share the pinned binary and consume the factory once per instantiation.
  const [{ default: ModuleFactory }, response] = await Promise.all([
    import(/* @vite-ignore */ asset(loaderPath)),
    fetch(asset(`${import.meta.env.BASE_URL}vision/${name}.task`)),
  ])
  if (!response.ok) throw new Error('Failed to load vision model')
  const modelAssetBuffer = response.body?.getReader() ?? new Uint8Array(await response.arrayBuffer())
  Object.assign(globalThis, { ModuleFactory })
  return { delegate: 'CPU' as const, modelAssetBuffer }
}

export async function loadArm() {
  const pose = await PoseLandmarker.createFromOptions(fileset, {
    baseOptions: await model('pose_landmarker_lite'),
    runningMode: 'VIDEO',
    numPoses: 1,
    outputSegmentationMasks: false,
  })
  return {
    detect(image: Image, time: number) {
      const body = pose.detectForVideo(image, time)
      try {
        const points = body.landmarks[0]
        const right = points ? [points[12], points[14], points[16]] : []
        return right.every((p) => p.visibility > 0.5) ? right.map(mirror) : []
      } finally {
        body.close()
      }
    },
    close: () => pose.close(),
  }
}

export async function loadInference() {
  const gesture = await GestureRecognizer.createFromOptions(fileset, {
    baseOptions: await model('gesture_recognizer'),
    runningMode: 'VIDEO',
    numHands: 2,
    minHandDetectionConfidence: 0.46,
    minHandPresenceConfidence: 0.44,
    minTrackingConfidence: 0.46,
  })

  let pose: Awaited<ReturnType<typeof loadArm>> | undefined
  let closed = false
  let arm: Point[] = []
  let lastPose = -Infinity
  let loading = false
  // Fallback path where camera frames cannot be shared across workers.
  function updateArm(image: Image, time: number, interval = 100) {
    if (!loading) {
      loading = true
      void loadArm()
        .then((task) => {
          if (closed) task.close()
          else pose = task
        })
        .catch(() => {
          /* Hands alone are sufficient for conducting. */
        })
    }
    if (pose && time - lastPose > interval) {
      try {
        arm = pose.detect(image, time)
        lastPose = time
      } catch {
        pose.close()
        pose = undefined
        arm = []
      }
    }
  }
  return {
    detect(image: Image, time: number, parallel = false): Detection {
      const result = gesture.recognizeForVideo(image, time)
      const hands = result.landmarks.map((points, i) => {
        const label = result.handedness[i]?.[0]
        const gesture = result.gestures[i]?.[0]
        return {
          points: points.map(mirror),
          right: !label ? 0.5 : label.categoryName === 'Right' ? label.score : 1 - label.score,
          fist: gesture?.categoryName === 'Closed_Fist' ? gesture.score : 0,
        }
      })
      if (!parallel && !hands.length) updateArm(image, time, 25)
      return { time, hands, arm, armTime: lastPose }
    },
    updateArm,
    close() {
      closed = true
      gesture.close()
      pose?.close()
    },
  }
}
