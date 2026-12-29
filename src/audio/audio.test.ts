import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { anchors } from './bank'
import { pieces, exportMidi } from './index'
import { desks, velocity } from './types'

test('the FLAC bank has exactly one 2.4-second slot per generated voice and pitch', async () => {
  const bytes = await readFile(new URL('../../public/audio/desks.flac', import.meta.url))
  assert.equal(bytes.toString('ascii', 0, 4), 'fLaC')
  assert.equal(bytes[4] & 127, 0) // STREAMINFO
  const info = bytes.readBigUInt64BE(18)
  assert.equal(Number(info >> 44n), 24000)
  assert.equal(Number(info & 0xfffffffffn), 57600 * Object.values(anchors).flat().length)
})

/** Parse just the subset used by our format-1 exports, independently of the writer. */
function readSMF(bytes: Buffer) {
  let at = 0
  const next = () => bytes[at++]
  function int(size: number) {
    const n = bytes.readUIntBE(at, size)
    at += size
    return n
  }
  function variable() {
    let n = 0
    let byte
    do {
      byte = next()
      n = n * 128 + (byte & 127)
    } while (byte >= 128)
    return n
  }
  assert.equal(int(4), 0x4d546864) // MThd
  assert.equal(int(4), 6)
  assert.equal(int(2), 1)
  const count = int(2)
  const ppq = int(2)
  const tempos: number[] = []
  const notes: string[] = []
  let beats = 0
  let meter = 0
  for (let i = 0; i < count; i++) {
    assert.equal(int(4), 0x4d54726b) // MTrk
    const length = int(4)
    const end = at + length
    let tick = 0
    const playing = new Set<number>()
    while (at < end) {
      tick += variable()
      const status = next()
      const command = status >> 4
      if (status === 255) {
        const type = next()
        const n = variable()
        if (type === 0x51) {
          assert.equal(tempos.length * ppq, tick)
          tempos.push(int(n))
        } else if (type === 0x58) {
          meter = next()
          assert.equal(next(), 2)
          at += n - 2
        } else if (type === 0x2f) {
          assert.equal(tick % ppq, 0)
          if (i === 0) beats = tick / ppq
          assert.equal(tick, beats * ppq)
          assert.equal(playing.size, 0)
          assert.equal(at, end)
        } else at += n
      } else if (command === 12) next()
      else if (command === 11) at += 2
      else {
        const pitch = next()
        const level = next()
        const key = (status & 15) * 128 + pitch
        if (command === 9) {
          assert.ok(!playing.has(key), 'Premature retrigger')
          assert.ok(level > 0 && level < 128)
          playing.add(key)
          notes.push([tick, key, level].join('/'))
        } else {
          assert.equal(command, 8)
          assert.ok(playing.delete(key), 'Missing attack')
        }
      }
    }
  }
  assert.equal(at, bytes.length)
  return { tempos, beats, ppq, meter, notes }
}

for (const piece of pieces) {
  test(piece.id + ' has a complete written lead line matching the sounding notes', () => {
    let end = 0
    for (const { at, pitch, duration } of piece.melody) {
      assert.equal(at, end, 'Any silence must be an explicit rest')
      assert.ok(Number.isInteger(pitch) && pitch >= 0 && pitch < 128)
      assert.ok(duration > 0 && Number.isInteger(8 * duration), 'Written rhythm includes articulation')
      assert.ok((at % piece.meter) + duration <= piece.meter, 'A barline requires a split note')
      end = at + duration
      if (!pitch) continue
      const beat = Math.floor(at)
      assert.ok(
        piece.notes[beat].some((n) => n.pitch === pitch && n.offset === at - beat && n.duration <= duration),
        `Missing pitch ${pitch} at beat ${at}`,
      )
    }
    assert.equal(end, piece.beats)
  })

  test(piece.id + ' has playable notes and exports the complete variable-tempo take', async () => {
    assert.equal(piece.beats % piece.meter, 0)
    assert.equal(piece.beats, piece.notes.length)
    const take = piece.notes.map((_, beat) => ({
      beat,
      bpm: 82 + 0.51 * beat,
      dynamics: (beat % 20) / 19,
    }))
    const file = exportMidi(piece, take)
    const { tempos, beats, ppq, meter, notes } = readSMF(Buffer.from(await file.arrayBuffer()))
    assert.equal(beats, piece.beats)
    assert.equal(meter, piece.meter)
    assert.deepEqual(
      tempos,
      take.map((b) => Math.round(60_000_000 / b.bpm)),
    )
    const expected = piece.notes.flatMap((beat, i) =>
      beat.map((n) => {
        assert.ok(n.duration > 0 && i + n.offset + n.duration <= piece.beats)
        assert.ok(Number.isInteger(n.pitch) && n.pitch > 0 && n.pitch < 128)
        assert.ok(n.offset >= 0 && n.offset < 1)
        assert.ok(Number.isInteger(n.velocity) && n.velocity > 0 && n.velocity < 128)
        return [
          ppq * (i + n.offset),
          128 * desks[n.instrument].channel + n.pitch,
          velocity(n, take[i].dynamics),
        ].join('/')
      }),
    )
    assert.deepEqual(notes.sort(), expected.sort())
  })
}

test('the lead retains rests and follows the players through register changes', () => {
  const grieg = pieces.find((p) => p.id === 'mountain')!
  const starts = [0, 32, 64].map((at) => grieg.melody.find((note) => note.at === at)?.pitch)
  assert.deepEqual(starts, [47, 59, 71])
  assert.deepEqual(
    grieg.melody.find((note) => note.at === 95),
    { at: 95, pitch: 0, duration: 1 },
  )
  assert.deepEqual(grieg.melody.at(-1), { at: 98, pitch: 83, duration: 2 })
})

test('shortened takes have no trailing notes or phantom beats', async () => {
  const file = exportMidi(pieces[0], [{ beat: 0, bpm: 90, dynamics: 0.8 }])
  const score = readSMF(Buffer.from(await file.arrayBuffer()))
  assert.equal(score.beats, 1)
  assert.equal(score.notes.length, pieces[0].notes[0].length)
})
