import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { BookOpen, Pause, Play, Printer, RotateCcw } from 'lucide-react'
import type { Piece } from '../audio'
import { applySettings, ensemble, type Lesson, type Settings } from '../model'
import { Staff } from '../notation/Staff'
import { Modal, Wand, type Patch } from '../ui'
import marks from './markings.json'
import './sheet.css'

const dynamics = { p: 'Soft', mp: 'Moderately soft', mf: 'Moderately loud', f: 'Loud' }

type Props = {
  piece: Piece
  prefs: Settings
  patch: Patch
  close: () => void
  conduct?: () => void
  lesson?: Lesson
  tempo?: number
}

// Schedule with a short lookahead. The audio clock, not the scheduler, drives the cursor.
function useListen(piece: Piece, end: number, bpm: number, prefs: Settings, patch: Patch) {
  const [playing, setPlaying] = useState(false)
  const [beat, setBeat] = useState(-1)
  const [failed, setFailed] = useState(false)
  const token = useRef(0)
  const frame = useRef(0)
  function stop() {
    token.current++
    cancelAnimationFrame(frame.current)
    ensemble.stop()
    setPlaying(false)
  }
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('beforeprint', stop)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('beforeprint', stop)
      stop()
    }
  }, [])
  async function play(from: number) {
    stop()
    const id = token.current
    setFailed(false)
    setPlaying(true)
    try {
      await ensemble.start()
    } catch {
      if (id === token.current) {
        setFailed(true)
        setPlaying(false)
      }
      return
    }
    if (id !== token.current) return
    const volume = prefs.volume || 0.75
    if (prefs.mute || !prefs.volume) patch({ mute: false, volume })
    applySettings({ ...prefs, mute: false, volume })
    const interval = 60 / bpm
    const start = ensemble.now() + 0.07
    let next = from
    let previous = -1
    function run() {
      const now = ensemble.now()
      const current = from + Math.floor((now - start) / interval)
      if (current >= end) {
        setPlaying(false)
        setBeat(-1)
        return
      }
      next = Math.max(current, next)
      while (next < end && start + (next - from) * interval <= now + 0.12) {
        ensemble.playBeat(piece, next, start + (next - from) * interval, bpm, 0.7)
        next++
      }
      if (current >= from && current !== previous) {
        setBeat(current)
        previous = current
      }
      frame.current = requestAnimationFrame(run)
    }
    run()
  }
  return {
    playing,
    beat,
    failed,
    jump: (to: number) => {
      setBeat(to)
      if (playing) void play(to)
    },
    stop,
    toggle: () => (playing ? stop() : void play(Math.max(beat, 0))),
    reset: () => {
      stop()
      setBeat(-1)
    },
  }
}

export default function SheetMusic({
  piece,
  prefs,
  patch,
  close,
  conduct,
  lesson,
  tempo = piece.bpm,
}: Props) {
  const end = lesson?.beats ?? piece.beats
  const bars = end / piece.meter
  const cues = marks[piece.id as keyof typeof marks]
  const [annotate, setAnnotate] = useState(true)
  const [columns, setColumns] = useState(4)
  const [printing, setPrinting] = useState(false)
  const [rate, setRate] = useState(1)
  const page = useRef<HTMLElement>(null)
  const bpm = Math.round(tempo * rate)
  const { beat, playing, toggle, reset, failed, jump, stop } = useListen(piece, end, bpm, prefs, patch)
  const perLine = printing ? 4 : columns
  const lineBeats = piece.meter * perLine
  const row = Math.floor(beat / lineBeats)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width
      setColumns(width >= 780 ? 4 : width >= 450 ? 2 : 1)
    })
    observer.observe(page.current!)
    const before = () => flushSync(() => setPrinting(true))
    const after = () => setPrinting(false)
    window.addEventListener('beforeprint', before)
    window.addEventListener('afterprint', after)
    return () => {
      observer.disconnect()
      window.removeEventListener('beforeprint', before)
      window.removeEventListener('afterprint', after)
    }
  }, [])
  useEffect(() => {
    if (printing || row < 0) return
    const measure = page.current?.querySelector<HTMLElement>(`[data-system="${row}"]`)
    const dialog = page.current?.closest('dialog')
    if (!measure || !dialog) return
    const bounds = measure.getBoundingClientRect()
    const box = dialog.getBoundingClientRect()
    const toolbar = dialog.querySelector('.sheet-tools')!.getBoundingClientRect()
    if (bounds.bottom > box.bottom - 12 || bounds.top < toolbar.bottom)
      dialog.scrollTop += bounds.top - toolbar.bottom - 16
  }, [playing, row, printing, columns])
  return createPortal(
    <Modal modalClass="sheet-dialog" close={close} label="Sheet music">
      <div className="sheet-tools">
        <div className="sheet-heading">
          <span className="eyebrow">
            <BookOpen size={17} /> Sheet music
          </span>
          <select
            aria-label="Go to bar"
            title="Go to bar"
            value={Math.max(0, Math.floor(beat / piece.meter))}
            onChange={(e) => jump(+e.target.value * piece.meter)}
          >
            {Array.from({ length: bars }, (_, i) => (
              <option key={i} value={i}>
                Bar {i + 1}
              </option>
            ))}
          </select>
          <button
            className="link"
            aria-label="Print"
            title="Print or save as PDF"
            onClick={() => window.print()}
          >
            <Printer size={16} /> <span>Print</span>
          </button>
        </div>
        <div className="sheet-options">
          <div className="sheet-play">
            <button className="primary" onClick={toggle}>
              {playing ? <Pause size={15} /> : <Play size={15} />} {playing ? 'Pause' : 'Listen'}
            </button>
            <button
              className="icon"
              title="Rewind"
              aria-label="Rewind"
              onClick={() => {
                reset()
                page.current!.closest('dialog')!.scrollTop = 0
              }}
            >
              <RotateCcw size={17} />
            </button>
            <select
              aria-label="Listening speed"
              value={rate}
              onChange={(e) => {
                stop()
                setRate(+e.target.value)
              }}
            >
              <option value="0.65">65%</option>
              <option value="0.85">85%</option>
              <option value="1">100%</option>
              <option value="1.15">115%</option>
            </select>
          </div>
          <label>
            <input
              type="checkbox"
              checked={prefs.noteNames}
              onChange={(e) => patch({ noteNames: e.target.checked })}
            />{' '}
            Note names
          </label>
          <label>
            <input type="checkbox" checked={annotate} onChange={(e) => setAnnotate(e.target.checked)} /> Astra
            cues
          </label>
          {conduct && (
            <button
              className="secondary sheet-conduct"
              title="Start with Follow score enabled"
              onClick={conduct}
            >
              <Wand size={16} /> Conduct
            </button>
          )}
        </div>
        {failed && <small role="alert">Audio unavailable. Check your browser’s sound settings.</small>}
      </div>
      <article className="sheet-page" ref={page}>
        <div className="sheet-title">
          <div>{lesson ? 'Lesson excerpt · ' + lesson.title : piece.movement}</div>
          <h2>{piece.title}</h2>
          <p>{piece.composer}</p>
        </div>
        <div className="sheet-meta">
          <strong>
            {piece.key} · {piece.meter}/4 · {bpm} BPM
          </strong>
          <span>Melody · {bars} bars</span>
        </div>
        {Array.from({ length: Math.ceil(bars / perLine) }, (_, index) => {
          const start = index * lineBeats
          const count = Math.min(perLine, bars - index * perLine)
          const mark = cues[Math.floor((index * perLine) / 4)]
          const dynamic = mark?.dynamic as keyof typeof dynamics
          return (
            <section className="sheet-line" key={start} data-system={index}>
              {annotate && mark && (index * perLine) % 4 === 0 && (
                <div className="sheet-mark">
                  <b title={dynamics[dynamic]}>{dynamic}</b>
                  <span>{mark.cue}</span>
                </div>
              )}
              <div style={{ width: ((84 + count * 218) / (84 + perLine * 218)) * 100 + '%' }}>
                <Staff
                  piece={piece}
                  start={start}
                  bars={count}
                  end={end}
                  names={prefs.noteNames}
                  active={!printing && index === row ? beat : undefined}
                />
              </div>
            </section>
          )
        })}
        {annotate && (
          <footer>
            <strong>Astra · Rehearsal suggestions</strong>
            <div>
              Mark each beat, even through rests. Use your left hand or the dynamics control to shape volume.
            </div>
            <div className="sheet-key">
              {Object.entries(dynamics).map(([symbol, text]) => (
                <span key={symbol}>
                  <b>{symbol}</b> {text}
                </span>
              ))}
            </div>
          </footer>
        )}
      </article>
    </Modal>,
    document.body,
  )
}
