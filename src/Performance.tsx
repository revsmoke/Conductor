import { createPortal } from 'react-dom'
import { lazy, Suspense, useEffect, useRef, useState, type PointerEvent } from 'react'
import {
  ArrowLeft,
  BookOpen,
  Camera,
  ChevronDown,
  Landmark,
  MousePointer2,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react'
import {
  ensemble,
  applySettings,
  clamp,
  halls,
  lessons,
  type Result,
  type Session,
  type Settings,
} from './model'
import { Halls, Modal, Preferences, Wand, type Patch } from './ui'
import { Game, four, three, volumeGoal, arrows } from './engine'
import { CameraConductor, type Direction, type Point, type TrackingFrame } from './vision'
import { SwipeInput, manualKey } from './controls'
import type { Topic } from './tutorial/Tutorial'
import { createStage, type Stage } from './stage'
import { Pattern, drawHand } from './Guide'
import { Capture } from './capture'
import Results from './Results'
import './performance.css'

const Tutorial = lazy(() => import('./tutorial/Tutorial'))

type Props = {
  session: Session
  prefs: Settings
  patch: Patch
  exit: () => void
  complete: (take: Result) => void
  change: (s: Session) => void
}
export default function Performance(props: Props) {
  return <Room key={props.session.piece.id + props.session.lesson?.id} {...props} />
}
function Room({ session, prefs, patch, exit, complete, change }: Props) {
  const { piece, lesson } = session
  const hall = halls[prefs.hall]
  const [view, setView] = useState<'setup' | 'playing' | 'paused' | 'end'>('setup')
  const [modal, setModal] = useState<'hall' | 'prefs' | null>(null)
  const [help, setHelp] = useState<Topic>()
  const [challenge, setChallenge] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [camera, setCamera] = useState<'off' | 'starting' | 'on'>('off')
  const [message, setMessage] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const [recording, setRecording] = useState<Blob>()
  const [result, setResult] = useState<Result>()
  const [, refresh] = useState(0)
  const video = useRef<HTMLVideoElement>(null)
  const mirror = useRef<HTMLCanvasElement>(null)
  const stageEl = useRef<HTMLCanvasElement>(null)
  const stage = useRef<Stage | null>(null)
  const cam = useRef<CameraConductor | null>(null)
  const frame = useRef<TrackingFrame | null>(null)
  const dot = useRef<HTMLDivElement>(null)
  const game = useRef<Game | null>(null)
  const recorder = useRef<Capture | null>(null)
  const generation = useRef(0)
  const pointer = useRef(new SwipeInput())
  const running = view === 'playing'
  const g = game.current
  const pattern: Direction[] = lesson?.id === 'pulse' ? ['down'] : piece.meter === 3 ? three : four
  const tempo = Math.round((lesson?.bpm ?? piece.bpm) * speed)
  const usingCam = camera !== 'off'
  useEffect(() => {
    const s = (stage.current = createStage(stageEl.current!, prefs.hall))
    return () => {
      s.dispose()
      stage.current = null
    }
  }, [prefs.hall])
  useEffect(
    () => () => {
      generation.current++
      cam.current?.stop()
      recorder.current?.stop()
      ensemble.stop()
    },
    [],
  )
  useEffect(() => {
    if (g) g.click = !!lesson || prefs.click
  }, [g, lesson, prefs.click])

  function disable() {
    cam.current?.stop()
    cam.current = null
    frame.current = null
    setCamera('off')
    setStatus('')
    setMessage('')
    if (dot.current) dot.current.hidden = true
  }
  async function enable() {
    if (usingCam) return
    setCamera('starting')
    setMessage('')
    setStatus('Starting camera…')
    const failed = (reason: string) => {
      if (cam.current !== device) return
      if (game.current?.active) pause()
      disable()
      setMessage(reason + ' Manual controls are available.')
    }
    let updated = 0
    const device = (cam.current = new CameraConductor({
      onFrame: (f) => {
        frame.current = f
        if (f.dynamics !== null && game.current) game.current.dynamics = f.dynamics
        if (mirror.current) drawHand(mirror.current, f)
        if (game.current?.active && dot.current) place(f.hand)
        if (performance.now() - updated > 160) {
          updated = performance.now()
          setStatus(
            f.hold
              ? 'Fist · Hold'
              : f.hand
                ? (f.source === 'palm' ? 'Hand' : 'Arm') + ' tracked · ' + Math.round(f.latency) + ' ms'
                : 'Raise your right hand',
          )
        }
      },
      onBeat: (time, dir, strength) => {
        const gameNow = game.current
        if (!gameNow || !gameNow.active || frame.current?.hold) return
        if (frame.current?.dynamics == null && lesson?.id !== 'swell')
          gameNow.dynamics = 0.33 + strength * 0.64
        gameNow.cue(dir, (performance.now() - time) / 1000)
      },
      onError: failed,
    }))
    try {
      await device.start(video.current!)
      if (cam.current === device) setCamera('on')
    } catch (e) {
      failed((e as Error).message)
    }
  }

  function place(pos: Point | null) {
    const el = dot.current
    if (!el) return
    el.hidden = !pos
    if (pos) el.style.transform = 'translate3d(' + pos.x * innerWidth + 'px,' + pos.y * innerHeight + 'px,0)'
  }
  function pause() {
    if (!game.current?.active) return
    game.current.pause()
    stage.current?.setPlaying(false)
    recorder.current?.enable(false)
    setView('paused')
  }
  async function begin(resume = false) {
    if (busy) return
    setBusy(true)
    const token = ++generation.current
    try {
      await ensemble.start()
      if (token !== generation.current) return
      applySettings(prefs)
      if (!resume) {
        recorder.current?.stop()
        const tap = (recorder.current = new Capture())
        await tap.connect(ensemble.output())
        if (token !== generation.current) {
          tap.stop()
          return
        }
        game.current = new Game(ensemble, piece, lesson, challenge, speed, prefs.click, (i) => {
          stage.current?.beat(i % piece.meter === 0 ? 1 : 0.67, ensemble.levels())
        })
        setResult(undefined)
        setRecording(undefined)
      }
      game.current!.start()
      stage.current?.setPlaying(true)
      pointer.current.active = false
      setView('playing')
      setMessage('')
    } catch {
      setMessage('Audio could not start. Check your browser sound settings and try again.')
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    if (!running || !g) return
    let id = 0,
      update = 0,
      recordingStarted = false
    function loop(t: number) {
      if (!g?.active) return
      g.tick()
      if (!g.counting && !recordingStarted) {
        recorder.current?.enable(true)
        recordingStarted = true
      }
      stage.current?.setDynamics(g.dynamics)
      stage.current?.setLevels(ensemble.levels())
      if (g.finished) {
        stage.current?.setPlaying(false)
        const result = g.result(prefs.hall)
        const token = generation.current
        void recorder.current
          ?.wav()
          .then((blob) => {
            if (token === generation.current) setRecording(blob)
          })
          .catch(() => {})
        setResult(result)
        complete(result)
        setView('end')
        disable()
        return
      }
      if (t - update > 30) {
        refresh((x) => x + 1)
        update = t
      }
      id = requestAnimationFrame(loop)
    }
    id = requestAnimationFrame(loop)
    const hidden = () => {
      if (document.hidden) pause()
    }
    document.addEventListener('visibilitychange', hidden)
    return () => {
      cancelAnimationFrame(id)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [running, g])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (modal || help) return
      if (e.key === 'Escape') {
        if (running) pause()
        else if (view === 'paused') void begin(true)
        else exit()
        return
      }
      if (!running || !g || e.metaKey || e.ctrlKey || e.altKey) return
      const name = e.key.toLowerCase()
      manualKey(
        e,
        (dir) => g.cue(dir),
        (step) => {
          g.dynamics = clamp(g.dynamics + step)
        },
      )
      if (name === 'p' && !e.repeat) pause()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  function draw(e: PointerEvent<HTMLDivElement>) {
    if (!g?.active || !e.isPrimary) return
    pointer.current.draw(e, place, (dir, delay) => g.cue(dir, delay))
  }
  function openTutorial(topic: Topic) {
    if (usingCam) {
      disable()
      setStatus('Camera off')
    }
    setHelp(topic)
  }
  function setup() {
    generation.current++
    ensemble.stop()
    game.current = null
    recorder.current?.stop()
    setView('setup')
  }
  const nav = (
    <div className="room-controls">
      {view === 'setup' && (
        <button className="link setup-help" onClick={() => openTutorial(usingCam ? 'webcam' : 'manual')}>
          <BookOpen size={16} /> Tutorial
        </button>
      )}
      <button
        className="icon"
        title={prefs.mute ? 'Unmute' : 'Mute'}
        aria-label={prefs.mute ? 'Unmute' : 'Mute'}
        onClick={() => patch({ mute: !prefs.mute, volume: prefs.volume || 0.75 })}
      >
        {prefs.mute ? <VolumeX /> : <Volume2 />}
      </button>
      {running ? (
        <button className="icon" title="Pause (Esc)" aria-label="Pause" onClick={pause}>
          <Pause fill="currentColor" />
        </button>
      ) : (
        <button className="icon" aria-label="Settings" onClick={() => setModal('prefs')}>
          <SlidersHorizontal />
        </button>
      )}
    </div>
  )
  return (
    <main className={'room ' + view}>
      <canvas className="stage" ref={stageEl} aria-label={'Virtual ' + hall.name} />
      <div className="shade" />
      <div
        className={
          'camera-box ' + (usingCam && (view === 'setup' || (running && prefs.cameraView)) ? 'shown' : '')
        }
      >
        <div>
          <video muted playsInline ref={video} />
          <canvas ref={mirror} width="640" height="480" />
        </div>
        <span>
          <i className={frame.current?.hand ? 'live' : ''} />
          {status}
        </span>
      </div>
      {view === 'setup' && (
        <>
          <div className="room-nav">
            <button className="back" onClick={exit}>
              <ArrowLeft size={18} /> Back
            </button>
            {nav}
          </div>
          <div className="setup-layout">
            <section className="setup-copy">
              <span className="eyebrow">
                {lesson ? 'Academy · Lesson 0' + (lessons.indexOf(lesson) + 1) : piece.composer}
              </span>
              <h1>{lesson?.title ?? piece.title}</h1>
              <button className="change-hall" onClick={() => setModal('hall')}>
                <Landmark size={17} />
                {hall.name}
                <ChevronDown size={15} />
              </button>
              {lesson ? (
                <p className="lesson-info">{lesson.info}</p>
              ) : (
                <>
                  <div className="switcher">
                    <button className={!challenge ? 'on' : ''} onClick={() => setChallenge(false)}>
                      Guided practice
                    </button>
                    <button className={challenge ? 'on' : ''} onClick={() => setChallenge(true)}>
                      Concert mode
                    </button>
                  </div>
                  <p>
                    {challenge
                      ? 'Your gestures start each beat. Hold still to let the sound fade, then cue the orchestra back in.'
                      : 'Follow the pulse and match each arrow. The orchestra keeps playing and adjusts to your tempo.'}
                  </p>
                </>
              )}
              <div className="setup-row">
                <strong>Controls</strong>
                <div className="switcher">
                  <button className={usingCam ? 'on' : ''} onClick={enable}>
                    <Camera size={16} /> Webcam
                  </button>
                  <button className={!usingCam ? 'on' : ''} onClick={disable}>
                    <MousePointer2 size={15} />
                    Manual
                  </button>
                </div>
              </div>
              <p className="instruction">
                {usingCam
                  ? 'Keep both elbows in view. Your right hand (gold) gives beats. Lift your left hand (mint) for louder notes. Video stays on this device.'
                  : status === 'Camera off'
                    ? 'The tutorial stopped the camera. Choose Webcam to track your hands again or keep playing with manual controls.'
                    : 'Use the arrow keys, swipe across the stage or tap the arrows. Space marks a beat. W and S adjust dynamics.'}
              </p>
              {message && (
                <p className="problem" role="alert">
                  {message}
                </p>
              )}
              <label className="setup-row">
                <strong>Tempo · {tempo} BPM</strong>
                <select value={speed} onChange={(e) => setSpeed(+e.target.value)} aria-label="Starting tempo">
                  <option value="0.65">65% · Slow</option>
                  <option value="0.85">85% · Relaxed</option>
                  <option value="1">100% · Original</option>
                  <option value="1.15">115% · Fast</option>
                </select>
              </label>
              <button
                className="primary begin"
                disabled={busy || camera === 'starting'}
                onClick={() => void begin()}
              >
                <Wand />
                {busy
                  ? 'Preparing…'
                  : camera === 'starting'
                    ? 'Connecting…'
                    : lesson
                      ? 'Start lesson'
                      : challenge
                        ? 'Start concert'
                        : 'Begin practice'}
              </button>
            </section>
            <section className="demo">
              <Pattern pattern={pattern} speed={tempo} />
              <div className="pattern-text">
                {pattern.map((d) => (
                  <span key={d}>
                    {arrows[d]} {d}
                  </span>
                ))}
              </div>
              <small>
                {piece.meter}/4 · {lesson?.beats ?? piece.beats} beats
              </small>
            </section>
          </div>
        </>
      )}
      {running && g && (
        <>
          <div
            className="playing-surface"
            onPointerDown={draw}
            onPointerMove={draw}
            onPointerUp={draw}
            onPointerCancel={draw}
            aria-label="Swipe to conduct"
          />
          <div ref={dot} className="hand-dot" hidden />
          <div className="play-top">
            <div className="playing-title">
              <h3>{lesson?.title ?? piece.title}</h3>
              <small>{usingCam ? status : hall.name}</small>
            </div>
            <div className="scoreboard">
              <div>
                <b>{g.points.toLocaleString()}</b>
                <small>Score</small>
              </div>
              <div>
                <b>{g.accuracy}%</b>
                <small>Accuracy</small>
              </div>
              <div>
                <b>{g.streak}</b>
                <small>Streak</small>
              </div>
            </div>
            {nav}
          </div>
          {g.counting && (
            <div className="countdown">
              <b>{g.count || '•'}</b>
              <span>{g.count === piece.meter ? 'Next beat · Down' : 'Count in'}</span>
            </div>
          )}
          {prefs.guide && !g.counting && (
            <div className="pattern-panel">
              <Pattern pattern={pattern} speed={tempo} game={g} />
            </div>
          )}
          <div className="cue-panel">
            <div className="feedback">
              {g.counting
                ? (lesson?.goal ?? 'Get ready')
                : ensemble.now() < g.feedbackUntil
                  ? g.feedback
                  : frame.current?.hold
                    ? 'Hold'
                    : g.waiting
                      ? 'Cue the next beat'
                      : g.current >= g.length - 1
                        ? 'Finish'
                        : (lesson?.goal ?? 'Follow the pulse')}
            </div>
            <div className="cues">
              {Array.from({ length: g.meter }, (_, i) => {
                const dir = g.pattern[i % g.pattern.length]
                const active = i === g.target % g.meter
                const pulsing =
                  i === g.current % g.meter && ensemble.now() - (g.beats[g.current]?.time ?? 0) < 0.18
                return (
                  <button
                    key={i}
                    title={'Beat ' + (i + 1) + ' · ' + dir}
                    aria-label={'Beat ' + (i + 1) + ' ' + dir}
                    onPointerDown={(e) => {
                      e.preventDefault()
                      g.cue(dir)
                    }}
                    onClick={(e) => {
                      if (!e.detail) g.cue(dir)
                    }}
                    className={(active ? 'target ' : '') + (pulsing ? 'pulse' : '')}
                  >
                    <span>{arrows[dir]}</span>
                    <small>{i + 1}</small>
                  </button>
                )
              })}
            </div>
            <div className="beat-line">
              <div style={{ transform: 'scaleX(' + g.phase + ')' }} />
            </div>
            <small>
              Bar {Math.max(1, Math.floor(g.current / g.meter) + 1)} of {Math.ceil(g.length / g.meter)} ·{' '}
              {Math.round(g.bpm)} BPM
            </small>
          </div>
          <div className="expression">
            <span>
              Dynamics{' '}
              <i>{g.dynamics < 0.23 ? 'p' : g.dynamics < 0.48 ? 'mp' : g.dynamics < 0.73 ? 'mf' : 'f'}</i>
            </span>
            <div>
              {lesson?.id === 'swell' && <b style={{ left: volumeGoal(g.target) * 100 + '%' }} />}
              <input
                aria-label="Dynamics"
                type="range"
                min={0}
                max={100}
                value={g.dynamics * 100}
                onPointerUp={(e) => e.currentTarget.blur()}
                onChange={(e) => (g.dynamics = Number(e.target.value) / 100)}
              />
            </div>
          </div>
          <progress
            className="song-progress"
            aria-label="Excerpt progress"
            max={g.length}
            value={g.current + 1}
          />
        </>
      )}
      {view === 'paused' && (
        <div className="pause-card">
          <span className="eyebrow">Intermission</span>
          <h2>{piece.title}</h2>
          {message && <p className="problem">{message}</p>}
          <Preferences {...{ prefs, patch }} />
          <div className="actions">
            <button disabled={busy} className="primary" onClick={() => void begin(true)}>
              <Play size={16} /> Resume
            </button>
            <button className="secondary" onClick={() => void begin()}>
              <RotateCcw size={17} />
              Restart
            </button>
          </div>
          <div className="section-head">
            <button className="link" onClick={setup}>
              Change controls
            </button>
            <button className="link" onClick={exit}>
              Exit
            </button>
          </div>
        </div>
      )}
      {help &&
        createPortal(
          <Modal modalClass="tutorial-dialog" label="Tutorial" close={() => setHelp(undefined)}>
            <Suspense fallback={<p>Preparing the tutorial…</p>}>
              <Tutorial
                initial={help}
                close={() => setHelp(undefined)}
                muted={prefs.mute || !prefs.volume}
                unmute={() => patch({ mute: false, volume: prefs.volume || 0.75 })}
              />
            </Suspense>
          </Modal>,
          document.body,
        )}
      {view === 'end' && result && (
        <Results
          explain={() => openTutorial('score')}
          {...{ result, session, recording, exit, change, setup }}
        />
      )}
      {modal && (
        <Modal close={() => setModal(null)} label={modal === 'hall' ? 'Orchestra' : 'Settings'}>
          {modal === 'hall' ? (
            <Halls
              hall={prefs.hall}
              choose={(hall) => {
                patch({ hall })
                setModal(null)
              }}
            />
          ) : (
            <>
              <h2>Settings</h2>
              <Preferences {...{ prefs, patch }} />
            </>
          )}
        </Modal>
      )}
    </main>
  )
}
