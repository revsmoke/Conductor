import { loadInference } from './inference'

function failed(error: unknown) {
  self.postMessage({ error: String(error) })
}

void loadInference()
  .then((engine) => {
    self.onmessage = ({ data }: MessageEvent<{ frame: ImageBitmap; time: number }>) => {
      try {
        self.postMessage(engine.detect(data.frame, data.time))
      } catch (error) {
        failed(error)
      } finally {
        data.frame.close()
      }
    }
    self.postMessage({ ready: true })
  })
  .catch(failed)
