// Historical editions and editorial changes for these reductions are in SCORES.md.
import type { Instrument, Note, Piece } from './types'

type Header = Omit<Piece, 'notes' | 'melody'>
type Line = (number | [number, number])[] // MIDI number or [number, beats], 0 = rest

/** Construct a sparse score indexed by beat for constant-time dispatch. */
function score(header: Header) {
  const notes: Note[][] = Array.from({ length: header.beats }, () => [])
  const piece: Piece = { ...header, notes, melody: [] }
  function add(
    instrument: Instrument,
    at: number,
    pitch: number,
    duration: number,
    velocity: number,
    leadDuration?: number,
  ) {
    if (leadDuration !== undefined) piece.melody.push({ at, pitch, duration: leadDuration })
    if (!pitch) return
    const beat = Math.floor(at)
    notes[beat].push({
      instrument,
      offset: at - beat,
      pitch,
      duration: Math.min(duration, header.beats - at),
      velocity: Math.min(127, Math.round(velocity)),
    })
  }

  // Capture the lead at the same time as its attacks. Shortening a note for
  // articulation affects the audio and MIDI but never changes the printed rhythm.
  const writeLine =
    (primary: boolean) =>
    (instrument: Instrument, at: number, pattern: Line, power: number, shift = 0, gate = 0.93) => {
      for (const step of pattern) {
        const [pitch, length] = typeof step === 'number' ? [step, 1] : step
        const weight = at % header.meter === 0 ? 1.06 : Number.isInteger(at) ? 1 : 0.91
        const sounding = pitch ? pitch + shift : 0
        add(instrument, at, sounding, length * gate, power * weight, primary ? length : undefined)
        at += length
      }
    }
  return { add, line: writeLine(false), lead: writeLine(true), piece }
}

function joy() {
  const { piece, add, lead, line } = score({
    id: 'joy',
    title: 'Ode to Joy',
    composer: 'Ludwig van Beethoven',
    movement: 'Symphony No. 9 · IV',
    bpm: 84,
    key: 'D major',
    beats: 64,
    meter: 4,
    difficulty: 'Beginner',
  })
  const a: Line = [66, 66, 67, 69, 69, 67, 66, 64, 62, 62, 64, 66]
  const open: Line = [...a, [66, 1.5], [64, 0.5], [64, 2]]
  const close: Line = [...a, [64, 1.5], [62, 0.5], [62, 2]]
  const bridge: Line = [
    64,
    64,
    66,
    62,
    64,
    [66, 0.5],
    [67, 0.5],
    66,
    62,
    64,
    [66, 0.5],
    [67, 0.5],
    66,
    64,
    62,
    64,
    [57, 2],
  ]

  // Pass the theme from the middle strings up through the winds to the tutti.
  lead('violin', 0, open, 102)
  line('cello', 0, open, 82, -12)
  line('clarinet', 6, [57, 61, [62, 2], 59, 62, [57, 1.5], [55, 0.5], [57, 2]], 57)
  lead('violin', 16, close, 97)
  line('clarinet', 16, close, 83)
  line('flute', 32, bridge, 86, 12)
  lead('clarinet', 32, bridge, 112)
  line('violin', 32, bridge, 78)
  lead('violin', 48, close, 116, 12)
  line('horn', 48, close, 103)
  line('flute', 48, close, 77, 12)

  // Two-beat harmonic rhythm. Rows give bass, inner voice and answering line.
  const home = [
    [38, 57, 62],
    [45, 55, 61],
    [38, 54, 62],
    [45, 57, 61],
    [47, 54, 62],
    [43, 55, 59],
  ]
  const chords = [
    ...home,
    [38, 57, 62],
    [45, 57, 61],
    ...home,
    [45, 55, 61],
    [38, 54, 57],
    [45, 55, 61],
    [38, 57, 62],
    [45, 55, 61],
    [38, 57, 62],
    [45, 55, 61],
    [47, 54, 62],
    [43, 55, 59],
    [45, 52, 61],
    ...home,
    [45, 55, 61],
    [38, 54, 57],
  ]
  chords.forEach(([root, mid, top], i) => {
    const t = i * 2
    add('bass', t, root < 40 ? root : root - 12, 1.8, 49 + i * 1.04)
    add('viola', t, mid, 1.88, 56 + i * 0.8)
    if (i >= 8) {
      add('cello', t, root + (root < 40 ? 12 : 0), 1.05, 76)
      add('pizz', t + 1, mid - 12, 0.7, 76)
      add(i < 24 ? 'horn' : 'clarinet', t, top, 1.8, i < 24 ? 49 : 69)
    }
    if (i >= 24 && i % 2 === 0) add('timpani', t, 38, 1.25, 74)
  })
  // Slight swells carry the line through the rests of the other sections.
  piece.notes.forEach((beat, i) => {
    const shape = 0.88 + 0.14 * Math.sin(((i % 16) * Math.PI) / 15)
    beat.forEach((note) => {
      note.velocity = Math.round(note.velocity * shape)
    })
  })
  add('timpani', 47, 45, 0.85, 76)
  add('cymbal', 48, 49, 2.5, 61)
  add('timpani', 62, 38, 2, 107)
  add('cymbal', 62, 49, 2, 72)
  return piece
}

function twinkle() {
  const { piece, add, lead, line } = score({
    id: 'twinkle',
    title: 'Twinkle, Twinkle',
    composer: 'Wolfgang Amadeus Mozart',
    movement: 'Variations in C · K. 265',
    bpm: 76,
    key: 'C major',
    beats: 48,
    meter: 4,
    difficulty: 'Beginner',
  })
  // The flute answers an octave above the clarinet.
  const theme: Line = [60, 60, 67, 67, 69, 69, [67, 2], 65, 65, 64, 64, 62, 62, [60, 2]]
  const answer: Line = [67, 67, 65, 65, 64, 64, [62, 2]]
  lead('clarinet', 0, theme, 111, 0, 0.88)
  lead('flute', 16, answer, 110, 12, 0.87)
  lead('violin', 24, answer, 86, 12, 0.9)
  lead('violin', 32, theme, 102, 12, 0.91)
  line('clarinet', 32, theme, 90)

  const c = [48, 52, 55]
  const f = [41, 53, 57]
  const g = [43, 53, 59]
  const home = [c, c, f, c, f, c, g, c]
  const away = [c, g, c, g]
  const chords = [...home, ...away, ...away, ...home]
  chords.forEach(([bass, mid, top], i) => {
    const t = i * 2
    add('cello', t, bass, 1.78, 70)
    add('viola', t, mid, 1.74, 57)
    add('pizz', t, bass, 0.53, t % 4 ? 64 : 78)
    add('pizz', t + 1, top, 0.48, 68)
    if (t >= 16 && t < 32) add('bassoon', t, top, 1.77, 56)
    if (t >= 32) add('horn', t, top, 1.86, 60)
  })
  return piece
}

function minuet() {
  const { piece, add, lead } = score({
    id: 'minuet',
    title: 'Minuet in G',
    composer: 'Christian Petzold',
    movement: 'BWV Anh. 114',
    bpm: 84,
    key: 'G major',
    beats: 48,
    meter: 3,
    difficulty: 'Beginner',
  })
  const eighths = (...pitches: number[]): Line => pitches.map((pitch) => [pitch, 0.5])
  const dance: Line = [
    74,
    ...eighths(67, 69, 71, 72),
    74,
    67,
    67,
    76,
    ...eighths(72, 74, 76, 78),
    79,
    67,
    67,
    72,
    ...eighths(74, 72, 71, 69),
    71,
    ...eighths(72, 71, 69, 67),
  ]
  lead('violin', 0, [...dance, 66, ...eighths(67, 69, 71, 67), 71, [69, 2]], 101, 0, 0.87)
  lead('flute', 24, [...dance, 69, ...eighths(71, 69, 67, 66), [67, 3]], 115, 0, 0.9)

  // A grounded first beat and two light, plucked responses mark the triangle.
  const bars = [
    [43, 59, 62],
    [47, 55, 62],
    [48, 55, 64],
    [47, 55, 62],
    [45, 57, 64],
    [40, 55, 59],
    [38, 57, 60],
    [38, 54, 62],
  ]
  for (const start of [0, 24]) {
    bars.forEach(([bass, lower, upper], i) => {
      const t = start + i * 3
      if (t === 45) {
        add('cello', t, 43, 2.87, 85)
        add('viola', t, 59, 2.74, 69)
        add('violin', t, 62, 2.74, 67)
        add('pizz', t, 55, 0.82, 84)
        return
      }
      add('cello', t, bass, 1.44, 88)
      if (start) add('bassoon', t, bass, 2.54, 58)
      for (const beat of [1, 2]) {
        add('pizz', t + beat, lower, 0.55, beat === 1 ? 78 : 68)
        add('viola', t + beat, upper, 0.62, beat === 1 ? 68 : 57)
      }
    })
  }
  return piece
}

function largo() {
  const { piece, add, lead, line } = score({
    id: 'largo',
    title: 'Largo',
    composer: 'Antonín Dvořák',
    movement: 'New World Symphony · II',
    bpm: 60,
    key: 'D major',
    beats: 48,
    meter: 4,
    difficulty: 'Beginner',
  })
  const dotted = (a: number, b: number): Line => [
    [a, 0.75],
    [b, 0.25],
  ]
  const call: Line = [...dotted(66, 69), 69, ...dotted(66, 64), 62]
  const theme: Line = [
    ...call,
    ...dotted(64, 66),
    ...dotted(69, 66),
    [64, 2],
    ...call,
    [64, 0.5],
    [66, 0.5],
    ...dotted(64, 62),
    [62, 2],
  ]
  const echo: Line = [
    ...dotted(71, 74),
    74,
    [73, 0.5],
    [69, 0.5],
    71,
    [71, 0.5],
    [74, 0.5],
    [73, 0.5],
    [69, 0.5],
    [71, 2],
  ]
  lead('clarinet', 0, theme, 109, 0, 0.98)
  lead('violin', 16, echo, 96, 0, 0.97)
  lead('violin', 24, echo, 86, 0, 0.97)
  line('flute', 24, echo, 67, 0, 0.94)
  lead('clarinet', 32, theme, 102, 0, 0.98)
  line('horn', 32, theme, 63, -12, 0.94)

  // Let the inner strings breathe in two-beat arcs. A quiet pizzicato marks
  // the intervening pulse even when the solo voice holds a long note.
  const d = [38, 54, 57]
  const a = [45, 52, 61]
  const g = [43, 55, 59]
  const passing = [42, 54, 57]
  const opening = [d, d, a, a, d, d, a, d]
  const middle = [g, passing, g, g]
  const closing = [d, [47, 54, 59], [40, 55, 59], a, passing, g, a, d]
  const chords = [...opening, ...middle, ...middle, ...closing]
  chords.forEach(([bass, inner, top], i) => {
    const t = i * 2
    const swell = 0.87 + 0.16 * Math.sin(((t % 16) * Math.PI) / 16)
    add('cello', t, bass, 1.95, 69 * swell)
    add('viola', t, inner, 1.93, 56 * swell)
    add('viola', t, top, 1.93, 55 * swell)
    if (t < 32) add('horn', t, top, 1.91, 43 * swell)
    if (t < 46) add('pizz', t + 1, bass + 12, 0.65, 51 * swell)
  })
  return piece
}

function night() {
  const { piece, add, lead, line } = score({
    id: 'night',
    title: 'Eine kleine Nachtmusik',
    composer: 'Wolfgang Amadeus Mozart',
    movement: 'Serenade No. 13 · I',
    bpm: 112,
    key: 'G major',
    beats: 80,
    meter: 4,
    difficulty: 'Intermediate',
  })
  const statement: Line = [
    79,
    [0, 0.5],
    [74, 0.5],
    79,
    [0, 0.5],
    [74, 0.5],
    [79, 0.5],
    [74, 0.5],
    [79, 0.5],
    [83, 0.5],
    86,
    0,
    84,
    [0, 0.5],
    [81, 0.5],
    84,
    [0, 0.5],
    [81, 0.5],
    [84, 0.5],
    [81, 0.5],
    [78, 0.5],
    [81, 0.5],
    74,
    0,
  ]
  const trill: Line = [
    [79, 0.125],
    [81, 0.125],
    [79, 0.25],
    [78, 0.5],
    [78, 1.5],
    [81, 0.5],
    [84, 0.5],
    [78, 0.5],
  ]
  const answer: Line = [
    79,
    [0, 0.5],
    [79, 0.5],
    83,
    [81, 0.5],
    [79, 0.5],
    ...trill,
    [81, 0.5],
    [79, 0.5],
    [79, 1.5],
    [83, 0.5],
    [81, 0.5],
    [79, 0.5],
    ...trill,
    [79, 0.5],
    [79, 0.5],
    [79, 0.25],
    [78, 0.25],
    [76, 0.25],
    [78, 0.25],
    [79, 0.5],
    [79, 0.5],
    [83, 0.25],
    [81, 0.25],
    [79, 0.25],
    [81, 0.25],
    [83, 0.5],
    [83, 0.5],
    [86, 0.25],
    [84, 0.25],
    [83, 0.25],
    [84, 0.25],
    86,
    0,
  ]

  for (const t of [0, 40]) {
    lead('violin', t, statement, 116, 0, 0.76)
    line('viola', t, statement, 98, -12, 0.71)
    line('cello', t, statement, 88, -24, 0.73)
    line('bass', t, statement, 74, -36, 0.69)
    if (t) line('horn', t, statement, 67, -24, 0.67)
    lead('violin', t + 16, answer, t ? 112 : 99, 0, 0.85)
    line(t ? 'flute' : 'clarinet', t + 16, answer, t ? 69 : 63, t ? 0 : -12, 0.86)
    for (let i = 0; i < 6; i++) {
      const time = t + 16 + 4 * i
      const dominant = i === 1 || i === 3
      const bass = dominant ? 38 : 43
      const inner = dominant ? [57, 60, 66] : [55, 59, 62]
      for (let j = 0; j < 4; j++) {
        if (i === 5 && j === 3) break
        add('pizz', time + j, bass + (j % 2 ? 12 : 0), 0.56, j % 2 ? 65 : 86)
        add('viola', time + j, inner[1], 0.55, 61)
        add('viola', time + j + 0.5, inner[2], 0.32, 52)
        add('cello', time + j, inner[0] - 12, 0.79, j % 2 ? 52 : 71)
      }
    }
  }
  add('horn', 78, 55, 0.96, 86)
  add('violin', 78, 79, 0.9, 96)
  add('timpani', 78, 43, 1.46, 85)
  return piece
}

function danube() {
  const { piece, add, lead, line } = score({
    id: 'danube',
    title: 'The Blue Danube',
    composer: 'Johann Strauss II',
    movement: 'Waltz No. 1 · Op. 314',
    bpm: 108,
    key: 'D major',
    beats: 96,
    meter: 3,
    difficulty: 'Intermediate',
  })
  // The three low notes lead into an answering pair, the second across a barline.
  const calls = [
    [62, 66, 69, 69, 81, 78],
    [62, 66, 69, 69, 81, 79],
    [61, 64, 71, 71, 83, 79],
    [61, 64, 71, 71, 83, 78],
    [62, 66, 69, 74, 86, 81],
    [62, 66, 69, 74, 86, 83],
  ]
  calls.forEach(([a, b, c, d, e, f], i) => {
    const t = i * 12
    const low: Line = [a, b, c, [d, 2]]
    const pair: Line = [e, e, 0, f, f, [0, 2]]
    lead('violin', t, low, 100, 0, 0.96)
    line(i % 2 ? 'clarinet' : 'horn', t, low, 82, i >= 4 ? -12 : 0)
    line('flute', t + 5, pair, 87, 0, 0.55)
    lead('violin', t + 5, pair, 93, 0, 0.64)
    line('clarinet', t + 5, pair, 63, -12, 0.62)
  })
  const cadence: Line = [
    76,
    80,
    83,
    83,
    78,
    78,
    0,
    80,
    81,
    [90, 3],
    0,
    86,
    78,
    [78, 2],
    76,
    [76, 2],
    81,
    74,
    [74, 2],
  ]
  lead('violin', 72, cadence, 104)
  line('clarinet', 72, cadence, 79, -12)
  line('flute', 81, cadence.slice(9), 74)
  const tonic = [38, 54, 57, 62]
  const dominant = [33, 55, 61, 64]
  const pivot = [37, 52, 55, 59]
  const chords = [
    tonic,
    tonic,
    tonic,
    tonic,
    tonic,
    dominant,
    dominant,
    dominant,
    pivot,
    dominant,
    dominant,
    dominant,
    pivot,
    tonic,
    tonic,
    tonic,
    tonic,
    tonic,
    tonic,
    tonic,
    tonic,
    tonic,
    [43, 55, 59, 62],
    [43, 55, 59, 62],
    [40, 52, 56, 59],
    [33, 54, 59, 62],
    [33, 52, 56, 59],
    tonic,
    tonic,
    dominant,
    dominant,
    tonic,
  ]
  chords.forEach(([bass, a, b, c], i) => {
    const t = i * 3
    add('bass', t, bass, 1.19, 80)
    add('cello', t, bass + 12, 0.91, 80)
    for (const j of [1, 2]) {
      add('pizz', t + j, a, 0.62, j === 1 ? 78 : 66)
      add('viola', t + j, b, 0.54, 62)
      add('viola', t + j, c, 0.5, 57)
    }
    if (i >= 24) add('horn', t, b, 2.73, 60)
    if (i % 8 === 0) add('timpani', t, 38, 0.96, 49)
  })
  add('cymbal', 93, 49, 2.5, 61)
  return piece
}

function spring() {
  const { piece, add, lead, line } = score({
    id: 'spring',
    title: 'Spring',
    composer: 'Antonio Vivaldi',
    movement: 'The Four Seasons · I',
    bpm: 120,
    key: 'E major',
    beats: 80,
    meter: 4,
    difficulty: 'Advanced',
  })
  const refrain: Line = [
    [80, 0.5],
    [80, 0.5],
    [80, 0.5],
    [78, 0.25],
    [76, 0.25],
    [83, 1.5],
    [83, 0.25],
    [81, 0.25],
  ]
  const turn: Line = [
    [80, 0.5],
    [81, 0.25],
    [83, 0.25],
    [81, 0.5],
    [80, 0.5],
  ]
  const reply: Line = [[83, 0.5], [81, 0.25], [80, 0.25], [81, 0.5], [83, 0.5], [85, 0.5], 83, [76, 0.5]]
  const resolve: Line = [[85, 0.5], 83, [81, 0.5], [80, 0.5], [78, 0.25], [76, 0.25], 78]

  // Fit the opening anacrusis to the first stroke, then alternate forte and piano.
  const pickup: Line = [[76, 0.5], [80, 0.5], [80, 0.5], [78, 0.25], [76, 0.25], ...refrain.slice(5)]
  for (const t of [0, 40]) {
    const high: Line = [...pickup, ...refrain, ...turn, [78, 0.5], [75, 0.5], [71, 0.5], [76, 0.5]]
    const soft: Line = [...refrain, ...refrain, ...turn, 78, 76]
    lead('violin', t, high, 111, 0, 0.81)
    line('viola', t, high, 88, -12, 0.82)
    if (t) line('flute', t, high, 69, 0, 0.79)
    lead('violin', t + 12, soft, 79, 0, 0.85)
    line('clarinet', t + 12, soft, 69, -12, 0.84)
    lead('violin', t + 24, [...reply, ...reply, ...resolve], 111, 0, 0.78)
    line('flute', t + 24, [...reply, ...reply, ...resolve], 78, 0, 0.78)
    lead('violin', t + 36, [80, 78, [76, 2]], 102)
    line('horn', t + 36, [68, 66, [64, 2]], 71)
    const roots = [40, 40, 35, 40, 40, 35, 45, 45, 35, 40]
    const harmony = [59, 59, 59, 59, 59, 59, 61, 61, 59, 56]
    roots.forEach((root, i) => {
      const at = t + 4 * i
      const level = i > 2 && i < 6 ? 53 : 77
      add('bass', at, root, 1.63, level + 3)
      add('bass', at + 2, i === 5 ? 40 : root, 1.32, level)
      add('horn', at, harmony[i], 2.77, level * 0.6)
      for (let j = 0; j < 4; j++) {
        const bass = (i === 5 && j === 3) || (i === 2 && j === 3) ? 40 : root
        add('cello', at + j, bass + 12, 0.62, level * (j % 2 ? 0.86 : 1))
        add('pizz', at + j + 0.5, harmony[i], 0.41, level * 0.8)
      }
    })
    add('timpani', t, 40, 1.1, 60)
    add('timpani', t + 38, 40, 1.5, t ? 91 : 62)
  }
  add('cymbal', 78, 49, 2, 75)
  return piece
}

function mountain() {
  const { piece, add, lead, line } = score({
    id: 'mountain',
    title: 'In the Hall of the Mountain King',
    composer: 'Edvard Grieg',
    movement: 'Peer Gynt Suite No. 1 · IV',
    bpm: 132,
    key: 'B minor',
    beats: 100,
    meter: 4,
    difficulty: 'Advanced',
  })
  const climbing: Line = [
    [47, 0.5],
    [49, 0.5],
    [50, 0.5],
    [52, 0.5],
    [54, 0.5],
    [50, 0.5],
    54,
    [53, 0.5],
    [49, 0.5],
    53,
    [52, 0.5],
    [48, 0.5],
    52,
    [47, 0.5],
    [49, 0.5],
    [50, 0.5],
    [52, 0.5],
    [54, 0.5],
    [50, 0.5],
    [54, 0.5],
    [59, 0.5],
  ]
  const phrase: Line = [
    ...climbing,
    [57, 0.5],
    [54, 0.5],
    [50, 0.5],
    [54, 0.5],
    57,
    0,
    ...climbing,
    [58, 0.5],
    [54, 0.5],
    [50, 0.5],
    [54, 0.5],
    59,
    0,
  ]
  // The second pass brings in clarinets. In the third, move up two octaves
  // with the flutes and double the density of the string accompaniment.
  for (const t of [0, 32, 64]) {
    const force = 55 + t * 0.78
    const lowVoice = t === 0 ? lead : line
    lowVoice('bassoon', t, phrase, force + 26, 0, 0.72)
    line('cello', t, phrase, force + 10, 0, 0.68)
    if (t) {
      line('clarinet', t, phrase, force, 12, 0.63)
      lead('violin', t, phrase, force, t === 32 ? 12 : 24, 0.72)
    }
    if (t === 64) {
      line('flute', t, phrase, force, 24, 0.7)
      line('horn', t, phrase, force * 0.85, 0, 0.7)
    }
    for (let j = 0; j < 32; j++) {
      const at = t + j
      const bass = j % 4 === 0 || j % 4 === 3 ? 35 : 42
      if (j % 2 === 0) add('bass', at, bass, 0.82, force * 0.82)
      else add('pizz', at, bass + 12, 0.56, force * 0.8)
      if (t) add('viola', at + 0.5, j % 2 ? 59 : 54, 0.34, force * 0.72)
      if (j % (t ? 4 : 8) === 0) add('timpani', at, 35, 0.88, force * 0.85)
      if (t === 64) {
        add('viola', at, 54, 0.29, 69)
        if (j >= 24) add('timpani', at + 0.5, j % 2 ? 35 : 42, 0.38, 66 + (j - 24) * 6)
      }
    }
  }
  for (const t of [96, 97, 98]) {
    const duration = t === 98 ? 2 : 1
    const length = duration * (t === 98 ? 0.92 : 0.49)
    add('bass', t, 35, length, 106)
    add('cello', t, 47, length, 112)
    add('viola', t, 62, length, 91)
    add('violin', t, 83, length, 105, duration)
    add('flute', t, 78, length, 84)
    add('horn', t, 54, length, 109)
    add('timpani', t, 35, length, 110)
  }
  add('cymbal', 98, 49, 2, 104)
  return piece
}

export const pieces: Piece[] = [joy(), twinkle(), minuet(), largo(), night(), danube(), spring(), mountain()]
for (const piece of pieces) {
  for (const notes of piece.notes) notes.sort((a, b) => a.offset - b.offset)
}
