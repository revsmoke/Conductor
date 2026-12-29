import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game, four, three, volumeGoal } from './engine'
import type { Piece } from './audio'
import type { Lesson } from './model'

function make({ challenge = false, meter = 4, bpm = 120, beats = 8, id = '' } = {}) {
  let now = 0
  const sounds: { index: number; at: number }[] = []
  const clicks: { at: number; accent: boolean }[] = []
  const pulses: number[] = []
  const sound = {
    now: () => now,
    playBeat(_: Piece, index: number, at: number) {
      assert.ok(at >= now, 'never send an onset in the past')
      sounds.push({ index, at })
    },
    click(at: number, accent: boolean) {
      assert.ok(at >= now)
      clicks.push({ at, accent })
    },
    stop() {
      while (sounds.length && sounds.at(-1)!.at > now) sounds.pop()
    },
  }
  const piece: Piece = {
    id: 'test',
    title: '',
    composer: '',
    key: '',
    movement: '',
    difficulty: 'Beginner',
    meter,
    bpm,
    beats,
    notes: [],
    melody: [],
  }
  const lesson: Lesson | undefined = id
    ? { id, title: '', piece: 'test', beats, bpm, info: '', goal: '' }
    : undefined
  const game = new Game(sound, piece, lesson, challenge, 1, false, (i) => pulses.push(i))
  game.start()
  return {
    game,
    sounds,
    clicks,
    pulses,
    first: game.next,
    tick(at: number) {
      now = at
      game.tick()
    },
    cue(at: number, dir: Parameters<Game['cue']>[0], delay = 0) {
      now = at
      game.cue(dir, delay)
    },
  }
}

test('a three-beat count-in accents only the first beat and ignores preparatory gestures', () => {
  const { game, clicks, first, cue, tick, sounds } = make({ meter: 3 })
  assert.deepEqual(game.pattern, three)
  for (let i = 0; i < 3; i++) {
    tick(0.24 + i * 0.5)
    cue(0.25 + i * 0.5, 'up')
  }
  assert.deepEqual(
    clicks.map((c) => c.accent),
    [true, false, false],
  )
  assert.equal(game.counting, true)
  assert.equal(game.hits.length, 0)
  tick(first - 0.02)
  assert.equal(game.counting, true)
  assert.equal(sounds[0].at, first)
  tick(first)
  cue(first, 'down')
  assert.equal(game.counting, false)
  assert.equal(game.accuracy, 100)
})

test('concert mode waits for a cue after the count-in and rejects repeated strokes', () => {
  const { game, first, cue, tick, sounds } = make({ challenge: true })
  cue(first - 0.16, 'down')
  tick(first + 0.06)
  assert.equal(sounds.length, 0)
  assert.equal(game.waiting, true)
  cue(first + 0.1, 'down')
  cue(first + 0.34, 'left')
  assert.equal(sounds.length, 1)
  tick(first + 4)
  assert.equal(game.waiting, true)
  assert.equal(game.finished, false)
  assert.equal(sounds.length, 1)
  cue(first + 4, 'left')
  assert.equal(sounds.length, 2)
})

test('camera latency changes actual onsets without shifting concert scoring', () => {
  const { game, first, cue, tick, sounds, pulses } = make({ challenge: true, beats: 4 })
  const delays = [0.09, 0.12, 0.08, 0.17]
  for (let i = 0; i < 4; i++) {
    const time = first + i * 0.5 + delays[i]
    cue(time, four[i], delays[i])
    tick(time + 0.02)
  }
  tick(first + 4)
  assert.equal(game.finished, true)
  assert.equal(game.accuracy, 100)
  assert.equal(game.best, 4)
  assert.ok(game.hits.every((h) => Math.abs(h.err) === 0))
  assert.deepEqual(pulses, [0, 1, 2, 3])
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(60 / game.take[i].bpm - (sounds[i + 1].at - sounds[i].at)) < 1e-6)
  }
})

test('fast assisted play accepts timely gestures delivered after the scoring window', () => {
  const { game, first, tick, cue } = make({ bpm: 168 })
  tick(first - 0.03)
  tick(first + 0.17)
  cue(first + 0.17, 'down', 0.17)
  assert.equal(game.accuracy, 100)
  assert.equal(game.hits[0].err, 0)
  assert.equal(game.feedback, 'Perfect')
})

test('late scheduling cannot send stale onsets or a burst of skipped count-in clicks', () => {
  const { first, cue, clicks, sounds, game } = make()
  cue(first + 0.02, 'down')
  assert.equal(clicks.length, 0)
  assert.equal(sounds.length, 1)
  assert.equal(game.hits.length, 1)
})

test('pausing before a scored onset rolls it back, then resume plays every beat once', () => {
  const { game, first, tick, cue, sounds, pulses } = make({ beats: 2 })
  cue(first - 0.05, 'down')
  assert.ok(game.points > 0)
  game.pause()
  assert.equal(game.points, 0)
  assert.equal(game.best, 0)
  assert.equal(game.scheduled, 0)
  assert.equal(game.hits.length, 0)
  assert.equal(game.take.length, 0)
  tick(first + 3)
  game.start()
  const next = game.next
  tick(next - 0.03)
  cue(next, 'down')
  tick(next + 0.47)
  game.pause()
  tick(next + 3)
  game.start()
  const last = game.next
  tick(last - 0.03)
  cue(last, 'left')
  tick(last + 2)
  assert.equal(game.finished, true)
  assert.equal(game.accuracy, 100)
  assert.deepEqual(
    sounds.map((s) => s.index),
    [0, 1],
  )
  assert.deepEqual(pulses, [0, 1])
  assert.deepEqual(
    game.take.map((t) => t.bpm),
    [120, 120],
  )
  assert.equal(game.result(2).hall, 2)
})

test('pausing in concert mode after the final note does not add a count-in', () => {
  const { game, first, tick, cue, clicks } = make({ beats: 1, challenge: true })
  cue(first, 'down')
  tick(first + 0.1)
  game.pause()
  tick(first + 5)
  game.start()
  assert.equal(game.counting, false)
  game.tick()
  assert.equal(game.finished, true)
  assert.equal(clicks.length, 0)
})

test('pulse ignores upward rebounds and scores misses exactly once', () => {
  const { game, first, tick, cue } = make({ beats: 2, id: 'pulse' })
  tick(first - 0.03)
  cue(first, 'down')
  cue(first + 0.25, 'up')
  tick(first + 0.47)
  tick(first + 1)
  tick(first + 2)
  assert.equal(game.finished, true)
  assert.equal(game.accuracy, 50)
  assert.equal(game.streak, 0)
  assert.deepEqual(game.result(0).errors, [0, 999])
})

test('the dynamics lesson rewards following the volume target', () => {
  function play(shape: boolean) {
    const { game, first, tick, cue } = make({ id: 'swell' })
    for (let i = 0; i < 8; i++) {
      game.dynamics = shape ? volumeGoal(i) : 1
      tick(first + i * 0.5 - 0.03)
      cue(first + i * 0.5, four[i % 4])
    }
    tick(first + 5)
    return game.accuracy
  }
  assert.equal(play(true), 100)
  assert.ok(play(false) < 75)
})

test('concert scheduling keeps a short safety lead without anticipating the downbeat', () => {
  const { first, cue, tick, sounds, game } = make({ challenge: true })
  tick(first - 0.03)
  cue(first - 0.02, 'down')
  assert.equal(sounds[0].at, first)
  tick(first + 0.1)
  cue(first + 0.5, 'left')
  const lead = sounds[1].at - first - 0.5
  assert.ok(lead > 0 && lead <= 0.0061)
  assert.equal(game.hits.length, 2)
})
