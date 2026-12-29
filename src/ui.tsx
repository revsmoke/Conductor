import { useEffect, useRef, type ReactNode } from 'react'
import { Clock3, Metronome, X, Check, Landmark, Headphones, Play, Square } from 'lucide-react'
import { type Piece } from './audio'
import { duration, halls, type Settings } from './model'

export function Wand({ size = 21 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 26 26"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
    >
      <path d="M8.5 17.5 23 3" />
      <path strokeWidth="3.8" d="m3.6 22.4 4.8-4.8" />
      <path strokeWidth="1.3" d="M14 14c4 0 8 1.5 8 4 0 2-3 3.5-7 3.5M10 12C6 11.6 3 10 3 8s3-3.5 7-3.5" />
    </svg>
  )
}
export function Difficulty({ piece }: { piece: Piece }) {
  const d = ['Beginner', 'Intermediate', 'Advanced'].indexOf(piece.difficulty)
  return (
    <span className="difficulty">
      <span className={'difficulty-icon diff' + d} aria-hidden>
        {[0, 1, 2].map((i) => (
          <i key={i} style={{ height: 6 + i * 4, opacity: i > d ? 0.32 : 1 }} />
        ))}
      </span>
      {piece.difficulty}
    </span>
  )
}
export function Meta({ piece: p }: { piece: Piece }) {
  return (
    <div className="meta">
      <Difficulty piece={p} />
      <span>
        <Metronome />
        {p.bpm} BPM
      </span>
      <span>
        <Clock3 />
        {duration(Math.round((p.beats * 60) / p.bpm))}
      </span>
    </div>
  )
}
export function Preview({
  active,
  onClick,
  listen = false,
}: {
  active: boolean
  onClick: () => void
  listen?: boolean
}) {
  return (
    <button className="secondary" onClick={onClick}>
      {active ? (
        <Square fill="currentColor" size={14} />
      ) : listen ? (
        <Headphones size={19} />
      ) : (
        <Play fill="currentColor" size={16} />
      )}{' '}
      {active ? 'Stop' : listen ? 'Listen' : 'Preview'}
    </button>
  )
}
export function Modal({
  children,
  close,
  label,
  modalClass = '',
}: {
  children: ReactNode
  close: () => void
  label: string
  modalClass?: string
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const body = document.body
    body.style.overflow = 'hidden'
    const el = ref.current!
    el.showModal()
    return () => {
      el.close()
      body.style.overflow = ''
    }
  }, [])
  return (
    <dialog
      ref={ref}
      className={modalClass}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      aria-label={label}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-inner">
        <button aria-label="Close" className="icon close" onClick={close}>
          <X size={19} />
        </button>
        {children}
      </div>
    </dialog>
  )
}
export function Halls({ hall, choose }: { hall: number; choose: (index: number) => void }) {
  return (
    <>
      <span className="eyebrow">Orchestra</span>
      <h2>Choose your ensemble</h2>
      <p>Each virtual orchestra has its own instrument balance and hall acoustics.</p>
      <div className="options">
        {halls.map((item, i) => (
          <button key={i} className={hall === i ? 'selected' : ''} onClick={() => choose(i)}>
            <Landmark size={24} />
            <span>
              <b>{item.name}</b>
              <small>{item.place}</small>
              <small>{item.color}</small>
            </span>
            {hall === i && <Check size={18} />}
          </button>
        ))}
      </div>
      <small>Independent simulations. No official recordings or affiliations.</small>
    </>
  )
}
export type Patch = (patch: Partial<Settings>) => void
export function Preferences({ prefs, patch }: { prefs: Settings; patch: Patch }) {
  return (
    <div className="preferences">
      <label>
        Orchestra volume <small>{Math.round(prefs.mute ? 0 : prefs.volume * 100)}%</small>
        <input
          type="range"
          min={0}
          max={100}
          value={prefs.mute ? 0 : prefs.volume * 100}
          onChange={(e) => patch({ volume: +e.target.value / 100, mute: false })}
        />
      </label>
      {(
        [
          ['click', 'Metronome', 'Always on for lessons and the count-in.'],
          ['guide', 'Pattern guide', 'See the path of your next stroke.'],
          ['cameraView', 'Camera preview', 'Show a mirror view during performances.'],
        ] as const
      ).map(([key, title, desc]) => (
        <label key={key}>
          <span>
            {title}
            <small>{desc}</small>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={prefs[key]}
            onChange={() => patch({ [key]: !prefs[key] })}
          />
        </label>
      ))}
    </div>
  )
}
