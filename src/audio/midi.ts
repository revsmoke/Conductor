import { desks, velocity } from './types'
import type { Instrument, Piece, TakeBeat } from './types'

const ppq = 480
const word = (n: number) => [(n >> 8) & 255, n & 255]
const text = (s: string) => Array.from(new TextEncoder().encode(s))
const chunk = (name: string, data: number[]) => [
  ...text(name),
  ...word(data.length >>> 16),
  ...word(data.length),
  ...data,
]

function variable(n: number) {
  const bytes = [n & 127]
  while ((n >>>= 7)) bytes.unshift(128 | (n & 127))
  return bytes
}

type Event = { tick: number; data: number[] }

function track(name: string, events: Event[], end: number) {
  const title = text(name)
  const data = [0, 255, 3, ...variable(title.length), ...title]
  // Stable ordering places program changes before notes and releases
  // before the next attack of the same note at an identical tick.
  let last = 0
  for (const { tick, data: event } of events.sort((a, b) => a.tick - b.tick)) {
    data.push(...variable(tick - last), ...event)
    last = tick
  }
  data.push(...variable(Math.max(0, end - last)), 255, 47, 0)
  return chunk('MTrk', data)
}

/** A type-1 Standard MIDI File. Every played beat gets its own conductor tempo event. */
export function exportMidi(piece: Piece, take?: TakeBeat[]) {
  const beats = take ?? piece.notes.map((_, beat) => ({ beat, bpm: piece.bpm, dynamics: 0.8 }))
  const events = new Map<Instrument, Event[]>()
  const tempos: Event[] = [{ tick: 0, data: [255, 88, 4, piece.meter, 2, 24, 8] }]
  const end = ppq * beats.length
  beats.forEach(({ beat, bpm, dynamics }, i) => {
    const tick = i * ppq
    const us = Math.round(60_000_000 / bpm)
    tempos.push({ tick, data: [255, 81, 3, us >>> 16, ...word(us)] })
    for (const note of piece.notes[beat] ?? []) {
      const { pitch, instrument } = note
      const { program, channel, pan } = desks[instrument]
      if (!events.has(instrument))
        events.set(instrument, [
          { tick: 0, data: [192 | channel, program] },
          { tick: 0, data: [176 | channel, 10, Math.round(64 + 63 * pan)] },
        ])
      const at = tick + Math.round(note.offset * ppq)
      const off = Math.min(end, at + Math.round(note.duration * ppq))
      events
        .get(instrument)!
        .push(
          { tick: at, data: [144 | channel, pitch, velocity(note, dynamics)] },
          { tick: off, data: [128 | channel, pitch, 0] },
        )
    }
  })
  return new Blob(
    [
      new Uint8Array([
        ...chunk('MThd', [...word(1), ...word(events.size + 1), ...word(ppq)]),
        ...track(piece.title, tempos, end),
        ...Array.from(events, ([name, notes]) => track(name, notes, end)).flat(),
      ]),
    ],
    { type: 'audio/midi' },
  )
}
