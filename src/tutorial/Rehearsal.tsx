import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Play,
  Pause,
  RotateCcw,
  SlidersHorizontal,
  ScanLine,
  ChevronRight,
  ChevronLeft,
  X,
} from 'lucide-react'
import { Game, four } from '../engine'
import { byId, clamp, ensemble } from '../model'
import type { Cue } from '../controls'
import { Pattern } from '../Guide'
import { CueButtons, Dynamics, Pad, useManual } from './Controls'

// Use the performance engine with a two-bar excerpt. No capture or history writer.
const excerpt = { ...byId('joy'), beats: 8 }
const tour = [
  [
    'tempo',
    'Tempo and click',
    'BPM means beats per minute. At 60 BPM you have a full second between beats. The metronome clicks on each beat. Even with it off, listen for the count-in before you enter.',
  ],
  [
    'path',
    'Pattern guide',
    'The dot shows the route of your hand. Each number marks a turn. On stage, swipe anywhere across the orchestra, or copy the path with your right hand on Webcam.',
  ],
  [
    'cue',
    'The next beat',
    'Gold shows the direction to aim for. The line under the arrows fills as the next beat approaches. Land your stroke as it reaches the end. A full-size progress strip tracks the entire piece.',
  ],
  [
    'level',
    'Shape a phrase',
    'The dynamics slider changes how firmly the players sound the next notes. Try moving from p (soft) to f (loud) over four beats. This gradual build is a crescendo. The speaker button mutes the mix without affecting points.',
  ],
  [
    'numbers',
    'Live feedback',
    'Score adds up your points. Accuracy measures the quality of your cues and Streak counts consecutive strong ones. In Scoring, try changing one cue to see all three respond.',
  ],
] as const
type Props = { start: () => Promise<boolean>; onComplete: () => void }
export default function Rehearsal({ start, onComplete }: Props) {
  const [tip, setTip] = useState<number | null>(null)
  const [concert, setConcert] = useState(false)
  const [speed, setSpeed] = useState(0.85)
  const [game, setGame] = useState<Game>()
  const [click, setClick] = useState(true)
  const [level, setLevel] = useState(0.64)
  const [starting, setStarting] = useState(false)
  const [, tick] = useState(0)
  const version = useRef(0)
  const running = game?.active
  const tempo = Math.round(game?.bpm ?? excerpt.bpm * speed)
  const pause = useCallback(() => {
    if (game?.active) {
      game.pause()
      tick((x) => x + 1)
    }
  }, [game])
  useEffect(() => {
    return () => {
      version.current++
      game?.pause()
    }
  }, [game])
  useEffect(() => {
    if (!game || !running) return
    let raf = 0,
      last = 0
    const draw = (now: number) => {
      game.tick()
      if (game.finished) {
        if (game.hits.length) onComplete()
        tick((x) => x + 1)
        return
      }
      if (now - last > 30) {
        last = now
        tick((x) => x + 1)
      }
      raf = requestAnimationFrame(draw)
    }
    const hide = () => {
      if (document.hidden) pause()
    }
    raf = requestAnimationFrame(draw)
    document.addEventListener('visibilitychange', hide)
    return () => {
      cancelAnimationFrame(raf)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [game, running, onComplete, pause])
  function reset() {
    version.current++
    setStarting(false)
    game?.pause()
    ensemble.stop()
    setGame(undefined)
  }
  async function begin() {
    setTip(null)
    const token = ++version.current
    setStarting(true)
    const ok = await start()
    if (token !== version.current) return
    setStarting(false)
    if (!ok) return
    const run =
      game && !game.finished ? game : new Game(ensemble, excerpt, undefined, concert, speed, click, () => {})
    run.dynamics = level
    run.start()
    setGame(run)
    tick((x) => x + 1)
  }
  function cue(dir: Cue, delay?: number) {
    if (!game?.active) return
    game.cue(dir, delay)
    tick((x) => x + 1)
  }
  function dynamics(value: number) {
    if (game) game.dynamics = value
    setLevel(value)
  }
  useManual(cue, (step) => dynamics(clamp(level + step)))
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!e.repeat && e.key.toLowerCase() === 'p' && game?.active) pause()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [game, pause])
  const feedback = !game
    ? 'Four clicks, then down on one'
    : game.finished
      ? game.hits.length
        ? game.hits.length + ' of 8 cued · ' + game.accuracy + '% accuracy'
        : 'No cues yet. Tap the gold arrow after four clicks.'
      : !running
        ? 'Paused'
        : game.counting
          ? 'Count in · ' + (game.count || 'Get ready')
          : ensemble.now() < game.feedbackUntil
            ? game.feedback
            : game.waiting
              ? 'Waiting for your cue'
              : game.current === 7
                ? 'Let it ring'
                : 'Follow the gold arrow'
  const index = game && !game.finished ? game.target % 4 : 0
  return (
    <>
      <p className="learn-intro">
        Try two bars with manual controls. Count one bar of clicks, four here or three in a waltz. Cue down on
        the next beat. Both modes also work with Webcam when you start a piece.
      </p>
      <div className="learn-choices" role="group" aria-label="Rehearsal mode">
        {[false, true].map((c) => (
          <button
            key={String(c)}
            aria-pressed={concert === c}
            onClick={() => {
              if (c !== concert) {
                reset()
                setConcert(c)
              }
            }}
          >
            {c ? 'Concert mode' : 'Guided practice'}
          </button>
        ))}
      </div>
      <p className="learn-explain">
        {concert
          ? 'Every cue starts a beat. Stop after beat two and listen as the sound fades. Cue again to continue. The players follow your pace, but long gaps can cost timing points.'
          : 'Let one beat pass. The orchestra keeps playing and marks a miss. Rejoin on the next gold arrow. Gradually shorten the gaps to lead a faster tempo.'}
      </p>
      <div className="learn-rehearsal" data-tip={tip === null ? undefined : tour[tip][0]}>
        {tip !== null && (
          <div className="learn-tip">
            <div className="learn-row">
              <strong>
                {tip + 1} / {tour.length} · {tour[tip][1]}
              </strong>
              <div>
                <button aria-label="Previous control" disabled={!tip} onClick={() => setTip(tip - 1)}>
                  <ChevronLeft size={19} />
                </button>
                <button
                  aria-label="Next control"
                  disabled={tip === tour.length - 1}
                  onClick={() => setTip(tip + 1)}
                >
                  <ChevronRight size={19} />
                </button>
                <button aria-label="Dismiss control tip" onClick={() => setTip(null)}>
                  <X size={17} />
                </button>
              </div>
            </div>
            <p aria-live="polite">{tour[tip][2]}</p>
          </div>
        )}
        <div className="learn-config">
          <label>
            Starting tempo
            <select
              value={speed}
              onChange={(e) => {
                reset()
                setSpeed(Number(e.target.value))
                e.target.blur()
              }}
            >
              <option value="0.65">65% · Slow</option>
              <option value="0.85">85% · Relaxed</option>
              <option value="1">100% · Original</option>
              <option value="1.15">115% · Fast</option>
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={click}
              onChange={(e) => {
                setClick(e.target.checked)
                if (game) game.click = e.target.checked
                e.target.blur()
              }}
            />{' '}
            Metronome
          </label>
        </div>
        <div className="learn-mix">
          <div className="learn-numbers">
            <div>
              <b>{game?.points ?? 0}</b>
              <small>Score</small>
            </div>
            <div>
              <b>{game?.accuracy ?? 0}%</b>
              <small>Accuracy</small>
            </div>
            <div>
              <b>{game?.streak ?? 0}</b>
              <small>Streak</small>
            </div>
          </div>
          <div className="learn-console">
            <Pad cue={cue}>
              <Pattern pattern={four} game={running && !game.counting ? game : undefined} speed={tempo} />
              <small>Swipe or drag here</small>
            </Pad>
            <div>
              <p className="learn-call">{feedback}</p>
              <CueButtons
                pattern={four}
                active={game?.finished ? -1 : index}
                cue={cue}
                disabled={!running || game?.counting}
              />
              <div className="learn-clock">
                <i style={{ transform: 'scaleX(' + (running && !game?.counting ? game?.phase : 0) + ')' }} />
              </div>
              <small>
                Bar {game && game.current >= 4 ? 2 : 1} of 2 · {tempo} BPM
              </small>
            </div>
            <Dynamics value={level} change={dynamics} />
          </div>
          <progress value={game ? game.current + 1 : 0} max="8" aria-label="Rehearsal progress" />
        </div>
        <div className="learn-transport">
          <button
            className="primary"
            disabled={starting}
            onClick={(e) => {
              e.currentTarget.blur()
              if (running) pause()
              else void begin()
            }}
          >
            {running ? <Pause size={16} /> : <Play size={16} />}
            {running
              ? 'Pause'
              : starting
                ? 'Preparing…'
                : game && !game.finished
                  ? 'Resume'
                  : game?.finished
                    ? 'Try again'
                    : 'Start rehearsal'}
          </button>
          <button className="link" onClick={reset}>
            <RotateCcw size={15} /> Reset
          </button>
          <button
            className="link learn-tour-link"
            aria-expanded={tip !== null}
            onClick={() => {
              pause()
              setTip(tip === null ? 0 : null)
              if (tip === null)
                requestAnimationFrame(() =>
                  document.querySelector('.learn-tip')?.scrollIntoView({ block: 'nearest' }),
                )
            }}
          >
            <ScanLine size={16} />
            {tip === null ? 'Tour the controls' : 'Close tour'}
          </button>
        </div>
      </div>
      <div className="learn-columns">
        <div>
          <h3>Read the stage</h3>
          <p>
            Land the gold arrow when the thin line fills. BPM is beats per minute. The bar count and bottom
            strip tell you how far through the music you are.
          </p>
          <p>
            Early or Late? Shift the end of your stroke. “Try left” means you hit the beat but moved the wrong
            way. During a performance use <kbd>P</kbd> or <kbd>Esc</kbd> to pause.
          </p>
        </div>
        <div>
          <h3>
            <SlidersHorizontal /> Set up a piece
          </h3>
          <p>
            In Repertoire, open a piece to listen or select Conduct. Bookmark favorites for the Saved filter.
            Select the orchestra name for a different mix and room sound. Start at 65% to give yourself more
            time. Switching mode or speed here resets this exercise.
          </p>
          <p>
            Settings control listening volume, the click, the dot guide and the camera mirror. Hiding the
            mirror leaves tracking on. Academy lessons keep a fixed tempo with the click on.
          </p>
        </div>
      </div>
    </>
  )
}
