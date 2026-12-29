import { useRef, useState } from 'react'
import { ArrowDown, Check, Hand, Keyboard, MousePointer2, RotateCcw } from 'lucide-react'
import { arrows, four, three } from '../engine'
import { clamp } from '../model'
import { Pattern } from '../Guide'
import { CueButtons, Dynamics, Pad, useManual } from './Controls'
import type { Cue } from '../controls'

export type Play = (index: number, volume: number, bpm?: number, piece?: string) => void
type Props = { play: Play; onComplete: () => void }

export function FirstBeats({ play, onComplete }: Props) {
  const [count, setCount] = useState(0)
  const [volume, setVolume] = useState(0.36)
  const [pace, setPace] = useState(0)
  const last = useRef(0)
  function cue() {
    const time = performance.now()
    const distance = time - last.current
    if (count && distance < 190) return
    const bpm = count && distance < 4000 ? Math.round(60000 / distance) : 0
    last.current = time
    setPace(bpm)
    play(count % 8, volume, clamp(bpm || 72, 45, 165))
    setCount(count + 1)
    if (count === 3) onComplete()
  }
  useManual(
    (dir) => {
      if (dir === 'down' || dir === 'tap') cue()
    },
    (step) => setVolume((v) => clamp(v + step)),
  )
  return (
    <>
      <p className="learn-intro">
        A conductor gets the players to come in together, keep time and shape a phrase. The notes are written.
        You decide when the orchestra enters and how strongly it plays.
      </p>
      <div className="learn-overture">
        <div className="learn-piece">
          <span className="eyebrow">Beethoven · Ode to Joy</span>
          <h3>
            {count === 0 ? 'The orchestra is waiting' : count < 4 ? 'Keep the pulse' : 'One bar at a time'}
          </h3>
          <p>
            {count === 0
              ? 'Tap four even beats. Hear the strings answer each cue.'
              : count < 4
                ? 'Keep the gaps between taps equal. Each tap plays the next beat.'
                : 'Now try a softer repeat. Lower Dynamics, then cue the players again.'}
          </p>
          <button className="primary" onClick={cue}>
            <ArrowDown size={18} /> {count === 0 ? 'Give a downbeat' : 'Cue next beat'}
          </button>
          <div className="learn-pulses" aria-label="Beats in the bar">
            {[1, 2, 3, 4].map((n) => (
              <span key={n} className={count && ((count - 1) % 4) + 1 === n ? 'now' : ''}>
                {n}
              </span>
            ))}
            <small aria-live="polite">{pace ? pace + ' BPM' : count ? 'Your tempo' : 'Tap or press ↓'}</small>
          </div>
        </div>
      </div>
      <div className="learn-columns">
        <div>
          <h3>Prepare, then land</h3>
          <p>
            Lift your hand so the players can see the beat coming. Bring it down and let your wrist rebound.
            The point where you turn is the beat. Beat one starts a group called a <strong>bar</strong>.
          </p>
        </div>
        <div>
          <Dynamics value={volume} change={setVolume} />
          <p>
            Raise the slider or press <kbd>W</kbd> for stronger notes. Lower it or press <kbd>S</kbd> to
            soften the next beat. Leave more time between cues for a slower tempo.
          </p>
        </div>
      </div>
    </>
  )
}

export function Manual({ play, onComplete }: Props) {
  const [meter, setMeter] = useState(4)
  const [index, setIndex] = useState(0)
  const [last, setLast] = useState<Cue>()
  const [correct, setCorrect] = useState(0)
  const pattern = meter === 4 ? four : three
  const expected = pattern[index % meter]
  const [strength, setStrength] = useState(0.65)
  function cue(dir: Cue) {
    setLast(dir)
    play(index % meter, strength, meter === 4 ? 76 : 84, meter === 4 ? 'joy' : 'danube')
    const next = dir === expected ? correct + 1 : 0
    setCorrect(next)
    setIndex((i) => i + 1)
    if (next === meter) onComplete()
  }
  useManual(cue, (step) => setStrength((v) => clamp(v + step)))
  const previous = pattern[(index + meter - 1) % meter]
  return (
    <>
      <p className="learn-intro">
        A repeating pattern tells the players where they are in the bar. Watch the dot turn at each number,
        then try it at your own pace. The last lift prepares your next downbeat.
      </p>
      <div className="learn-choices" aria-label="Choose a meter" role="group">
        {[4, 3].map((n) => (
          <button
            key={n}
            aria-pressed={meter === n}
            onClick={() => {
              setMeter(n)
              setIndex(0)
              setLast(undefined)
              setCorrect(0)
            }}
          >
            {n}/4 · {n === 4 ? 'Four beats' : 'Waltz'}
          </button>
        ))}
      </div>
      <div className="learn-manual">
        <Pad cue={cue}>
          <div className="learn-pad-title">
            <Hand size={15} /> Swipe on this pad
          </div>
          <Pattern pattern={pattern} speed={58} />
          <span>{pattern.map((d) => arrows[d] + ' ' + d).join('   ')}</span>
        </Pad>
        <div className="learn-attempt">
          <div className="learn-row">
            <span className="eyebrow">Your turn</span>
            <button
              className="link"
              onClick={() => {
                setIndex(0)
                setLast(undefined)
                setCorrect(0)
              }}
            >
              <RotateCcw size={14} /> Reset
            </button>
          </div>
          <h3>
            Beat {(index % meter) + 1} · {expected} {arrows[expected]}
          </h3>
          <CueButtons pattern={pattern} active={index % meter} cue={cue} />
          <p aria-live="polite">
            {!last ? (
              'Match the gold arrow. Try a full bar of correct directions.'
            ) : correct >= meter ? (
              <>
                <Check size={16} /> You matched a full pattern. Keep the same space between beats.
              </>
            ) : last === previous ? (
              'Matched ' + last + '. Keep going.'
            ) : last === 'tap' ? (
              'A tap gives the pulse only. For full credit, give a direction.'
            ) : (
              'You moved ' +
              last +
              '. Beat ' +
              (((index - 1) % meter) + 1) +
              ' asked for ' +
              previous +
              '. Watch the gold arrow.'
            )}
          </p>
          <Dynamics value={strength} change={setStrength} />
        </div>
      </div>
      <div className="learn-columns">
        <div>
          <h3>
            <Keyboard /> Keyboard
          </h3>
          <p>
            Press the matching arrow as each beat lands. <kbd>Space</kbd> marks time without a direction. In
            the first lesson, all four targets point down so you can focus on pulse.
          </p>
        </div>
        <div>
          <h3>
            <MousePointer2 /> Mouse or touch
          </h3>
          <p>
            Drag on the stage and turn or release on the beat. A plain tap acts like Space. Tap a numbered
            arrow to send its direction directly. Both methods work in Manual.
          </p>
        </div>
      </div>
    </>
  )
}
