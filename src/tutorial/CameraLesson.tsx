import { useEffect, useRef, useState } from 'react'
import { Camera, CameraOff, Check, ChevronDown, Play, Square } from 'lucide-react'
import { drawHand } from '../Guide'
import { arrows } from '../engine'
import { CameraConductor, type Direction, type TrackingFrame } from '../vision'
import './camera.css'

type Props = {
  onComplete: () => void
  onCue: (dir: Direction, volume: number) => void
  onEnableAudio: () => void
}
type Tracking = Pick<TrackingFrame, 'source' | 'hold'> & { level: number | null }
const idle: Tracking = { source: null, hold: false, level: null }
const demo = [0.23, 0.44, 0.7, 0.91, 0.61, 0.34, null, null, 0.54] as const

function hint(status: 'off' | 'starting' | 'on', tracking: Tracking, beat: number | null) {
  if (status === 'starting') return 'Allow the camera and wait for tracking…'
  if (status === 'on') {
    if (tracking.hold) return 'Fist held · Open your hand to cue'
    if (!tracking.source) return 'Raise your right palm'
    if (tracking.source === 'arm') return 'Arm tracked · Show your palm for fist control'
    return tracking.level === null ? 'Hand tracked · Raise your left palm too' : 'Both hands tracked'
  }
  if (beat === null) return 'Mirror view · Match the pose'
  if (beat < 0) return 'Demo · Get ready'
  if (demo[beat] === null) return 'Demo · Hold the beat'
  if (beat < 4) return 'Demo · Growing louder'
  return beat < 6 ? 'Demo · Getting softer' : 'Demo · Cue again'
}

// The illustrated player faces a mirror, so the beat hand is on the viewer’s right.
function MirrorPose({ beat }: { beat: number | null }) {
  const holding = beat != null && beat >= 0 && demo[beat] === null
  const playing = beat !== null && !holding
  // The wrist and the sleeve meet at y=172. Shorten the projected forearm as
  // the hand swings forward, keeping the elbow anchored at y=288.
  const level = beat === null ? 0.46 : (demo[beat + 1] ?? demo[beat] ?? 0.34)
  const drop = (0.64 - level) * 146
  return (
    <svg
      viewBox="0 0 480 360"
      className="cam-pose"
      role="img"
      aria-label="Mirrored conductor with bent elbows, an open left palm for volume and a right hand for marking beats."
    >
      <defs>
        <linearGradient id="cam-coat" x2=".8" y2="1">
          <stop stopColor="#565059" />
          <stop offset=".6" stopColor="#272730" />
          <stop offset="1" stopColor="#16161b" />
        </linearGradient>
        <linearGradient id="cam-skin" x2=".35" y2="1">
          <stop stopColor="#edc391" />
          <stop offset=".67" stopColor="#cf895e" />
          <stop offset="1" stopColor="#9c5344" />
        </linearGradient>
        <g id="cam-palm">
          <path
            fill="url(#cam-skin)"
            stroke="#f1c8a1"
            d="M368 181 Q369 171 361 162 L348 144 Q346 137 352 138 L365 149 L359 117 Q359 110 365 113 L374 139 L372 107 Q375 100 379 105 L382 138 L385 109 Q389 103 392 110 L390 140 L397 121 Q401 117 403 123 L398 157 Q397 163 391 172 L391 181Z"
          />
          <path
            fill="none"
            stroke="#964f3c"
            strokeLinecap="round"
            opacity=".65"
            d="M365 149 Q376 153 376 167 M376 144 Q384 140 393 145"
          />
        </g>
        <g id="cam-sleeve">
          <path fill="#eee3cf" d="M364 173H395L397 194H362Z" />
          <path
            fill="url(#cam-coat)"
            stroke="currentColor"
            d="M361 184L397 182Q409 268 398 293 Q386 317 360 299 Q349 277 361 184Z"
          />
          <path fill="#bbb2a9" opacity=".15" d="M365 188L372 188 L360 275Z M397 270L365 282 L358 291Z" />
          <circle cx="392" cy="197" r="2.5" fill="currentColor" />
          <circle cx="393" cy="206" r="2.5" fill="currentColor" />
        </g>
        <g id="cam-shoulder">
          <path
            fill="url(#cam-coat)"
            stroke="#908778"
            d="M239 360L158 360 155 254Q146 297 110 303 Q73 308 80 271L125 188Q130 174 148 169L212 148Z"
          />
          <path fill="#191920" d="M151 210L111 284L157 248L162 326Z" />
        </g>
      </defs>
      <g fill="none" stroke="#dfc087" opacity=".15">
        <circle cx="240" cy="206" r="160" />
        <circle cx="240" cy="206" r="170" />
        <path strokeDasharray="2 8" d="M28 176H452M28 282H452" />
      </g>
      <use href="#cam-shoulder" />
      <use href="#cam-shoulder" transform="translate(480 0) scale(-1 1)" />
      <path fill="#23232b" d="M168 174L240 141 312 174 290 360H187Z" />
      <path fill="#9e5944" d="M218 113H262V164L240 180L218 164Z" />
      <path fill="#f6e8d4" d="M218 147L240 169L262 147L276 158L240 299L204 158Z" />
      <path
        fill="#49434a"
        stroke="#94816a"
        d="M203 151L171 185L194 191L178 207L240 318L302 207L286 191L309 185L277 151L240 290Z"
      />
      <path fill="#19191e" d="M220 161L240 167L260 161L260 181L240 174L220 181Z" />
      <path fill="#ecdbbd" d="M274 250L292 240L308 245L308 249Z" />
      <path
        fill="url(#cam-skin)"
        stroke="#f7c693"
        d="M204 92 Q195 86 200 108L208 115L214 133Q240 160 266 133L272 115L280 108 Q285 88 276 92L274 66 Q241 40 206 65Z"
      />
      <path
        fill="#292127"
        stroke="#bc8554"
        d="M204 101C190 78 190 55 204 54 Q197 43 214 43 C235 20 273 37 277 55 Q292 71 274 99 L268 73 Q259 70 251 60 Q232 76 211 69Z"
      />
      <path
        fill="none"
        stroke="#996d4f"
        d="M201 61 Q229 67 249 46 M217 48Q239 30 261 48 M271 51Q284 63 278 76"
      />
      <path
        fill="none"
        stroke="#543534"
        strokeLinecap="round"
        d="M215 89Q223 85 233 89 M247 89Q256 85 265 89 M218 96Q224 94 230 96 M250 96Q256 94 262 96 M240 97L236 111L242 112 M231 122Q240 126 249 122"
      />
      <g fill="#32252a">
        <circle cx="225" cy="97" r="2" />
        <circle cx="255" cy="97" r="2" />
      </g>

      <g transform="translate(480 0) scale(-1 1)" color="#97d7c1">
        <g className="cam-lift" style={{ transform: 'translateY(' + drop + 'px)' }}>
          <use href="#cam-palm" />
          <circle cx="381" cy="152" r="6" fill="currentColor" stroke="#224439" />
        </g>
        <use
          href="#cam-sleeve"
          className="cam-lift"
          style={{ transform: 'scaleY(' + (1 - drop / 116) + ')' }}
        />
      </g>
      <g key={beat} color="#edc288" className={playing ? 'cam-beating' : ''}>
        <g className="cam-stroke">
          {holding ? (
            <path
              fill="url(#cam-skin)"
              stroke="#ffdaaa"
              d="M368 181L365 167Q350 151 362 142L364 132Q370 126 375 131Q381 125 385 130Q392 128 394 134Q405 135 401 148L399 161 391 173V181Z M362 142L384 141 Q385 151 371 152 M375 131V141 M385 130V141 M394 134V144"
            />
          ) : (
            <use href="#cam-palm" />
          )}
          <circle cx="381" cy="152" r="6" fill="currentColor" stroke="#674622" />
        </g>
        <use href="#cam-sleeve" className="cam-baton-arm" />
      </g>
      <g strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path stroke="#97d7c1" d="M40 131V210 M31 140L40 131 49 140 M31 201L40 210 49 201" />
        <path stroke="#edc288" d="M440 119V210 M429 199L440 210 451 199" />
      </g>
      <g fill="#97d7c1" fontFamily="var(--display)" fontSize="28" textAnchor="middle" fontStyle="italic">
        <text x="40" y="116">
          f
        </text>
        <text x="40" y="238">
          p
        </text>
      </g>
    </svg>
  )
}

const steps = [
  [
    'Right hand · Beat',
    'Drop your palm a hand’s width. Rebound on the beat. The game scores when you turn or stop and which way you moved.',
  ],
  [
    'Left hand · Dynamics',
    'Raise your left palm for louder notes, lower it for softer ones. This shapes every performance and affects your score in Lead a crescendo.',
  ],
  [
    'Right fist · Hold',
    'Close your right hand to withhold cues. Concert mode waits. In Guided practice the music continues, so you can miss beats. Open your palm to cue again.',
  ],
]

export default function CameraLesson({ onComplete, onCue, onEnableAudio }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const cam = useRef<CameraConductor | null>(null)
  const [status, setStatus] = useState<'off' | 'starting' | 'on'>('off')
  const [error, setError] = useState('')
  const [demoBeat, setDemoBeat] = useState<number | null>(null)
  const [watched, setWatched] = useState(false)
  const [checks, setChecks] = useState([false, false, false])
  const [tracking, setTracking] = useState<Tracking>(idle)
  const [lastCue, setLastCue] = useState<{ count: number; dir: Direction; level: number } | null>(null)
  const callbacks = useRef({ onCue, onComplete })
  useEffect(() => {
    callbacks.current = { onCue, onComplete }
  }, [onCue, onComplete])

  function stop() {
    cam.current?.stop()
    cam.current = null
    setStatus('off')
    setDemoBeat(null)
    setTracking(idle)
    setLastCue(null)
  }
  useEffect(() => {
    const hidden = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hidden)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      cam.current?.stop()
      cam.current = null
    }
  }, [])
  useEffect(() => {
    if (demoBeat === null) return
    const timer = setTimeout(() => {
      const next = demoBeat + 1
      const gain = demo[next]
      if (next === demo.length) {
        setDemoBeat(null)
        setWatched(true)
        callbacks.current.onComplete()
      } else {
        if (gain != null) callbacks.current.onCue('down', gain)
        setDemoBeat(next)
      }
    }, 810)
    return () => clearTimeout(timer)
  }, [demoBeat])

  async function enable() {
    if (cam.current || !video.current) return
    onEnableAudio()
    setError('')
    setDemoBeat(null)
    setStatus('starting')
    const done = [...checks]
    const mark = (i: number) => {
      if (done[i]) return
      done[i] = true
      setChecks([...done])
      if (done.every(Boolean)) callbacks.current.onComplete()
    }
    let dynamics: number | null = null
    let firstLevel: number | null = null
    let count = 0
    let updated = 0
    const failed = (message: string) => {
      if (cam.current !== device) return
      stop()
      setError(message)
    }
    const device = new CameraConductor({
      onFrame(frame) {
        if (cam.current !== device) return
        if (overlay.current) drawHand(overlay.current, frame)
        dynamics = frame.dynamics
        if (dynamics === null) firstLevel = null
        else {
          firstLevel ??= dynamics
          if (Math.abs(dynamics - firstLevel) >= 0.18) mark(1)
        }
        if (frame.hold) mark(2)
        const now = performance.now()
        if (now - updated >= 80) {
          updated = now
          const level = dynamics === null ? null : Math.round(dynamics * 100)
          setTracking((prev) =>
            prev.source === frame.source && prev.hold === frame.hold && prev.level === level
              ? prev
              : { source: frame.source, hold: frame.hold, level },
          )
        }
      },
      onBeat(_, dir, strength) {
        if (cam.current !== device) return
        const level = dynamics ?? 0.33 + strength * 0.64
        setLastCue({ dir, level: Math.round(level * 100), count: ++count })
        if (dir === 'down') mark(0)
        callbacks.current.onCue(dir, level)
      },
      onError: failed,
    })
    cam.current = device
    try {
      await device.start(video.current)
      if (cam.current === device) setStatus('on')
    } catch (e) {
      failed(e instanceof Error ? e.message : 'Camera unavailable. You can still play the demo.')
    }
  }

  const live = status === 'on'
  const preview = demoBeat !== null
  const hold = live ? tracking.hold : preview && demo[demoBeat] === null
  const demoLevel = preview ? demo[demoBeat] : null
  const gain = demoLevel != null ? Math.round(demoLevel * 100) : tracking.level
  const direction = live && tracking.source ? lastCue?.dir : demoLevel != null ? 'down' : null

  return (
    <section className="cam-lesson" aria-label="Webcam practice">
      <div className="cam-practice">
        <div className="cam-monitor">
          {!live && <MirrorPose beat={demoBeat} />}
          <video ref={video} hidden={!live} playsInline muted aria-label="Mirrored webcam preview" />
          <canvas ref={overlay} hidden={!live} width="640" height="480" aria-hidden />
          <div className="cam-legend">
            <span>Left · {gain === null ? (live ? 'Out of view' : 'Dynamics') : gain + '%'}</span>
            <span>Right · {hold ? 'Hold' : direction ? arrows[direction] + ' ' + direction : 'Beat'}</span>
          </div>
          <div className="cam-hint" role="status">
            {watched && status === 'off' && !preview
              ? 'Demo complete · Try your own gestures'
              : hint(status, tracking, demoBeat)}
          </div>
        </div>
        {live && (
          <div className="cam-last">
            {lastCue ? (
              <>
                Cue {lastCue.count} · {arrows[lastCue.dir]} {lastCue.dir} · {lastCue.level}% dynamics
              </>
            ) : (
              'Give a downbeat to hear the orchestra.'
            )}
          </div>
        )}
        <div className="cam-actions">
          {status === 'off' ? (
            <>
              <button className="secondary" onClick={enable}>
                <Camera size={17} />
                Enable webcam
              </button>
              <button
                className="link"
                onClick={() => {
                  if (preview) stop()
                  else {
                    setError('')
                    setWatched(false)
                    onEnableAudio()
                    setDemoBeat(-1)
                  }
                }}
              >
                {preview ? <Square size={14} /> : <Play size={15} />}
                {preview ? 'Stop demo' : 'Play demo'}
              </button>
            </>
          ) : (
            <button className="secondary" onClick={stop}>
              <CameraOff size={17} />
              {live ? 'Stop webcam' : 'Cancel'}
            </button>
          )}
        </div>
        {error && (
          <p className="cam-error" role="alert">
            {error}
          </p>
        )}
        <small>
          Enable the webcam to check off your gestures.
          <br />
          Video stays on your device. No microphone needed.
        </small>
      </div>
      <div className="cam-instructions">
        <p>
          Webcam tracks both hands. Face the light, bend your arms and keep both elbows in view. Relax your
          shoulders and hold your hands apart at chest height, open palms facing the camera.
        </p>
        <ol>
          {steps.map(([title, desc], i) => (
            <li key={title} className={checks[i] ? 'cam-done' : ''}>
              <span>{checks[i] ? <Check size={16} aria-label="Detected" /> : i + 1}</span>
              <div>
                <strong>{title}</strong>
                <p>{desc}</p>
              </div>
            </li>
          ))}
        </ol>
        <details>
          <summary>
            Using one hand or losing tracking?
            <ChevronDown size={16} />
          </summary>
          <p>
            With just your right hand, stronger strokes make louder notes. In the crescendo lesson, use the
            dynamics slider or W and S instead. If the palm disappears, a visible right shoulder, elbow and
            wrist can still cue beats.
          </p>
          <p>
            Step back and avoid crossing hands. In game setup, choose Enable webcam and allow camera access.
            Select Switch to manual to turn it off. Hiding the preview keeps tracking active.
          </p>
        </details>
      </div>
    </section>
  )
}
