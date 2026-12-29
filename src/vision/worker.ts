import { loadInference } from './inference'

function failed(error: unknown) {
  self.postMessage({ error: String(error) })
}

void loadInference()
  .then((engine) => {
    self.onmessage = ({
      data,
    }: MessageEvent<{ frame: ImageBitmap | VideoFrame; time: number; parallel?: boolean }>) => {
      try {
        const result = engine.detect(data.frame, data.time, data.parallel)
        self.postMessage(result)
        if (!data.parallel && result.hands.length) engine.updateArm(data.frame, data.time)
      } catch (error) {
        failed(error)
      } finally {
        data.frame.close()
      }
    }
    self.postMessage({ ready: true })
  })
  .catch(failed)
