import { useState } from 'react'
import { ChevronDown, RotateCcw } from 'lucide-react'
import { Game, arrows, volumeGoal } from '../engine'
import { byId, grade, lessons, type Lesson } from '../model'
import './scoring.css'

type Cue = 'match' | 'other' | 'tap' | 'miss'
type Edit = { cue: Cue; ms: number; volume: number }
const beatCount = 8
const timingLimit = (lesson: Lesson) => Math.floor((0.35 * 60000) / lesson.bpm / 5) * 5
const timingName = (ms: number) => (ms ? Math.abs(ms) + ' ms ' + (ms < 0 ? 'early' : 'late') : 'On time')
function example(lesson: Lesson): Edit[] {
  return Array.from({ length: beatCount }, (_, i) => ({
    cue: 'match',
    ms: i === beatCount - 1 ? timingLimit(lesson) : 0,
    volume: volumeGoal(i),
  }))
}

// Rehearse with a private clock and silent output. Using Game keeps the example
// faithful to the active lesson, including Space, dynamics and streak rules.
function rehearse(lesson: Lesson, edits: Edit[]) {
  let now = 0
  const silent = { now: () => now, playBeat() {}, click() {}, stop() {} }
  const game = new Game(silent, byId(lesson.piece), lesson, false, 1, false, () => {})
  game.start()
  const beats = edits.map(({ cue, ms, volume }, i) => {
    const target = game.pattern[i % game.pattern.length]
    const other: keyof typeof arrows = target === 'left' ? 'right' : 'left'
    const direction = cue === 'match' ? target : cue === 'other' ? other : cue
    const points = game.points
    const time = game.next
    const cueTime = time + ms / 1000
    game.dynamics = volume
    // Schedule on-time and late cues just ahead of the beat as the player does.
    now = Math.min(time - 0.03, cueTime)
    game.tick()
    now = cueTime
    if (direction !== 'miss') game.cue(direction)
    // Let an unanswered beat expire before reading back its score.
    now = time + 0.65 * (60 / lesson.bpm)
    game.tick()
    return {
      target,
      other,
      direction,
      points: game.points - points,
      streak: game.streak,
      feedback: game.feedback,
      base: Math.round(game.beats[i].hit!.value * 100),
    }
  })
  return { beats, result: game.result(0) }
}

function hint(beat: ReturnType<typeof rehearse>['beats'][number], lesson: Lesson) {
  if (beat.direction === 'miss')
    return 'The music kept going. An unanswered beat earns zero and breaks the streak.'
  if (beat.direction === 'tap')
    return lesson.id === 'three' || lesson.id === 'four'
      ? 'Space marks the pulse. This lesson tests direction too, so a tap earns only 56% of the timing credit.'
      : 'Space marks the pulse without a direction. It earns 94% of the credit a matching arrow would get.'
  if (beat.direction !== beat.target)
    return 'The wrong direction keeps 56% of the timing credit and breaks the streak. Follow the arrow to show the players where they are in the bar.'
  if (beat.feedback === 'Shape volume')
    return 'Your cue points the right way. Follow the gold target so the players grow louder together.'
  if (beat.feedback === 'Late')
    return 'Start the motion sooner. Let your hand change direction on the click so the players come in together.'
  if (beat.feedback === 'Early')
    return 'Give the players time to prepare. Let your hand travel a little longer before it turns.'
  if (beat.base < 100)
    return 'The timing is right. Move the dynamics closer to the gold mark to earn the remaining points.'
  return beat.streak === 8
    ? 'Eight strong cues in a row. The ensemble can trust the pulse, and your eighth cue earns double points.'
    : 'Clear direction, steady timing. Keep the pulse going to build your streak.'
}

export default function Scoring({ onComplete }: { onComplete: () => void }) {
  const [lesson, setLesson] = useState(lessons.find((l) => l.id === 'four')!)
  const [selected, setSelected] = useState(beatCount - 1)
  const [edits, setEdits] = useState(() => example(lesson))
  const { beats, result } = rehearse(lesson, edits)
  const beat = beats[selected]
  const current = edits[selected]
  const limit = timingLimit(lesson)
  const goal = volumeGoal(selected)
  function update(change: Partial<Edit>, all = false) {
    setEdits(edits.map((edit, i) => (i === selected || all ? { ...edit, ...change } : edit)))
    onComplete()
  }
  function reset(next: Lesson) {
    setLesson(next)
    setSelected(beatCount - 1)
    setEdits(example(next))
  }
  return (
    <div className="score-study">
      <p className="learn-intro">
        In this example, beat 8 lands late. Move it to 0 ms to earn a streak bonus, then change any stroke.
        You need 65% accuracy to pass a lesson. Your own score stays unchanged.
      </p>
      <div className="study-grid">
        <div className="study-take">
          <div className="study-line">
            <label>
              <select
                aria-label="Example lesson"
                value={lesson.id}
                onChange={(e) => {
                  reset(lessons.find((l) => l.id === e.target.value)!)
                  onComplete()
                }}
              >
                {lessons.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                  </option>
                ))}
              </select>
            </label>
            <button className="study-reset" onClick={() => reset(lesson)}>
              <RotateCcw size={14} /> Reset
            </button>
          </div>
          <div className="study-totals" aria-live="polite" aria-atomic="true">
            <b className="study-grade" role="img" aria-label={'Grade ' + grade(result.accuracy)}>
              {grade(result.accuracy)}
            </b>
            <div>
              <b>{result.accuracy}%</b>
              <small>Accuracy</small>
            </div>
            <div>
              <b>{result.score}</b>
              <small>Score</small>
            </div>
            <div>
              <b>{result.streak}</b>
              <small>Best streak</small>
            </div>
            <div>
              <b>+{result.xp}</b>
              <small>XP</small>
            </div>
          </div>
          <div className="study-chart" role="group" aria-label="Select a beat to edit">
            {beats.map(({ direction, points }, i) => {
              const missed = direction === 'miss'
              const label =
                'Beat ' +
                (i + 1) +
                ' · ' +
                (missed ? 'missed' : timingName(edits[i].ms)) +
                ' · ' +
                points +
                ' points'
              return (
                <button
                  key={i}
                  title={label}
                  aria-label={label}
                  aria-pressed={i === selected}
                  onClick={() => setSelected(i)}
                >
                  <span>{i + 1}</span>
                  <i
                    className={missed ? 'study-miss' : ''}
                    style={{ transform: 'translateY(' + (missed ? 0 : (-22 * edits[i].ms) / limit) + 'px)' }}
                  />
                  <span>{direction === 'miss' ? '×' : direction === 'tap' ? '␣' : arrows[direction]}</span>
                </button>
              )
            })}
          </div>
          <div className="study-line">
            <small>Early ↓ &nbsp; Late ↑</small>
            <small>
              {result.hits} / {beatCount} beats · {lesson.bpm} BPM
            </small>
          </div>
          <div className="study-reason" role="status">
            <div className="study-line">
              <strong>{beat.feedback}</strong>
              <b>
                {beat.streak === 8 && <>{beat.base} × 2 = </>}
                {beat.points} pts
              </b>
            </div>
            <p>{hint(beat, lesson)}</p>
          </div>
        </div>
        <div className="study-edit">
          <span className="eyebrow">
            Beat {selected + 1} · Aim {beat.target} {arrows[beat.target]}
          </span>
          <div className="study-buttons" role="group" aria-label="Example cue">
            {(
              [
                ['match', arrows[beat.target] + ' Match'],
                ['other', arrows[beat.other] + ' Wrong'],
                ['tap', 'Space'],
                ['miss', 'Miss'],
              ] as const
            ).map(([cue, label]) => (
              <button key={cue} aria-pressed={cue === current.cue} onClick={() => update({ cue })}>
                {label}
              </button>
            ))}
          </div>
          <label className="study-slider">
            <span className="study-line">
              Timing <b>{current.cue === 'miss' ? 'Missed' : timingName(current.ms)}</b>
            </span>
            <input
              type="range"
              aria-label="Cue timing"
              aria-valuetext={timingName(current.ms)}
              min={-limit}
              max={limit}
              step={5}
              value={current.ms}
              disabled={current.cue === 'miss'}
              onChange={(e) => update({ ms: Number(e.target.value) })}
            />
          </label>
          <div className="study-line">
            <small>Early</small>
            <button
              className="study-center"
              disabled={current.cue === 'miss'}
              onClick={() => update({ ms: 0 })}
            >
              0 ms
            </button>
            <small>Late</small>
          </div>
          {lesson.id === 'swell' && (
            <label className="study-slider">
              <span className="study-line">
                Dynamics{' '}
                <b>
                  {Math.round(current.volume * 100)}% · Aim {Math.round(goal * 100)}%
                </b>
              </span>
              <span className="study-goal">
                <i style={{ left: 100 * goal + '%' }} />
                <input
                  type="range"
                  aria-label="Example dynamics"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(current.volume * 100)}
                  disabled={current.cue === 'miss'}
                  onChange={(e) => update({ volume: Number(e.target.value) / 100 })}
                />
              </span>
            </label>
          )}
          <button className="study-apply" onClick={() => update({ cue: current.cue, ms: current.ms }, true)}>
            Apply cue and timing to all 8
          </button>
          <small>
            Try Space in a pattern lesson, or choose Lead a crescendo to see how dynamics affect points.
          </small>
        </div>
      </div>
      <details>
        <summary>
          Accuracy, streaks and levels <ChevronDown size={17} />
        </summary>
        <p>
          Each beat earns up to 100 points for timing and direction. Only Lead a crescendo also scores
          dynamics. “Perfect” describes timing, so a tap can still earn partial credit.
        </p>
        <p>
          Accuracy averages beat credit before bonuses. Lessons pass at 65%. Grades start at D, then C at 60%,
          B at 75%, A at 85% and S at 94%.
        </p>
        <p>
          Earn at least 62% on each cue to keep a streak. Points double from cue 8, triple from 16 and
          quadruple from 24. Divide your score by 105 and round up for XP. Every 400 XP earns a level.
        </p>
      </details>
      <details>
        <summary>
          Timing, misses and concert mode <ChevronDown size={17} />
        </summary>
        <p>
          On the results chart, marks below the line are early, above it are late, and red marks are misses.
          Aim for the center. The faster the tempo, the smaller your timing window.
        </p>
        <p>
          In lessons and guided practice the music goes on. A miss earns zero. Each “Off beat” cue breaks your
          streak and costs a fifth of a beat of accuracy. In concert mode the players wait for you. Your first
          cue sets the pulse, then uneven spacing costs timing points.
        </p>
      </details>
      <details>
        <summary>
          Listen back and try again <ChevronDown size={17} />
        </summary>
        <p>
          On the results screen, replay the mix, download MIDI or save Audio as a WAV file when available.
          Compare a new take with your earlier ones in Progress.
        </p>
        <p>
          Only choosing “Ask Astra to listen” sends the orchestra recording, piece and score to OpenAI for
          coaching. Camera images stay on your device. Astra’s notes never change your grade.
        </p>
      </details>
    </div>
  )
}
