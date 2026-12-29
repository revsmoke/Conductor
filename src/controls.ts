import type { PointerEvent } from 'react'
import { StrokeDetector, type Direction, type Point } from './vision/motion'

export type Cue = Direction | 'tap'
const arrows: Record<string, Direction | undefined> = {
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
}

export function manualKey(e: KeyboardEvent, cue: (dir: Cue) => void, change: (step: number) => void) {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
  if (e.target instanceof HTMLElement && e.target.closest('input, select, textarea, [contenteditable]'))
    return
  const dir = arrows[e.key]
  if (dir || e.key === ' ') {
    e.preventDefault()
    if (!e.repeat) cue(dir ?? 'tap')
  } else if (/^[ws]$/i.test(e.key)) {
    change(e.key.toLowerCase() === 'w' ? 0.07 : -0.07)
  }
}

// The stage and the practice pad share the same turn detector and release threshold.
export class SwipeInput {
  private detector = new StrokeDetector()
  private last = { x: 0, y: 0 }
  private turned = false
  active = false

  draw(
    e: PointerEvent<HTMLDivElement>,
    place: (point: Point | null) => void,
    cue: (dir: Cue, delay?: number) => void,
  ) {
    if (!e.isPrimary) return
    const bounds = e.currentTarget.getBoundingClientRect()
    const point = {
      x: (e.clientX - bounds.left) / bounds.width,
      y: (e.clientY - bounds.top) / bounds.height,
    }
    if (e.type === 'pointerdown') {
      this.last = point
      this.active = true
      this.turned = false
      this.detector.reset()
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    if (!this.active) return
    const time = performance.now()
    place(point)
    if (e.type === 'pointercancel') {
      this.active = false
      place(null)
      return
    }
    const beat = this.detector.push(point, time)
    if (beat) {
      cue(beat.direction, (time - beat.time) / 1000)
      this.last = point
      this.turned = true
    }
    if (e.type !== 'pointerup') return
    this.active = false
    place(null)
    const dx = point.x - this.last.x,
      dy = point.y - this.last.y
    if (Math.hypot(dx, dy) > 0.04)
      cue(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up')
    else if (!this.turned) cue('tap')
  }
}
