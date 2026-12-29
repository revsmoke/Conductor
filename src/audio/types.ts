import type { anchors } from './bank'

// Two render quanta at 44.1/48 kHz cover chord construction even when
// the audio clock advances in a batch while the main thread is busy.
export const concertLead = 0.006

export type Instrument = keyof typeof anchors
export const sections = ['strings', 'woodwinds', 'brass', 'percussion'] as const
export type Section = (typeof sections)[number]
export type Mix = Record<Section, number>

// MIDI Program Change values are zero-based. Channel ten is reserved for drums.
// The numerical instrument key in a note-on message is concert pitch.
export const desks: Record<
  Instrument,
  {
    section: Section
    channel: number
    program: number
    pan: number
    gain: number
    attack: number
  }
> = {
  violin: { section: 'strings', channel: 0, program: 48, pan: -0.56, gain: 1, attack: 0.036 },
  viola: { section: 'strings', channel: 1, program: 41, pan: -0.14, gain: 0.83, attack: 0.042 },
  cello: { section: 'strings', channel: 2, program: 42, pan: 0.43, gain: 0.95, attack: 0.045 },
  bass: { section: 'strings', channel: 3, program: 43, pan: 0.31, gain: 0.97, attack: 0.051 },
  pizz: { section: 'strings', channel: 4, program: 45, pan: 0.24, gain: 1.1, attack: 0.003 },
  flute: { section: 'woodwinds', channel: 5, program: 73, pan: -0.26, gain: 0.67, attack: 0.027 },
  clarinet: { section: 'woodwinds', channel: 6, program: 71, pan: 0.16, gain: 0.78, attack: 0.027 },
  bassoon: { section: 'woodwinds', channel: 7, program: 70, pan: 0.38, gain: 0.87, attack: 0.033 },
  horn: { section: 'brass', channel: 8, program: 60, pan: -0.34, gain: 0.97, attack: 0.058 },
  timpani: { section: 'percussion', channel: 10, program: 47, pan: 0.05, gain: 1.12, attack: 0.003 },
  cymbal: { section: 'percussion', channel: 9, program: 0, pan: 0.51, gain: 0.52, attack: 0.004 },
}

export type Note = {
  instrument: Instrument
  pitch: number
  velocity: number // MIDI 1..127
  offset: number // fraction of a beat
  duration: number // in beats
}

/** Concert-pitch lead line in beats, before articulation. A pitch of zero is a written rest. */
export type MelodyNote = {
  at: number
  pitch: number
  duration: number
}

export type Piece = {
  id: string
  title: string
  composer: string
  meter: number
  beats: number
  bpm: number
  key: string
  movement: string
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced'
  notes: Note[][]
  melody: MelodyNote[]
}

export type TakeBeat = {
  beat: number
  bpm: number
  dynamics: number
}

export const unit = (n: number) => Math.max(0, Math.min(1, n))
export const velocity = (note: Note, expression: number) =>
  Math.min(127, Math.max(1, Math.round(note.velocity * (0.24 + unit(expression) * 0.96))))
