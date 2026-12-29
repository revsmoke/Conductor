import { loadArm } from './inference'

const failed = () => self.postMessage({ error: true })

void loadArm()
  .then((pose) => {
    self.onmessage = ({ data }: MessageEvent<{ frame: VideoFrame; time: number }>) => {
      try {
        self.postMessage({ time: data.time, arm: pose.detect(data.frame, data.time) })
      } catch {
        failed()
      } finally {
        data.frame.close()
      }
    }
    self.postMessage({ ready: true })
  })
  .catch(failed)
