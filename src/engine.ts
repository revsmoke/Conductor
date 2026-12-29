import type { Piece, TakeBeat } from './audio'
import { concertLead } from './audio/types'
import type { Lesson, Result } from './model'

type Direction = 'down' | 'up' | 'right' | 'left'
export const four: Direction[] = ['down', 'left', 'right', 'up']
export const three: Direction[] = ['down', 'right', 'up']
export const arrows = { down: '↓', up: '↑', left: '←', right: '→' }
export const volumeGoal = (i: number) => 0.53 - 0.37 * Math.cos((i * Math.PI) / 16)
const limit = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))
type Sound = {
  now(): number
  playBeat(piece: Piece, i: number, time: number, bpm: number, vol: number): void
  click(time: number, accent: boolean): void
  stop(): void
}
const inputGrace = 0.18 // Late delivery of an on-time camera frame, in seconds.
const hitWindow = (bpm: number) => (0.37 * 60) / bpm
type Hit = { value: number; err: number; correct: boolean }
type Beat = { index: number; time: number; bpm: number; hit?: Hit }

export class Game {
  // The sound card is the master clock. Input timestamps are mapped into its
  // time domain so worker inference time doesn't penalize a player's motion.
  readonly pattern: Direction[]
  readonly length: number
  readonly base: number
  readonly meter: number
  readonly take: TakeBeat[] = []
  readonly beats: Beat[] = []
  readonly hits: Hit[] = []
  dynamics = 0.64
  current = -1
  scheduled = 0
  next = 0
  bpm = 0
  points = 0
  streak = 0
  best = 0
  feedback = ''
  feedbackUntil = 0
  active = false
  finished = false
  waiting = false
  lastHit = -10
  lastSeen = -1
  private lastCue = -10
  private countEnd = 0
  private checkpoint?: { points: number; streak: number; best: number; bpm: number }
  private countLeft = 0
  private nextClick = 0
  private countStart = 0
  private penalty = 0
  constructor(
    readonly sound: Sound,
    readonly piece: Piece,
    readonly lesson: Lesson | undefined,
    readonly challenge: boolean,
    speed: number,
    public click: boolean,
    private pulse: (index: number) => void,
  ) {
    this.meter = piece.meter
    this.pattern = lesson?.id === 'pulse' ? ['down'] : piece.meter === 3 ? three : four
    this.length = lesson?.beats ?? piece.beats
    this.base = this.bpm = (lesson?.bpm ?? piece.bpm) * speed
    this.click = click || !!lesson
    if (lesson?.id === 'swell') this.dynamics = 0.16
  }
  start() {
    if (this.active || this.finished) return
    this.active = true
    this.countLeft = this.scheduled === this.length ? 0 : this.meter
    this.countStart = this.nextClick = this.sound.now() + 0.24
    this.next = this.countEnd = this.nextClick + (this.countLeft * 60) / this.bpm
    this.waiting = false
    this.lastHit = this.lastCue = -10
    this.lastSeen = this.scheduled - 1
    this.feedback = ''
    this.feedbackUntil = 0
  }
  pause() {
    if (!this.active) return
    this.advance(this.sound.now())
    this.active = false
    this.waiting = false
    this.sound.stop()
    // Cancel the look-ahead beat, including any early score for that beat.
    // Resume starts at the first note the player has yet to hear.
    if (this.scheduled > this.current + 1) {
      const pending = this.beats.pop()
      this.scheduled--
      this.take.pop()
      if (pending?.hit && this.checkpoint) {
        this.hits.pop()
        Object.assign(this, this.checkpoint)
      }
    }
    this.checkpoint = undefined
    this.expire(Infinity)
  }
  get counting() {
    return this.active && this.lastSeen + 1 < this.length && this.sound.now() < this.countEnd
  }
  get count() {
    return limit(Math.floor(((this.sound.now() - this.countStart) * this.bpm) / 60) + 1, 0, this.meter)
  }
  get accuracy() {
    // Do not count an unanswered beat as a miss until its input window closes.
    let judged = 0
    let earned = 0
    for (const b of this.beats)
      if (b.hit) {
        judged++
        earned += b.hit.value
      }
    return judged ? Math.round((100 * Math.max(0, earned - this.penalty)) / judged) : 0
  }
  get target() {
    const last = this.beats.at(-1)
    if (last && !last.hit && this.sound.now() - last.time < (0.37 * 60) / last.bpm) return last.index
    return Math.min(this.scheduled, this.length - 1)
  }
  get phase() {
    const t = this.sound.now()
    return limit(1 - ((this.next - t) * this.bpm) / 60, 0, 1)
  }
  private emit(time: number) {
    const index = this.scheduled++
    this.sound.playBeat(this.piece, index, time, this.bpm, this.dynamics)
    if (this.click) this.sound.click(time, index % this.meter === 0)
    this.beats.push({ index, time, bpm: this.bpm })
    this.take.push({ beat: index, bpm: this.bpm, dynamics: this.dynamics })
    this.next = time + 60 / this.bpm
  }
  private advance(t: number) {
    while (this.current + 1 < this.scheduled && this.beats[this.current + 1].time <= t) {
      this.current++
      // Record performed intervals for replay and MIDI. A pause and its
      // subsequent count-in sit outside the music.
      if (this.current > this.lastSeen + 1) {
        const gap = this.beats[this.current].time - this.beats[this.current - 1].time
        if (gap > 0) this.take[this.current - 1].bpm = 60 / Math.min(gap, 16)
      }
      this.checkpoint = undefined
      this.pulse(this.current)
    }
  }
  private expire(t: number) {
    for (const beat of this.beats) {
      if (beat.hit || t - beat.time <= hitWindow(beat.bpm)) continue
      beat.hit = { value: 0, err: 999, correct: false }
      this.streak = 0
      this.feedback = 'Miss'
      this.feedbackUntil = this.sound.now() + 0.24
    }
  }
  private countIn(t: number) {
    while (this.countLeft && this.nextClick <= t + 0.075) {
      // A stalled tab should never play a burst of stale clicks.
      if (this.nextClick >= t - 0.035)
        this.sound.click(Math.max(t, this.nextClick), this.countLeft === this.meter)
      this.nextClick += 60 / this.bpm
      this.countLeft--
    }
  }
  tick() {
    if (!this.active) return
    const t = this.sound.now()
    this.countIn(t)
    if (this.scheduled < this.length && !this.countLeft) {
      if (this.challenge) this.waiting = t >= this.next
      else if (t + 0.048 >= this.next) this.emit(Math.max(this.next, t + 0.002))
    }
    this.advance(t)
    this.expire(t - inputGrace)
    const b = this.beats[this.current]
    if (b && this.current === this.length - 1 && t > b.time + 60 / b.bpm + 0.52) {
      this.active = false
      this.finished = true
    }
  }
  cue(dir: Direction | 'tap', delay = 0) {
    if (!this.active || this.finished) return
    const now = this.sound.now()
    this.countIn(now)
    if (this.countLeft > 0 || (this.lesson?.id === 'pulse' && dir === 'up')) return
    const t = now - limit(delay, 0, inputGrace)
    const unit = 60 / this.bpm
    if (t - this.lastCue < Math.min(0.19, unit * 0.42)) return
    const first = this.scheduled === this.lastSeen + 1
    if (first && t < this.countEnd - (this.challenge ? 0.045 : hitWindow(this.bpm))) return
    this.advance(now)
    this.expire(t)
    // In concert mode the ensemble waits for every cue. Score against the
    // previous gesture timestamp instead of the later audio render time.
    if (this.challenge) {
      if (this.scheduled >= this.length || this.current + 1 < this.scheduled) return
      const gap = t - this.lastHit
      if (gap < unit * 0.58) return
      const drift = this.next
      const bpm = this.bpm
      if (!first && gap < 2.3) this.adjust(gap, 0.44)
      // Keep the count-in boundary and grade the original gesture time.
      this.emit(Math.max(now + concertLead, this.countEnd))
      this.waiting = false
      this.register(this.beats.at(-1)!, dir, first ? 0 : t - drift, bpm)
      this.next = t + 60 / this.bpm
      this.lastHit = this.lastCue = t
      return
    }
    this.lastCue = t
    let beat = this.beats.at(-1)
    if (this.scheduled < this.length && Math.abs(t - this.next) <= hitWindow(this.bpm)) {
      this.emit(Math.max(this.next, now + 0.002))
      beat = this.beats.at(-1)
    }
    if (!beat || Math.abs(t - beat.time) > hitWindow(beat.bpm) || beat.hit) {
      if (t >= this.countEnd - 0.18) {
        this.penalty += 0.2
        this.streak = 0
        this.feedback = 'Off beat'
        this.feedbackUntil = now + 0.22
      }
      return
    }
    this.register(beat, dir, t - beat.time)
    const gap = t - this.lastHit
    if (!this.lesson && gap > unit * 0.64 && gap < unit * 1.35) {
      this.adjust(gap, 0.16)
      this.next = beat.time + 60 / this.bpm + limit((t - beat.time) * 0.15, -0.03, 0.03)
    }
    this.lastHit = t
  }
  private adjust(gap: number, smoothing: number) {
    this.bpm = limit((1 - smoothing) * this.bpm + (smoothing * 60) / gap, this.base * 0.65, this.base * 1.4)
  }
  private register(b: Beat, dir: Direction | 'tap', offset: number, bpm = this.bpm) {
    if (b.index > this.current)
      this.checkpoint = { points: this.points, streak: this.streak, best: this.best, bpm }
    const correct = dir === this.pattern[b.index % this.pattern.length]
    const onTime = (Math.abs(offset) * this.bpm) / 60
    const timing = limit(1 - Math.max(0, onTime - 0.105) * 1.65, 0.25, 1)
    const expression =
      this.lesson?.id === 'swell' ? limit(1 - Math.abs(this.dynamics - volumeGoal(b.index)) * 0.9, 0.4, 1) : 1
    const value =
      timing *
      (correct ? 1 : dir === 'tap' && !this.lesson?.id?.match(/four|three/) ? 0.94 : 0.56) *
      expression
    const hit = { value, err: Math.round(offset * 1000), correct }
    this.hits.push(hit)
    b.hit = hit
    if (value >= 0.62) this.streak++
    else this.streak = 0
    this.best = Math.max(this.streak, this.best)
    this.points += Math.round(100 * value) * (1 + Math.min(3, Math.floor(this.streak / 8)))
    this.feedback =
      !correct && dir !== 'tap'
        ? 'Try ' + this.pattern[b.index % this.pattern.length]
        : expression < 0.8
          ? 'Shape volume'
          : onTime <= 0.105
            ? 'Perfect'
            : offset < 0
              ? 'Early'
              : 'Late'
    this.feedbackUntil = this.sound.now() + 0.38
  }
  result(hall: number): Result {
    return {
      date: Date.now(),
      hall,
      id: this.piece.id,
      lesson: this.lesson?.id,
      accuracy: this.accuracy,
      score: this.points,
      hits: this.hits.length,
      correct: this.hits.filter((h) => h.correct).length,
      streak: this.best,
      take: this.take,
      xp: Math.ceil(this.points / 105),
      errors: this.beats.map((b) => b.hit?.err ?? 999),
      challenge: this.challenge,
    }
  }
}
