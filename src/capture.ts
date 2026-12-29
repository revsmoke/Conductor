const installed = new WeakMap<BaseAudioContext, Promise<void>>()
export function prepareCapture(ctx: BaseAudioContext) {
  if (!ctx.audioWorklet) return
  let ready = installed.get(ctx)
  if (!ready) {
    ready = ctx.audioWorklet.addModule('/audio/capture.js').catch((error) => {
      installed.delete(ctx)
      throw error
    })
    installed.set(ctx, ready)
  }
  return ready
}
export class Capture {
  private blocks: Float32Array[] = []
  private node?: AudioWorkletNode
  private source?: AudioNode
  async connect(source: AudioNode) {
    const ctx = source.context
    if (!ctx.audioWorklet) return
    try {
      await prepareCapture(ctx)
      this.node = new AudioWorkletNode(ctx, 'orchestra-tap')
      this.node.port.onmessage = (event) => {
        // Bound memory use if the player leaves a concert waiting for a cue.
        if (this.blocks.length * 4096 < ctx.sampleRate * 120) this.blocks.push(event.data)
      }
      this.source = source
      source.connect(this.node).connect(ctx.destination)
    } catch {
      this.stop()
    }
  }
  enable(enabled: boolean) {
    this.node?.port.postMessage(enabled)
  }
  stop() {
    if (this.node) {
      this.node.port.close()
      this.source?.disconnect(this.node)
      this.node.disconnect()
      this.node = undefined
    }
  }
  async wav(): Promise<Blob | undefined> {
    this.stop()
    if (!this.blocks.length || !this.source) return
    const rate = this.source.context.sampleRate
    const size = this.blocks.length * 4096
    const offline = new OfflineAudioContext(1, Math.ceil((size * 24000) / rate), 24000)
    const track = offline.createBuffer(1, size, rate)
    this.blocks.forEach((b, i) => track.getChannelData(0).set(b, i * 4096))
    this.blocks = []
    const source = offline.createBufferSource()
    source.buffer = track
    source.connect(offline.destination)
    source.start()
    const samples = (await offline.startRendering()).getChannelData(0)
    const b = new ArrayBuffer(44 + samples.length * 2)
    const view = new DataView(b)
    const write = (pos: number, s: string) => new Uint8Array(b).set(new TextEncoder().encode(s), pos)
    const long = (i: number, n: number) => view.setUint32(i, n, true)
    const word = (i: number, n: number) => view.setInt16(i, n, true)
    write(0, 'RIFF')
    long(4, b.byteLength - 8)
    write(8, 'WAVEfmt ')
    long(16, 16)
    word(20, 1)
    word(22, 1)
    long(24, 24000)
    long(28, 48000)
    word(32, 2)
    word(34, 16)
    write(36, 'data')
    long(40, b.byteLength - 44)
    let peak = 0
    for (let i = 0; i < samples.length; i++) {
      peak = Math.max(peak, Math.abs(samples[i]))
      word(44 + i * 2, 32767 * Math.max(-1, Math.min(1, samples[i])))
    }
    if (peak < 0.0001) return
    return new Blob([b], { type: 'audio/wav' })
  }
}
