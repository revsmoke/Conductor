import { anchors } from './bank'
import { desks, sections, unit, velocity } from './types'
import type { Instrument, Mix, Piece, Section } from './types'

type Bus = { input: GainNode; analyser: AnalyserNode; samples: Float32Array<ArrayBuffer>; level: number }
type Voice = { source: AudioScheduledSourceNode; envelope: GainNode }
type Bank = Map<Instrument, { midi: number; sample: AudioBuffer }[]>
const instruments = Object.keys(anchors) as Instrument[]

let pendingBank: Promise<Bank | undefined> | undefined
function loadBank() {
  return (pendingBank ??= (async () => {
    const response = await fetch('/audio/desks.flac', { priority: 'high' })
    if (!response.ok) throw Error('Instrument bank unavailable')
    const data = await response.arrayBuffer()
    const decoder = new OfflineAudioContext(1, 1, 24000)
    const bank = await decoder.decodeAudioData(data)
    const length = Math.round(2.4 * bank.sampleRate)
    const buffer = bank.getChannelData(0)
    let index = 0
    const result: Bank = new Map()
    for (const kind of instruments) {
      result.set(
        kind,
        anchors[kind].map((midi) => {
          const sample = decoder.createBuffer(1, length, bank.sampleRate)
          sample.getChannelData(0).set(buffer.subarray(index, index + length))
          index += length
          return { midi, sample }
        }),
      )
    }
    if (Math.abs(index - buffer.length) > 2) throw Error('Invalid sample duration')
    return result
  })().catch(() => {
    // Slow connections and unsupported codecs still get a playable score.
    pendingBank = undefined
    return undefined
  }))
}

function hall(ctx: AudioContext) {
  const rate = ctx.sampleRate
  const ir = ctx.createBuffer(2, Math.ceil(rate * 2.45), rate)
  for (let channel = 0; channel < 2; ++channel) {
    const a = ir.getChannelData(channel)
    let diffuse = 0
    const first = Math.round(0.026 * rate)
    const fall = Math.exp(-2.94 / rate),
      tail = Math.exp(-5.1 / rate)
    let body = fall ** first,
      air = 0.2 * tail ** first
    for (let i = first; i < a.length; i++) {
      const noise = Math.random() * 2 - 1
      diffuse = 0.74 * diffuse + 0.26 * noise
      a[i] = diffuse * body + noise * air
      body *= fall
      air *= tail
    }
    for (const [i, seconds] of [0.017, 0.029, 0.037, 0.054, 0.083].entries()) {
      a[Math.round((seconds + 0.0017 * channel) * rate)] += ((i % 2 ? -1 : 1) * 3.8) / (1 + i)
    }
  }
  return ir
}

const initialMix = (value: number): Mix => ({
  strings: value,
  woodwinds: value,
  brass: value,
  percussion: value,
})

/**
 * The audio clock is independent of inference and animation. playBeat only
 * queues the current beat and its subdivisions, leaving the next one free
 * to respond to the player's stroke. Times are in AudioContext seconds.
 */
export class Orchestra {
  private ctx?: AudioContext
  private bank?: Bank
  private master!: GainNode
  private room!: GainNode
  private volume = 0.85
  private reverb = 0.43
  private mix = initialMix(1)
  private buses = new Map<Section, Bus>()
  private panners = new Map<Instrument, StereoPannerNode>()
  private voices = new Set<Voice>()

  async preload() {
    this.bank = await loadBank()
  }

  async start() {
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext({ latencyHint: 'interactive' }))
      this.master = ctx.createGain()
      this.master.gain.value = this.volume
      this.master.connect(ctx.destination)
      const limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = -12
      limiter.knee.value = 9
      limiter.ratio.value = 5
      limiter.attack.value = 0.004
      limiter.release.value = 0.24
      limiter.connect(this.master)
      const send = ctx.createConvolver()
      this.room = ctx.createGain()
      this.room.gain.value = this.reverb
      send.connect(this.room).connect(limiter)
      for (const section of sections) {
        const input = ctx.createGain()
        input.gain.value = this.mix[section]
        const analyser = ctx.createAnalyser()
        analyser.fftSize = 512
        input.connect(analyser)
        analyser.connect(limiter)
        analyser.connect(send)
        this.buses.set(section, {
          input,
          analyser,
          samples: new Float32Array(analyser.fftSize),
          level: 0,
        })
      }
      for (const instrument of instruments) {
        const { section, pan } = desks[instrument]
        const panner = ctx.createStereoPanner()
        panner.pan.value = pan
        panner.connect(this.buses.get(section)!.input)
        this.panners.set(instrument, panner)
      }
      send.buffer = hall(ctx)
      if (!this.bank) void this.preload()
    }
    await this.ctx.resume()
  }

  now() {
    return this.ctx?.currentTime ?? 0
  }
  output(): AudioNode {
    return this.master
  }

  setVolume(level: number) {
    this.volume = unit(level)
    this.master?.gain.setTargetAtTime(this.volume, this.now(), 0.015)
  }

  setReverb(level: number) {
    this.reverb = unit(level)
    this.room?.gain.setTargetAtTime(this.reverb, this.now(), 0.016)
  }

  setMix(mix: Partial<Mix>) {
    for (const key of sections) {
      const level = mix[key]
      if (level === undefined) continue
      this.mix[key] = Math.min(1.5, Math.max(0, level))
      this.buses.get(key)?.input.gain.setTargetAtTime(this.mix[key], this.now(), 0.016)
    }
  }

  levels(): Mix {
    const levels = initialMix(0)
    for (const [key, bus] of this.buses) {
      bus.analyser.getFloatTimeDomainData(bus.samples)
      let power = 0
      const a = bus.samples
      for (let i = 0; i < a.length; ++i) power += a[i] * a[i]
      const rms = Math.sqrt(power / bus.samples.length)
      const level = Math.min(1, rms * (key === 'strings' ? 8 : 14))
      bus.level += (level - bus.level) * (level > bus.level ? 0.79 : 0.17)
      levels[key] = bus.level
    }
    return levels
  }

  playBeat(piece: Piece, index: number, when: number, bpm: number, dynamics: number) {
    if (!this.ctx || !(bpm > 0)) return
    const beatLength = 60 / bpm
    const start = Math.max(when, this.now())
    // Keep one player right on the cue. The other desks retain their
    // slight natural spread, as do notes between beats.
    let lead = true
    for (const note of piece.notes[index] ?? []) {
      const at = start + note.offset * beatLength
      const value = velocity(note, dynamics)
      const onCue = lead && note.offset === 0
      this.play(note.instrument, note.pitch, value, at, note.duration * beatLength, onCue)
      if (onCue) lead = false
    }
  }

  private play(
    instrument: Instrument,
    pitch: number,
    value: number,
    when: number,
    length: number,
    lead: boolean,
  ) {
    const ctx = this.ctx!
    const { attack, gain } = desks[instrument]
    const hit = instrument === 'pizz' || instrument === 'timpani' || instrument === 'cymbal'
    const amp = gain * (value / 127) ** 1.12
    const envelope = ctx.createGain()
    envelope.connect(this.panners.get(instrument)!)
    const start = when + Math.random() * (lead ? 0.001 : hit ? 0.004 : 0.009)
    const onset = Math.min(
      attack * (1.97 - (0.89 * value) / 127) * (0.9 + 0.2 * Math.random()),
      length * 0.43,
    )
    const release = Math.min(0.18, 0.041 + 0.27 * length)
    const sample = this.bank
      ?.get(instrument)
      ?.reduce((best, next) => (Math.abs(next.midi - pitch) < Math.abs(best.midi - pitch) ? next : best))
    let source: AudioScheduledSourceNode
    if (sample) {
      const tone = ctx.createBufferSource()
      tone.buffer = sample.sample
      tone.playbackRate.value = 2 ** ((pitch - sample.midi) / 12)
      tone.detune.value = Math.random() * 6 - 3
      tone.loop = !hit
      tone.loopStart = 0.65
      tone.loopEnd = 2.2
      source = tone
    } else {
      const tone = ctx.createOscillator()
      tone.frequency.value = 440 * 2 ** ((pitch - 69) / 12)
      tone.type = instrument === 'flute' || hit ? 'sine' : 'triangle'
      const quiet = ctx.createGain()
      quiet.gain.value = 0.2
      quiet.connect(envelope)
      source = tone
      // Route the fallback oscillator through attenuation before its envelope.
      tone.connect(quiet)
    }
    if (sample) source.connect(envelope)
    const end = start + length
    const env = envelope.gain
    env.setValueAtTime(0, start)
    env.linearRampToValueAtTime(amp, start + onset)
    if (!hit && length > 0.28) {
      env.exponentialRampToValueAtTime(0.86 * amp, start + 0.38 * length)
      env.exponentialRampToValueAtTime(0.98 * amp, start + 0.73 * length)
    }
    env.exponentialRampToValueAtTime(amp * (hit && !sample ? 0.025 : 0.73), end)
    env.setTargetAtTime(0, end, release / 5)
    this.schedule(source, envelope, start, end + release)
  }

  click(when: number, accent = false) {
    if (!this.ctx) return
    const at = Math.max(this.now(), when)
    const oscillator = this.ctx.createOscillator()
    const envelope = this.ctx.createGain()
    oscillator.frequency.value = accent ? 1480 : 990
    envelope.gain.setValueAtTime(0.0001, at)
    envelope.gain.exponentialRampToValueAtTime(accent ? 0.18 : 0.14, at + 0.002)
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + 0.08)
    oscillator.connect(envelope).connect(this.master)
    this.schedule(oscillator, envelope, at, at + 0.081)
  }

  private schedule(source: AudioScheduledSourceNode, envelope: GainNode, start: number, end: number) {
    const voice = { source, envelope }
    this.voices.add(voice)
    source.onended = () => {
      this.voices.delete(voice)
      source.disconnect()
      envelope.disconnect()
    }
    source.start(start)
    source.stop(end)
  }

  stop() {
    const t = this.now()
    for (const { source, envelope } of this.voices) {
      if (envelope.gain.cancelAndHoldAtTime) envelope.gain.cancelAndHoldAtTime(t)
      else envelope.gain.cancelScheduledValues(t)
      envelope.gain.setTargetAtTime(0, t, 0.006)
      source.stop(t + 0.035)
    }
    this.voices.clear()
  }

  async close() {
    this.stop()
    const ctx = this.ctx
    this.ctx = undefined
    this.buses.clear()
    this.panners.clear()
    await ctx?.close()
  }
}
