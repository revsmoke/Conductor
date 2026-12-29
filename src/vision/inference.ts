import { GestureRecognizer, PoseLandmarker } from '@mediapipe/tasks-vision'
import wasmBinaryPath from '@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.wasm?url'
import loaderPath from '@mediapipe/tasks-vision/wasm/vision_wasm_module_internal.js?url'
import type { Detection, Point } from './motion'

const mirror = ({ x, y }: Point): Point => ({
  x: Math.min(1, Math.max(0, 1 - x)),
  y: Math.min(1, Math.max(0, y)),
})

export async function loadInference() {
  // MediaPipe consumes and clears the global factory on every task creation.
  // Import the ES module once and reuse the same pinned binary for both tasks.
  const { default: ModuleFactory } = await import(/* @vite-ignore */ loaderPath)
  const fileset = { wasmLoaderPath: '', wasmBinaryPath }
  const baseOptions = (name: string) => ({
    delegate: 'CPU' as const,
    modelAssetPath: `${import.meta.env.BASE_URL}vision/${name}.task`,
  })
  Object.assign(globalThis, { ModuleFactory })
  const gesture = await GestureRecognizer.createFromOptions(fileset, {
    baseOptions: baseOptions('gesture_recognizer'),
    runningMode: 'VIDEO',
    numHands: 2,
    minHandDetectionConfidence: 0.46,
    minHandPresenceConfidence: 0.44,
    minTrackingConfidence: 0.46,
  })

  let pose: PoseLandmarker | undefined
  let closed = false
  let arm: Point[] = []
  let lastPose = -Infinity
  // Gesture recognition can start immediately while the arm model loads.
  Object.assign(globalThis, { ModuleFactory })
  void PoseLandmarker.createFromOptions(fileset, {
    baseOptions: baseOptions('pose_landmarker_lite'),
    runningMode: 'VIDEO',
    numPoses: 1,
    outputSegmentationMasks: false,
  })
    .then((task) => {
      if (closed) task.close()
      else pose = task
    })
    .catch(() => {
      /* Hands alone are sufficient for conducting. */
    })

  return {
    detect(image: ImageBitmap | HTMLVideoElement, time: number): Detection {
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
      // Sample the upper arm less often unless the hand detector loses a palm.
      if (pose && time - lastPose > (hands.length ? 135 : 35)) {
        try {
          const body = pose.detectForVideo(image, time)
          const points = body.landmarks[0]
          const right = points ? [points[12], points[14], points[16]] : []
          arm = right.every((p) => p.visibility > 0.5) ? right.map(mirror) : []
          body.close()
          lastPose = time
        } catch {
          pose.close()
          pose = undefined
          arm = []
        }
      }
      return { time, hands, arm }
    },
    close() {
      closed = true
      gesture.close()
      pose?.close()
    },
  }
}
