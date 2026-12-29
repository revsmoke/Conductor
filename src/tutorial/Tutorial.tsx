import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Camera,
  Check,
  ChevronRight,
  CircleHelp,
  GraduationCap,
  Keyboard,
  ListMusic,
  Music2,
  Trophy,
} from 'lucide-react'
import { byId, ensemble, read, save } from '../model'
import { FirstBeats, Manual, type Play } from './FirstBeats'
import CameraLesson from './CameraLesson'
import Rehearsal from './Rehearsal'
import Scoring from './Scoring'
import './tutorial.css'

const chapters = [
  { id: 'basics', name: 'First beats', title: 'Give your first downbeat', icon: Music2 },
  { id: 'manual', name: 'Manual controls', title: 'Trace the beat pattern', icon: Keyboard },
  { id: 'webcam', name: 'Webcam', title: 'Conduct with both hands', icon: Camera },
  { id: 'rehearsal', name: 'Game modes', title: 'Lead a short rehearsal', icon: ListMusic },
  { id: 'score', name: 'Scoring', title: 'Read your score', icon: Trophy },
] as const
export type Topic = (typeof chapters)[number]['id']
type Props = {
  initial?: Topic
  close?: () => void
  startLesson?: () => void
  muted: boolean
  unmute: () => void
}

export default function Tutorial({ initial, close, startLesson, muted, unmute }: Props) {
  const find = () =>
    Math.max(
      0,
      chapters.findIndex((c) => c.id === (initial ?? location.hash.split('/')[1])),
    )
  const [step, setStep] = useState(find)
  const [done, setDone] = useState(() => read<string[]>('tutorial', []))
  const [audioError, setAudioError] = useState(false)
  const counter = useRef(0)
  const generation = useRef(0)
  const shell = useRef<HTMLDivElement>(null)
  const current = chapters[step]
  const next = chapters[step + 1]
  const complete = useCallback(() => {
    setDone((old) => (old.includes(current.id) ? old : [...old, current.id]))
  }, [current])
  useEffect(() => {
    save('tutorial', done)
  }, [done])
  useEffect(() => {
    if (initial) return
    const update = () => setStep(find())
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [initial])
  useEffect(() => {
    counter.current = 0
    setAudioError(false)
    const hidden = () => {
      if (document.hidden) ensemble.stop()
    }
    document.addEventListener('visibilitychange', hidden)
    return () => {
      generation.current++
      ensemble.stop()
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [step])

  const start = useCallback(async () => {
    const token = generation.current
    try {
      await ensemble.start()
      if (token !== generation.current) return false
      setAudioError(false)
      return true
    } catch {
      if (token === generation.current) setAudioError(true)
      return false
    }
  }, [])
  const play: Play = useCallback(
    (i, level, bpm = 76, piece = 'joy') => {
      void start().then((ok) => {
        if (ok) ensemble.playBeat(byId(piece), i, ensemble.now() + 0.008, bpm, level)
      })
    },
    [start],
  )
  function go(i: number) {
    if (i === step) return
    if (initial) {
      setStep(i)
      shell.current?.closest('dialog')?.scrollTo(0, 0)
    } else {
      location.hash = 'tutorial/' + chapters[i].id
      window.scrollTo(0, 0)
    }
    shell.current?.querySelector('h2')?.focus({ preventScroll: true })
  }
  return (
    <div ref={shell} className="tutorial">
      <aside>
        <div className="learn-head">
          <h1>Tutorial</h1>
          {close && (
            <button className="link" onClick={close}>
              <ArrowLeft size={15} /> Return
            </button>
          )}
        </div>
        <ol aria-label="Tutorial chapters">
          {chapters.map(({ id, name, icon: Icon }, i) => (
            <li key={id}>
              <button aria-current={step === i ? 'step' : undefined} onClick={() => go(i)}>
                <Icon size={18} />
                <span>{name}</span>
                {done.includes(id) ? (
                  <Check className="learn-check" aria-label="Practiced" size={16} />
                ) : (
                  <ChevronRight size={15} />
                )}
              </button>
            </li>
          ))}
        </ol>
        <div className="learn-note">
          <CircleHelp size={17} />
          <small>Try any chapter. Nothing here changes your XP or best scores.</small>
        </div>
      </aside>
      <section className="learn-sheet" aria-label={current.name}>
        <div className="learn-eyebrow eyebrow">
          Chapter 0{step + 1} / 0{chapters.length} <span /> {current.name}
        </div>
        <h2 tabIndex={-1}>{current.title}</h2>
        {muted && step < 4 && (
          <button className="link learn-unmute" onClick={unmute}>
            Sound is off · Unmute orchestra
          </button>
        )}
        {audioError && (
          <p role="alert">Audio could not start. Check your browser sound settings and try again.</p>
        )}
        {step === 0 && <FirstBeats play={play} onComplete={complete} />}
        {step === 1 && <Manual play={play} onComplete={complete} />}
        {step === 2 && (
          <CameraLesson
            onComplete={complete}
            onEnableAudio={() => {
              counter.current = 0
              void start()
            }}
            onCue={(_, volume) => play(counter.current++ % 8, volume)}
          />
        )}
        {step === 3 && <Rehearsal start={start} onComplete={complete} />}
        {step === 4 && <Scoring onComplete={complete} />}
        <footer className="learn-footer">
          {step > 0 ? (
            <button className="link" onClick={() => go(step - 1)}>
              <ArrowLeft size={16} /> Previous
            </button>
          ) : (
            <small>Practice only · No XP</small>
          )}
          {next ? (
            <button className="primary" onClick={() => go(step + 1)} aria-label={'Next · ' + next.name}>
              {next.name}
              <ArrowRight size={17} />
            </button>
          ) : (
            <button className="primary" onClick={close ?? startLesson}>
              <GraduationCap size={18} />
              {close ? 'Return to game' : 'Start first lesson'}
            </button>
          )}
        </footer>
      </section>
    </div>
  )
}
