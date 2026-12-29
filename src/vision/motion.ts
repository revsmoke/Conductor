export type Direction = 'up' | 'down' | 'left' | 'right'
export interface Point {
  x: number
  y: number
}
export interface Beat {
  time: number
  direction: Direction
  strength: number
}
export interface Hand {
  points: Point[]
  fist: number
  right: number
}
export interface Detection {
  time: number
  hands: Hand[]
  arm: Point[]
  armTime?: number
}
export interface TrackingFrame {
  hand: Point | null
  other: Point | null
  landmarks: Point[]
  arm: Point[]
  source: 'palm' | 'arm' | null
  hold: boolean
  dynamics: number | null
  latency: number
}

type Sample = Point & { time: number }
const clamp = (n: number) => Math.min(1, Math.max(0, n))
// Preserve the 30 fps response when a camera drops frames or samples faster.
const smoothing = (weight: number, ms: number) => 1 - (1 - weight) ** (Math.max(ms, 0) * 0.03)
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const blend = (a: Point, b: Point, k: number) => ({
  x: a.x + k * (b.x - a.x),
  y: a.y + k * (b.y - a.y),
})

// The ictus is the turn at the end of a stroke. Use the capture time of
// that turn for scoring, even when the following frame confirms it later.
export class StrokeDetector {
  private anchor: Sample | null = null
  private previous: Sample | null = null
  private peak = 0
  private lastBeat = -Infinity
  private slowing = false

  reset() {
    this.anchor = this.previous = null
    this.peak = 0
    this.slowing = false
  }

  push(point: Point, time: number): Beat | null {
    const current = { ...point, time }
    const prev = this.previous
    const start = this.anchor
    if (!prev || !start || time - prev.time > 220 || distance(prev, point) > 0.38) {
      this.previous = this.anchor = current
      this.peak = 0
      this.slowing = false
      return null
    }
    const dt = time - prev.time
    if (dt < 5) return null
    this.previous = current
    const dx = prev.x - start.x,
      dy = prev.y - start.y
    const length = Math.hypot(dx, dy)
    const step = distance(prev, current)
    const speed = (step * 1000) / dt
    const dot = (current.x - prev.x) * dx + (current.y - prev.y) * dy
    // Near the apex, a slowing palm can give a clear reversal in a small
    // distance. Require a much stronger angle for this shorter motion.
    const corner =
      (step > 0.012 && dot < length * step * 0.36) ||
      (this.slowing && step > 0.006 && dot < -0.5 * length * step)
    // One slow frame may simply be a duplicate camera exposure. A sharp
    // turn is conclusive immediately, a stop must persist across two samples.
    const slow = speed < Math.min(0.29, Math.max(0.11, this.peak * 0.3))
    const stopped = slow && this.slowing
    this.slowing = slow
    if (length > 0.066 && this.peak > 0.24 && (corner || stopped)) {
      const strength = clamp(0.24 + this.peak * 0.26 + length * 0.75)
      this.anchor = prev
      this.peak = speed
      if (prev.time - this.lastBeat < 190) return null
      this.lastBeat = prev.time
      const direction = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up'
      return { time: prev.time, direction, strength }
    }
    // Forget tiny starts and slow posture changes without discarding a
    // deliberate preparation that followed a long period at rest.
    if ((length < 0.028 && speed < 0.12) || time - start.time > 1300) {
      this.anchor = prev
      this.peak = 0
    }
    this.peak = Math.max(this.peak, speed)
    return null
  }
}

// Average across the palm to avoid interpreting fingertip flexion as a beat.
function palm(hand: Hand): Point {
  const p = hand.points
  return blend(blend(p[5], p[17], 0.5), p[0], 0.36)
}

export class GestureTracker {
  private detector = new StrokeDetector()
  private previous: Point | null = null
  private source: TrackingFrame['source'] = null
  private dynamics: number | null = null
  private closedSince: number | null = null
  private lastClosed = -Infinity
  private lastSeen = -Infinity
  private held = false
  private otherSeen = -Infinity

  read({ hands, time, arm, armTime = time }: Detection, now: number) {
    const wrist = arm[2]
    const recent = time - this.lastSeen < 300 ? this.previous : null
    // Prefer the right palm when both hands are visible. Wrist location
    // disambiguates crossings, and continuity resolves noisy handedness.
    const rank = (h: Hand) =>
      (wrist ? distance(wrist, h.points[0]) * 2 : 0) +
      (recent ? distance(recent, palm(h)) : 0) -
      0.28 * h.right -
      0.14 * h.points[0].x
    let lead: Hand | undefined = hands[0]
    let support: Hand | undefined = hands[1]
    if (support && rank(support) < rank(lead)) [lead, support] = [support, lead]
    if (!support && lead && lead.right < 0.25 && wrist && distance(wrist, lead.points[0]) > 0.24) {
      support = lead
      lead = undefined
    }
    // A cached wrist helps disambiguate palms. It must never count as a
    // second exposure or move the motion clock back after a palm disappears.
    const available = wrist && (armTime > this.lastSeen || this.source === 'arm')
    const source = lead ? 'palm' : available ? 'arm' : null
    const point = lead ? palm(lead) : available ? wrist : null
    const observed = source === 'arm' ? armTime : time
    const fresh = observed > this.lastSeen
    if (source !== this.source || !recent) this.detector.reset()
    const hand =
      point && recent && this.source === source
        ? blend(
            recent,
            point,
            smoothing(distance(recent, point) > 0.025 ? 0.86 : 0.58, observed - this.lastSeen),
          )
        : point
    this.source = source
    if (hand && fresh) {
      this.previous = hand
      this.lastSeen = observed
    }

    if (lead && lead.fist > 0.53) {
      this.closedSince ??= time
      this.lastClosed = time
      this.held = time - this.closedSince >= 105
    } else if (time - this.lastClosed > 100) {
      this.closedSince = null
      this.held = false
    }
    const other = support ? palm(support) : null
    if (other) {
      const target = clamp((0.85 - other.y) / 0.68)
      const weight = smoothing(0.3, time - this.otherSeen)
      this.dynamics = this.dynamics === null ? target : this.dynamics + weight * (target - this.dynamics)
      this.otherSeen = time
    } else this.dynamics = null

    let beat: Beat | null = null
    if (this.closedSince !== null || !hand) this.detector.reset()
    else if (fresh) beat = this.detector.push(hand, observed)
    const frame: TrackingFrame = {
      hand,
      other,
      source,
      hold: this.held,
      dynamics: this.dynamics,
      landmarks: lead?.points || [],
      arm,
      latency: Math.max(0, Math.round(now - observed)),
    }
    return { frame, beat }
  }
}
