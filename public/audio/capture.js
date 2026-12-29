// Read only the game's own stereo mix. The output port stays silent.
class MixTap extends AudioWorkletProcessor {
  constructor() {
    super()
    this.buffer = new Float32Array(4096)
    this.n = 0
    this.enabled = false
    this.port.onmessage = (e) => {
      this.enabled = e.data
    }
  }
  process(inputs) {
    const [left, right = left] = inputs[0]
    if (!left || !this.enabled) return true
    for (let i = 0; i < left.length; i++) {
      this.buffer[this.n++] = (left[i] + right[i]) * 0.5
      if (this.n === this.buffer.length) {
        this.port.postMessage(this.buffer, [this.buffer.buffer])
        this.buffer = new Float32Array(4096)
        this.n = 0
      }
    }
    return true
  }
}
registerProcessor('orchestra-tap', MixTap)
