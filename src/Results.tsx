import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, AudioLines, Download, RotateCcw, Sparkles } from 'lucide-react'
import { byId, grade, lessons, type Result, type Session } from './model'
import { packTake, readReview } from './coach'
import { exportMidi } from './audio'

function saveFile(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
function analyze(result: Result) {
  const { take, errors, correct, hits, accuracy } = result
  const offsets = errors.filter((n) => n !== 999)
  const avg = offsets.reduce((a, n) => a + n, 0) / Math.max(1, offsets.length)
  const volumes = take.map((t) => t.dynamics)
  if (!hits)
    return 'Give a clear downbeat just after the count-in. Try the first lesson to practice one motion at a time.'
  if (hits < take.length * 0.66)
    return (
      'You caught ' +
      hits +
      ' of ' +
      take.length +
      ' beats. Slow the starting tempo and finish each motion on the click.'
    )
  if (correct < hits * 0.6)
    return 'Follow the arrows to work on direction. Bring the hand down on beat one and lift into the next bar.'
  if (Math.abs(avg) > 45)
    return (
      'You landed about ' +
      Math.round(Math.abs(avg)) +
      ' ms ' +
      (avg > 0
        ? 'late. Begin the motion a little sooner so you arrive on the beat.'
        : 'early. Allow more time for your wrist to rebound before moving on.')
    )
  if (accuracy < 75)
    return 'Your tempo varied between beats. Keep the arc of each stroke small and let the metronome guide you.'
  if (Math.max(...volumes) - Math.min(...volumes) < 0.17)
    return 'Your pulse is steady. Try a crescendo by gradually raising your left hand or moving the dynamics slider.'
  return 'You shaped the volume while keeping a clear pulse. Try a faster tempo, or lead the ensemble in concert mode.'
}
type Props = {
  explain: () => void
  result: Result
  session: Session
  recording?: Blob
  exit: () => void
  change: (s: Session) => void
  setup: () => void
}
export default function Results({ explain, result, session, recording, exit, change, setup }: Props) {
  const { piece, lesson } = session
  const { accuracy, score, streak, xp, errors } = result
  const [url, setUrl] = useState('')
  const replay = useRef<HTMLAudioElement>(null)
  const upload = useRef<Promise<Blob> | undefined>(undefined)
  const request = useRef<AbortController | undefined>(undefined)
  const [enabled, setEnabled] = useState(false)
  const [review, setReview] = useState('')
  const [loading, setLoading] = useState(false)
  const [failure, setFailure] = useState(false)
  const passed = accuracy >= 65
  const next = lesson && lessons[lessons.indexOf(lesson) + 1]
  useEffect(() => {
    if (!recording) return
    const url = URL.createObjectURL(recording)
    setUrl(url)
    let mounted = true
    void fetch('/api/status')
      .then((r) => r.json())
      .then((r) => {
        if (!mounted || !r.astra) return
        upload.current = packTake(recording).catch(() => recording)
        setEnabled(true)
      })
      .catch(() => {})
    return () => {
      mounted = false
      request.current?.abort()
      upload.current = undefined
      URL.revokeObjectURL(url)
    }
  }, [recording])
  async function listen() {
    if (!recording || loading) return
    const abort = (request.current = new AbortController())
    setLoading(true)
    setReview('')
    const timeout = window.setTimeout(() => abort.abort(), 55000)
    const started = performance.now()
    let first = true
    setFailure(false)
    const q = new URLSearchParams({
      piece: piece.id,
      accuracy: String(accuracy),
      hits: String(result.hits),
      beats: String(result.take.length),
    })
    try {
      const payload = (await upload.current) ?? recording
      const headers = new Headers({ Accept: 'application/x-ndjson' })
      if (payload !== recording) headers.set('X-Podium-Pack', 'delta2-v1')
      const r = await fetch('/api/listen?' + q, {
        method: 'POST',
        body: payload,
        headers,
        signal: abort.signal,
      })
      await readReview(r, (text) => {
        if (first && text.trim().split(/\s+/).length >= 3) {
          first = false
          performance.measure('podium.astra.first-words', { start: started })
        }
        setReview(text)
      })
      performance.measure('podium.astra.complete', { start: started })
    } catch {
      setFailure(true)
    } finally {
      clearTimeout(timeout)
      setLoading(false)
    }
  }
  return (
    <section className="results">
      <div className="eyebrow">
        {lesson ? (passed ? 'Lesson passed' : 'Lesson complete') : 'Performance complete'} · +{xp} XP
      </div>
      <h1>{lesson?.title ?? piece.title}</h1>
      <div className="result-numbers">
        <div className="grade">{grade(accuracy)}</div>
        <div>
          <b>{accuracy}%</b>
          <small>Accuracy</small>
        </div>
        <div>
          <b>{score.toLocaleString()}</b>
          <small>Score</small>
        </div>
        <div>
          <b>{streak}</b>
          <small>Best streak</small>
        </div>
      </div>
      <div
        className="timing-chart"
        aria-label="Beat timing in milliseconds, early below and late above the line"
      >
        {errors.map((e, i) => (
          <i
            key={i}
            className={e === 999 ? 'missed' : ''}
            title={'Beat ' + (i + 1) + ' · ' + (e === 999 ? 'missed' : e + ' ms')}
            style={{
              transform: 'translateY(' + (e === 999 ? 0 : -Math.min(22, Math.max(-22, e * 0.12))) + 'px)',
            }}
          />
        ))}
      </div>
      <div className="chart-labels">
        <small>Early ↓ &nbsp; Late ↑</small>
        <small>
          {result.hits} / {errors.length} beats
        </small>
      </div>
      <button
        className="link explain-score"
        onClick={() => {
          replay.current?.pause()
          explain()
        }}
      >
        How scoring works
      </button>
      <p>{analyze(result)}</p>
      {url && (
        <audio ref={replay} src={url} controls preload="metadata" aria-label="Replay your performance" />
      )}
      <div className="downloads">
        <button
          className="link"
          onClick={() => saveFile(exportMidi(piece, result.take), 'the-podium-' + piece.id + '.mid')}
        >
          <Download size={15} />
          MIDI
        </button>
        {recording && (
          <button className="link" onClick={() => saveFile(recording, 'the-podium-' + piece.id + '.wav')}>
            <Download size={15} />
            Audio
          </button>
        )}
      </div>
      {enabled && recording && (
        <div className="listening" aria-busy={loading} aria-live="polite">
          {review ? (
            <>
              <div className="eyebrow">
                <Sparkles size={16} />
                Astra’s notes
              </div>
              <p>{review}</p>
              {failure && (
                <>
                  <small>Review interrupted. Only part of the feedback arrived.</small>
                  <button className="link" onClick={listen}>
                    Ask Astra again
                  </button>
                </>
              )}
            </>
          ) : (
            <>
              <button className="link" disabled={loading} onClick={listen}>
                <AudioLines size={18} />
                {loading ? 'Astra is listening…' : 'Ask Astra to listen'}
              </button>
              <small>
                {failure
                  ? 'The listening service is unavailable. You can still replay and export your take.'
                  : 'Sends the orchestra mix and score to OpenAI for coaching. Your camera stays local.'}
              </small>
            </>
          )}
        </div>
      )}
      <div className="actions">
        <button className="secondary" onClick={exit}>
          <ArrowLeft size={16} />
          Exit
        </button>
        <button className={next && passed ? 'secondary' : 'primary'} onClick={setup}>
          <RotateCcw size={16} />
          Try again
        </button>
        {passed && next && (
          <button className="primary" onClick={() => change({ piece: byId(next.piece), lesson: next })}>
            Next lesson <ArrowRight size={16} />
          </button>
        )}
      </div>
    </section>
  )
}
