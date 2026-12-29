import { test } from 'node:test'
import assert from 'node:assert/strict'
import { GestureTracker, type Beat, type Hand, type Point } from './motion'

function palm(x: number, y: number, right = 1, fist = 0): Hand {
  return { right, fist, points: Array.from({ length: 21 }, () => ({ x, y })) }
}

function conduct(path: Point[], frames: number, period: number, useArm = false) {
  const tracker = new GestureTracker()
  const beats: Beat[] = []
  for (let i = 0; i <= (path.length - 1) * frames + 4; i++) {
    const segment = Math.floor(i / frames)
    const start = path[segment] ?? path[path.length - 1]
    const end = path[segment + 1] ?? start
    const p = (1 - Math.cos((Math.PI * (i % frames)) / frames)) / 2
    const x = start.x + (end.x - start.x) * p + Math.sin(i * 1.1) * 0.003
    const y = start.y + (end.y - start.y) * p + Math.cos(i * 0.6) * 0.003
    const time = (i * period) / frames
    const { beat } = tracker.read(
      {
        time,
        hands: useArm ? [] : [palm(x, y)],
        arm: useArm ? [start, start, { x, y }] : [],
      },
      time + 45,
    )
    if (beat) beats.push(beat)
  }
  return beats
}

const top = { x: 0.52, y: 0.19 }
const bottom = { x: 0.52, y: 0.76 }
const left = { x: 0.27, y: 0.58 }
const right = { x: 0.79, y: 0.58 }

test('four-beat pattern gives one directional event per turn at camera time', () => {
  for (const [frames, period] of [
    [14, 460],
    [9, 380],
    [20, 735],
  ]) {
    const beats = conduct([top, bottom, left, right, top, bottom, left, right, top], frames, period)
    assert.deepEqual(
      beats.map((b) => b.direction),
      ['down', 'left', 'right', 'up', 'down', 'left', 'right', 'up'],
    )
    beats.forEach((beat, i) => {
      assert.ok(Math.abs(beat.time - (i + 1) * period) < 100)
      assert.ok(beat.strength > 0 && beat.strength <= 1)
    })
  }
})

test('three-beat pattern is playable using wrists alone', () => {
  const beats = conduct([top, bottom, right, top, bottom, right, top], 12, 555, true)
  assert.deepEqual(
    beats.map((b) => b.direction),
    ['down', 'right', 'up', 'down', 'right', 'up'],
  )
})

test('jitter, reacquisition after a gap and isolated stale exposures produce no extra hits', () => {
  const tracker = new GestureTracker()
  const beats = []
  for (let i = 0; i < 116; i++) {
    const time = i * 33
    const y = i < 70 ? 0.8 + Math.sin(i) * 0.004 : 0.2 + Math.min(i - 70 - (i % 2), 18) / 34
    const { beat } = tracker.read({ time, hands: i > 50 && i < 70 ? [] : [palm(0.5, y)], arm: [] }, time + 16)
    if (beat) beats.push(beat.direction)
  }
  assert.deepEqual(beats, ['down'])
})

test('raising the second hand increases dynamics while a sustained fist suppresses beats', () => {
  const tracker = new GestureTracker()
  const read = (time: number, y: number, fist: number) =>
    tracker.read(
      {
        time,
        hands: [palm(0.21, y, 0), palm(0.74, time < 200 ? 0.32 : 0.64, 1, fist)],
        arm: [],
      },
      time + 35,
    )
  const low = read(0, 0.85, 0).frame
  assert.equal(low.dynamics, 0)
  assert.equal(low.hand?.x, 0.74)
  assert.equal(low.latency, 35)
  for (let time = 33; time < 350; time += 33) {
    const { beat, frame } = read(time, 0.14, 0.9)
    assert.equal(beat, null)
    assert.equal(frame.hold, time >= 138)
    assert.ok((frame.dynamics ?? 0) > 0)
  }
  assert.equal(read(470, 0.1, 0).frame.hold, false)
})

test('dynamics have the same response over equal elapsed time at 20, 30 and 60 fps', () => {
  for (const fps of [20, 30, 60]) {
    const tracker = new GestureTracker()
    const sample = (time: number, y: number) =>
      tracker.read({ time, hands: [palm(0.2, y, 0), palm(0.7, 0.5)], arm: [] }, time + 10).frame.dynamics
    sample(0, 0.85)
    let volume = 0
    for (let i = 1; i <= fps / 10; i++) volume = sample((i * 1000) / fps, 0.15)!
    assert.ok(Math.abs(volume - (1 - 0.7 ** 3)) < 1e-5)
  }
})

test('only new wrist samples advance arm motion, keeping their own timestamp', () => {
  const tracker = new GestureTracker()
  const read = (time: number, armTime: number, y: number) =>
    tracker.read(
      {
        time,
        armTime,
        hands: [],
        arm: [top, top, { x: 0.52, y }],
      },
      time + 20,
    )
  read(150, 100, 0.3)
  read(183, 133, 0.63)
  for (const time of [216, 249, 282]) {
    const { frame, beat } = read(time, 133, 0.63)
    assert.equal(frame.latency, time + 20 - 133)
    assert.equal(beat, null)
  }
  const { beat } = read(315, 265, 0.35)
  assert.equal(beat?.direction, 'down')
  assert.equal(beat?.time, 133)
  tracker.read({ time: 350, hands: [palm(0.5, 0.5)], arm: [] }, 370)
  assert.equal(read(383, 330, 0.35).frame.source, null)
})
