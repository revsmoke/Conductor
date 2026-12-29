import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { SwipeInput, manualKey, type Cue } from '../controls'
import { arrows } from '../engine'
import type { Direction, Point } from '../vision'
import { clamp } from '../model'

type Input = (cue: Cue, delay?: number) => void
export function useManual(cue: Input, change: (step: number) => void) {
  const actions = useRef({ cue, change })
  actions.current = { cue, change }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]:not(.tutorial-dialog)')) return
      if (e.key === ' ' && e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible')) return
      manualKey(e, actions.current.cue, actions.current.change)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
}
export function CueButtons({
  pattern,
  active,
  cue,
  disabled = false,
}: {
  pattern: Direction[]
  active: number
  cue: Input
  disabled?: boolean
}) {
  return (
    <div className="learn-cues">
      {pattern.map((dir, i) => (
        <button
          key={dir}
          className={active === i ? 'expected' : ''}
          aria-current={active === i ? 'step' : undefined}
          disabled={disabled}
          aria-label={'Beat ' + (i + 1) + ' ' + dir}
          onPointerDown={(e) => {
            e.preventDefault()
            cue(dir)
          }}
          onClick={(e) => {
            if (!e.detail) cue(dir)
          }}
        >
          <span>{arrows[dir]}</span>
          <small>{i + 1}</small>
        </button>
      ))}
    </div>
  )
}

export function Pad({ cue, children }: { cue: Input; children: ReactNode }) {
  const swipe = useRef(new SwipeInput())
  const [marker, place] = useState<Point | null>(null)
  function draw(e: PointerEvent<HTMLDivElement>) {
    swipe.current.draw(e, place, cue)
  }
  return (
    <div
      className="learn-pad"
      aria-label="Swipe here to conduct"
      role="group"
      onPointerDown={draw}
      onPointerMove={draw}
      onPointerUp={draw}
      onPointerCancel={draw}
    >
      {children}
      {marker && <i style={{ left: marker.x * 100 + '%', top: marker.y * 100 + '%' }} />}
    </div>
  )
}

export const dynamicName = (d: number) => (d < 0.23 ? 'p' : d < 0.48 ? 'mp' : d < 0.73 ? 'mf' : 'f')
const meanings = { p: 'soft', mp: 'moderately soft', mf: 'moderately loud', f: 'loud' }

export function Dynamics({ value, change }: { value: number; change: (vol: number) => void }) {
  const mark = dynamicName(value)
  return (
    <label className="learn-level">
      <span>
        Dynamics{' '}
        <b>
          <i>{mark}</i> {meanings[mark]}
        </b>
      </span>
      <input
        type="range"
        min={0}
        max={100}
        aria-label="Practice dynamics"
        value={Math.round(100 * value)}
        aria-valuetext={meanings[mark]}
        onChange={(e) => change(clamp(+e.target.value / 100))}
        onPointerUp={(e) => e.currentTarget.blur()}
      />
    </label>
  )
}
