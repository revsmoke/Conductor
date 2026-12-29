import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { pieces } from '../audio'
import { engrave } from './layout'
import { Staff } from './Staff'

test('every system width preserves every pitch, rest and written duration, with a cursor on each beat', () => {
  for (const piece of pieces) {
    for (const bars of [1, 2, 3, 4]) {
      const written = []
      for (let start = 0; start < piece.beats; start += piece.meter * bars) {
        const { measures, cursors, stop, width } = engrave(piece, start, bars)
        assert.equal(cursors.size, stop - start)
        assert.equal(measures.at(-1)?.closing, stop === piece.beats)
        for (const bar of measures) {
          assert.ok(bar.end < width)
          assert.doesNotMatch(bar.beams, /NaN|Infinity/)
          for (const n of bar.notes) {
            const { at, pitch, duration, stem, x, y } = n
            written.push({ at, pitch, duration })
            assert.ok(x > n.left && x < n.right && y >= 4 && y <= 90)
            if (stem) assert.ok(stem.y > 0 && stem.y < 95)
            for (let beat = Math.floor(at); beat < at + duration; beat++) {
              const c = cursors.get(beat)!
              assert.ok(c.left <= n.left && c.right >= n.right)
              assert.ok(c.x > bar.x && c.width > 0 && c.x + c.width < bar.end)
            }
          }
        }
      }
      assert.deepEqual(written, piece.melody, piece.id)
    }
  }
})

test('bass and treble use the same key, with natural signs to cancel its sharps', () => {
  const piece = pieces.find((p) => p.id === 'mountain')!
  const low = engrave(piece, 0, 4)
  const high = engrave(piece, 32, 4)
  assert.ok(low.bass && !high.bass)
  for (const system of [low, high]) {
    assert.equal(system.sharps, 2)
    const notes = system.measures.flatMap((m) => m.notes)
    assert.ok(notes.some((n) => n.name === 'F♯' && !n.accidental))
    assert.ok(notes.some((n) => n.name === 'F' && n.accidental === '♮'))
  }
})

test('short notes are flagged when isolated and beamed together within a beat', () => {
  const piece = pieces.find((p) => p.id === 'spring')!
  const { notes, beams } = engrave(piece, 6 * piece.meter, 1).measures[0]
  assert.ok(beams)
  assert.equal(notes[0].stem?.flagged, false)
  assert.ok(notes.at(-3)?.stem?.flagged)
  assert.ok(notes.at(-1)?.stem?.flagged)
})

test('lesson endings, sustained highlights and optional note names reflect the visible excerpt', () => {
  const piece = pieces.find((p) => p.id === 'twinkle')!
  const props = { piece, start: 4, bars: 2, end: 8 }
  const { cursors } = engrave(piece, props.start, props.bars, props.end)
  assert.equal(cursors.get(6)?.left, cursors.get(7)?.left)
  assert.ok(cursors.get(6)!.x < cursors.get(7)!.x)
  const live = renderToStaticMarkup(createElement(Staff, { ...props, active: 7, names: true }))
  assert.match(live, /data-bar="2"/)
  assert.doesNotMatch(live, /data-bar="3"/)
  assert.match(live, /class="staff-cursor"/)
  assert.match(live, /class="staff-name"/)
  const done = renderToStaticMarkup(createElement(Staff, { ...props, active: 8 }))
  assert.doesNotMatch(done, /staff-cursor|staff-name/)
})
