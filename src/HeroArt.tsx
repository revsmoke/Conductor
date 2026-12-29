import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { preload } from 'react-dom'
import { Pause, Play } from 'lucide-react'
import { read, save } from './model'

const portraits = [
  ['joy', 'Golden concert hall', 'A silver-haired conductor in black tails'],
  ['joy-nocturne', 'Art Deco hall', 'A woman in emerald velvet framed by a bronze sunburst'],
  ['joy-crescent', 'Moonlit auditorium', 'A man in ivory beneath sweeping blue sails'],
  ['joy-canopy', 'Copper canopy', 'A woman in burgundy beneath copper panels'],
  ['joy-solstice', 'Stained glass hall', 'A bearded man lit by a stained glass rose window'],
  ['joy-velvet', 'Velvet opera house', 'A silver-haired woman facing the gilded boxes'],
]
const url = (i: number) => '/art/' + portraits[i][0] + '.webp'
const next = (i: number) => (i + 1) % portraits.length
const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData

function opening() {
  const i = read('nextPortrait', 0)
  return Number.isInteger(i) && portraits[i] ? i : 0
}

export default function HeroArt({ obscured, advance }: { obscured: boolean; advance: () => void }) {
  const [layers, setLayers] = useState(() => [opening()])
  const current = layers.at(-1)!
  const [pending, request] = useState<number | null>(current)
  const lastAttempt = useRef(current)
  const controls = useRef<HTMLDivElement>(null)
  const [paused, setPaused] = useState(() => read('pausePortraits', false))
  const [reduced, setReduced] = useState(motion.matches)
  const rotate = useEffectEvent(() => {
    request(next(lastAttempt.current))
    advance()
  })

  // Prioritize just this visit's image. Full-size paintings stay off the gameplay path.
  preload(url(current), { as: 'image', fetchPriority: 'high' })
  useEffect(() => save('nextPortrait', next(current)), [current])

  useEffect(() => {
    if (pending === null) return
    lastAttempt.current = pending
    let cancelled = false
    const image = new Image()
    image.src = url(pending)
    image.decode().then(
      () => {
        if (cancelled) return
        request(null)
        setLayers((old) => {
          const last = old.at(-1)!
          if (last === pending) return old
          return motion.matches ? [pending] : [last, pending]
        })
      },
      () => {
        // Fall back to the original on a failed opening image. During a
        // rotation keep the visible painting and skip the failed one.
        if (cancelled) return
        request(null)
        setLayers((old) => (old.at(-1) === pending ? [0] : old))
      },
    )
    return () => {
      cancelled = true
    }
  }, [pending])

  useEffect(() => {
    const update = () => setReduced(motion.matches)
    motion.addEventListener('change', update)
    return () => motion.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    if (obscured || reduced || paused || saveData || pending !== null) return
    let timer: number
    let visible = false
    function schedule() {
      clearTimeout(timer)
      if (visible && !document.hidden) timer = window.setTimeout(() => rotate(), 12000)
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      schedule()
    })
    observer.observe(controls.current!.closest('.hero')!)
    document.addEventListener('visibilitychange', schedule)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
      document.removeEventListener('visibilitychange', schedule)
    }
  }, [obscured, reduced, paused, pending])

  const label = paused ? 'Resume portrait rotation' : 'Pause portrait rotation'
  return (
    <>
      {layers.map((index, i) => (
        <div
          key={index}
          className={'hero-image' + (i ? ' entering' : '')}
          aria-hidden="true"
          style={{ backgroundImage: 'url(' + url(index) + ')' }}
          onAnimationEnd={() => setLayers([current])}
        />
      ))}
      <div className="portraits" role="group" aria-label="Concert portraits" ref={controls}>
        {portraits.map(([, title, description], index) => (
          <button
            key={title}
            aria-label={title + ' · ' + description}
            aria-pressed={current === index}
            title={title}
            onClick={() => request(index)}
          >
            <span />
          </button>
        ))}
        {!reduced && !saveData && (
          <button
            aria-label={label}
            title={paused ? 'Resume portraits and featured music' : 'Pause portraits and featured music'}
            onClick={() => {
              if (!paused) request(null)
              setPaused(!paused)
              save('pausePortraits', !paused)
            }}
          >
            {paused ? <Play size={13} fill="currentColor" /> : <Pause size={13} fill="currentColor" />}
          </button>
        )}
      </div>
    </>
  )
}
