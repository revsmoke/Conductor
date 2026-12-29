import { test } from 'node:test'
import assert from 'node:assert/strict'
import { four, three } from '../engine'
import { GestureTracker, type Beat } from './motion'
import { guidePoint, patterns } from './patterns'

test('following the animated guide produces the expected strokes at each target', () => {
  for (const [meter, bpm, directions] of [
    [1, 66, ['down', 'up']], // The pulse lesson ignores the preparatory lift.
    [3, 84, three],
    [4, 76, four],
    [4, 132, four],
  ] as const) {
    const turns = patterns[meter]
    for (const aspect of [4 / 3, 16 / 9, 9 / 16]) {
      for (const speed of [0.65, 1, 1.15]) {
        const tracker = new GestureTracker()
        const beats: Beat[] = []
        const period = 60000 / (bpm * speed * (meter === 1 ? 2 : 1))
        const count = turns.length * 2
        // Simulate two bars at 30 fps and hold at the last target.
        for (let time = 0; time <= count * period + 200; time += 1000 / 30) {
          const t = Math.min(time / period, count)
          const { x, y } = guidePoint(turns, Math.floor(t) % turns.length, t % 1)
          const palm = { x: 0.5 + ((x - 120) * 0.003) / aspect, y: 0.5 + (y - 95) * 0.003 }
          const hands = [{ right: 1, fist: 0, points: Array(21).fill(palm) }]
          const { beat } = tracker.read({ time, hands, arm: [] }, time + 40)
          if (beat) beats.push(beat)
        }
        assert.deepEqual(
          beats.map((b) => b.direction),
          [...directions, ...directions],
        )
        beats.forEach((b, i) => assert.ok(Math.abs(b.time / period - (i + 1)) < 0.25))
      }
    }
  }
})
