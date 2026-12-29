import { createPortal } from 'react-dom'
import { lazy, Suspense, useEffect, useRef, useState, type PointerEvent } from 'react'
import {
  ArrowLeft,
  BookOpen,
  Camera,
  ChevronDown,
  Landmark,
  MousePointer2,
  ShieldCheck,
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
import { CameraConductor, prewarmCamera, type Direction, type Point, type TrackingFrame } from './vision'
import { SwipeInput, manualKey } from './controls'
import type { Topic } from './tutorial/Tutorial'
import type { Stage } from './stage'
import { Pattern, drawHand } from './Guide'
import { Capture } from './capture'
import Results from './Results'
import './performance.css'

const Tutorial = lazy(() => import('./tutorial/Tutorial'))
const SheetMusic = lazy(() => import('./sheet/SheetMusic'))
const LiveScore = lazy(() => import('./sheet/LiveScore'))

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
  const [modal, setModal] = useState<'hall' | 'prefs' | 'sheet' | null>(null)
  const [help, setHelp] = useState<Topic>()
  const [challenge, setChallenge] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [camera, setCamera] = useState<'off' | 'starting' | 'on'>('off')
  const [manual, setManual] = useState(false)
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
  const beatLine = useRef<HTMLDivElement>(null)
  const drawPreview = useRef(true)
  drawPreview.current = view === 'setup' || (view === 'playing' && prefs.cameraView)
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
    let cancelled = false
    void import('./stage')
      .then(({ createStage }) => {
        if (cancelled || !stageEl.current) return
        const s = (stage.current = createStage(stageEl.current, prefs.hall))
        if (game.current?.active) s.setPlaying(true)
      })
      .catch(() => {
        /* Keep the still hall if the renderer cannot load. */
      })
    return () => {
      cancelled = true
      stage.current?.dispose()
      stage.current = null
    }
  }, [prefs.hall])
  useEffect(() => {
    if (view === 'setup' && !usingCam && !manual && !help) return prewarmCamera()
  }, [view, usingCam, manual, help])
  useEffect(
    () => () => {
      generation.current++
      cam.current?.stop()
      recorder.current?.stop()
      recorder.current = null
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
    setManual(false)
    setCamera('starting')
    setMessage('')
    setStatus('Starting camera…')
    const failed = (reason: string) => {
      if (cam.current !== device) return
      if (game.current?.active) pause()
      disable()
      setManual(true)
      setMessage(reason)
    }
    const requested = performance.now()
    let tracked = false
    let updated = 0
    const device = (cam.current = new CameraConductor({
      onFrame: (f) => {
        frame.current = f
        if (!tracked && f.hand) {
          tracked = true
          performance.measure('podium.camera.first-hand', { start: requested })
        }
        if (f.dynamics !== null && game.current) game.current.dynamics = f.dynamics
        if (drawPreview.current && mirror.current) drawHand(mirror.current, f)
        if (game.current?.active && dot.current) place(f.hand)
        if (performance.now() - updated > 160) {
          updated = performance.now()
          setStatus(
            f.hold
              ? 'Fist · Hold'
              : f.hand
                ? (f.source === 'arm' ? 'Arm' : f.other ? 'Both hands' : 'Hand') +
                  ' tracked · ' +
                  Math.round(f.latency) +
                  ' ms processing'
                : 'Raise your right hand',
          )
        }
      },
      onBeat: (time, dir, strength) => {
        const gameNow = game.current
        if (!gameNow || !gameNow.active || frame.current?.hold) return
        if (frame.current?.dynamics == null && lesson?.id !== 'swell')
          gameNow.dynamics = 0.33 + strength * 0.64
        const received = performance.now()
        const before = gameNow.hits.length
        gameNow.cue(dir, (received - time) / 1000)
        if (gameNow.hits.length > before) {
          performance.measure('podium.camera.turn-to-cue', { start: time, end: received })
          if (gameNow.challenge) {
            const beat = gameNow.beats.at(-1)!
            performance.measure('podium.concert.turn-to-scheduled-beat', {
              start: time,
              end: Math.max(received, performance.now() + (beat.time - ensemble.now()) * 1000),
            })
          }
        }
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
        // The count-in supplies several beats of lead time for the recorder.
        // Neither the camera nor audio playback waits on worklet installation.
        void tap.connect(ensemble.output()).then(() => {
          if (recorder.current !== tap || !game.current) tap.stop()
          else if (game.current?.active && !game.current.counting) tap.enable(true)
        })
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
      previous = '',
      recordingStarted = false
    function loop() {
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
      if (beatLine.current) beatLine.current.style.transform = 'scaleX(' + g.phase + ')'
      // Continuous animation belongs on the compositor. React updates on
      // changes to visible cue, score, expression or feedback only.
      const now = ensemble.now()
      const state = [
        g.counting,
        g.count,
        g.current,
        g.target,
        g.points,
        g.streak,
        g.hits.length,
        g.accuracy,
        Math.round(g.dynamics * 100),
        g.waiting,
        g.feedback,
        now < g.feedbackUntil,
        now - (g.beats[g.current]?.time ?? 0) < 0.18,
      ].join('|')
      if (state !== previous) {
        refresh((x) => x + 1)
        previous = state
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
    if (!usingCam) setManual(false)
    recorder.current?.stop()
    setView('setup')
  }
  const nav = (
    <div className="room-controls">
      {running && (
        <button
          className="icon"
          aria-label={prefs.follow ? 'Hide score' : 'Show score'}
          title={prefs.follow ? 'Hide score' : 'Show score'}
          aria-pressed={prefs.follow}
          onClick={() => patch({ follow: !prefs.follow })}
        >
          <BookOpen />
        </button>
      )}
      {view === 'setup' && (
        <button className="link setup-help" onClick={() => openTutorial(manual ? 'manual' : 'webcam')}>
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
              <label className="setup-row">
                <strong>Tempo · {tempo} BPM</strong>
                <select value={speed} onChange={(e) => setSpeed(+e.target.value)} aria-label="Starting tempo">
                  <option value="0.65">65% · Slow</option>
                  <option value="0.85">85% · Relaxed</option>
                  <option value="1">100% · Original</option>
                  <option value="1.15">115% · Fast</option>
                </select>
              </label>
              <div className="score-setting">
                <button className="link" onClick={() => setModal('sheet')}>
                  <BookOpen size={17} /> Sheet music
                </button>
                <label>
                  <input
                    type="checkbox"
                    checked={prefs.follow}
                    onChange={(e) => patch({ follow: e.target.checked })}
                  />
                  Follow score
                </label>
              </div>
              <div className={'input-choice' + (usingCam ? ' camera-active' : '')}>
                {!usingCam && !manual ? (
                  <>
                    <h2>Conduct with your hands</h2>
                    <p className="instruction">
                      <span className="beat-color">Right hand</span> marks the beat.{' '}
                      <span className="level-color">Left hand</span> shapes the volume.
                    </p>
                    <div className="input-actions">
                      <button className="primary" onClick={enable}>
                        <Camera size={19} />
                        Enable webcam
                      </button>
                      <button
                        className="secondary"
                        title="Keyboard, mouse or touch"
                        aria-label="Manual"
                        onClick={() => setManual(true)}
                      >
                        <MousePointer2 size={16} />
                        Manual
                      </button>
                    </div>
                    <small>
                      <ShieldCheck size={15} /> Video stays on your device. No microphone.
                    </small>
                    <button className="link input-demo" onClick={() => openTutorial('webcam')}>
                      <BookOpen size={15} />
                      See the gestures
                    </button>
                  </>
                ) : (
                  <>
                    <div className="input-switch">
                      <strong>
                        {usingCam ? (
                          <>
                            <Camera size={18} /> Webcam
                          </>
                        ) : (
                          <>
                            <MousePointer2 size={16} /> Manual
                          </>
                        )}
                      </strong>
                      {usingCam ? (
                        <button
                          className="link"
                          onClick={() => {
                            disable()
                            setManual(true)
                          }}
                        >
                          {camera === 'starting' ? 'Cancel' : 'Switch to manual'}
                        </button>
                      ) : (
                        <button className="link" onClick={enable}>
                          <Camera size={16} />
                          Enable webcam
                        </button>
                      )}
                    </div>
                    <p className="instruction">
                      {usingCam ? (
                        <>
                          Hold your hands apart at chest height, palms forward. Cue with your{' '}
                          <span className="beat-color">right hand</span>. Lift your{' '}
                          <span className="level-color">left</span> to play louder.
                        </>
                      ) : (
                        'Use the arrow keys, swipe across the stage or tap the arrows. Space marks a beat. W and S adjust dynamics.'
                      )}
                    </p>
                    {message && (
                      <p className="problem" role="alert">
                        {message}
                      </p>
                    )}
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
                  </>
                )}
                {!manual && !usingCam && status === 'Camera off' && (
                  <small>Camera off. Enable it to resume tracking.</small>
                )}
              </div>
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
          {prefs.follow && (
            <Suspense fallback={null}>
              <LiveScore
                piece={piece}
                beat={g.current}
                end={g.length}
                names={prefs.noteNames}
                counting={g.counting}
              />
            </Suspense>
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
              <div ref={beatLine} />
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
            <button className="link" onClick={() => setModal('sheet')}>
              Sheet music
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
      {modal === 'sheet' ? (
        <Suspense fallback={null}>
          <SheetMusic {...{ piece, prefs, patch, lesson, tempo }} close={() => setModal(null)} />
        </Suspense>
      ) : (
        modal && (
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
        )
      )}
    </main>
  )
}
