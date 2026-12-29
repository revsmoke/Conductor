import type { Piece, MelodyNote } from '../audio'

// Geometry is in SVG units. A line or space advances a note by four units.
export const top = 36
export const middle = top + 16
export const bottom = top + 32
export const step = 4

const signatures: Record<string, number> = {
  'C major': 0,
  'G major': 1,
  'D major': 2,
  'B minor': 2,
  'E major': 4,
}
const pitches = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']

// Each written accidental lasts until the barline, in that octave only.
function spell(bass: boolean, sharps: number) {
  const signature = 'FCGDAEB'.slice(0, sharps)
  const alterations = new Map<number, boolean>()
  return (pitch: number) => {
    if (!pitch) return { name: '', y: middle, accidental: '' }
    const name = pitches[pitch % 12]
    const degree = 7 * Math.floor(pitch / 12) + 'CDEFGAB'.indexOf(name[0])
    const sharp = name.endsWith('♯')
    const previous = alterations.get(degree) ?? signature.includes(name[0])
    alterations.set(degree, sharp)
    // Top line is F5 in the treble clef or A3 in the bass clef.
    const y = top + ((bass ? 33 : 45) - degree) * step
    const accidental = sharp === previous ? '' : sharp ? '♯' : '♮'
    return { name, y, accidental }
  }
}

type Written = MelodyNote &
  ReturnType<ReturnType<typeof spell>> & {
    left: number
    right: number
    x: number
    levels: number
    stem?: { x: number; y: number; up: boolean; flagged: boolean }
  }

// Beam short notes within the conductor's quarter-note pulse. The outer
// beam stays straight and the shortest stem still clears all inner beams.
function stems(group: Written[], beams: string[]) {
  const first = group[0]
  const last = group.at(-1)!
  const up = group.reduce((total, note) => total + note.y - middle, 0) > 0
  const direction = up ? -1 : 1
  const levels = Math.max(...group.map((n) => n.levels))
  const rise = Math.max(-6, Math.min(6, (last.y - first.y) * 0.4))
  const slant = (n: Written) => (rise * (n.x - first.x)) / (last.x - first.x || 1)
  const extreme = up ? Math.min : Math.max
  const distance = 27 + Math.max(0, levels - 1) * 3
  const base = extreme(middle, ...group.map((n) => n.y - slant(n) + direction * distance))
  group.forEach((n) => {
    n.stem = {
      up,
      x: n.x - direction * 4.2,
      y: base + slant(n),
      flagged: first === last && levels > 0,
    }
  })
  if (first === last) return
  for (let level = 1; level <= levels; level++) {
    for (let i = 0; i < group.length; i++) {
      const n = group[i]
      if (n.levels < level) continue
      const a = n.stem!
      const left = group[i - 1]
      const right = group[i + 1]
      const full = right?.levels >= level
      if (!full && left?.levels >= level) continue
      // Partial beams point inwards for a sixteenth next to an eighth.
      const b = (full ? right : (left ?? right)).stem!
      const fraction = full ? 1 : Math.min(0.44, 8 / Math.abs(a.x - b.x))
      const y = a.y - direction * (level - 1) * 5.8
      beams.push(
        `M${a.x} ${y}L${a.x + (b.x - a.x) * fraction} ${y + (b.y - a.y) * fraction}v${-direction * 3.6}L${a.x} ${y - direction * 3.6}Z`,
      )
    }
  }
}

function writeBar(notes: MelodyNote[], x: number, width: number, bass: boolean, sharps: number) {
  const pitchAt = spell(bass, sharps)
  const spaced = notes.map((note) => {
    const pitch = pitchAt(note.pitch)
    const weight = Math.sqrt(note.duration)
    const extra = pitch.accidental ? 8 : 0
    const min = (pitch.name.length > 1 ? 19 : 15) + extra
    return { note, pitch, weight, min, extra }
  })
  const free = width - spaced.reduce((sum, n) => sum + n.min, 0) - 6
  const unit = free / spaced.reduce((sum, n) => sum + n.weight, 0)
  let left = x + 3
  const written: Written[] = spaced.map(({ note, pitch, weight, min, extra }) => {
    const room = min + weight * unit
    const center = left + (min + extra) / 2 + Math.min(12, weight * unit * 0.28)
    const right = left + room
    const levels = Math.max(0, Math.ceil(-Math.log2(note.duration)))
    const result = { ...note, ...pitch, left, right, x: center, levels }
    left = right
    return result
  })
  const beams: string[] = []
  for (let i = 0; i < written.length;) {
    const n = written[i++]
    if (!n.pitch || n.duration >= 4) continue
    const group = [n]
    if (n.levels) {
      while (written[i]?.pitch && written[i].levels && Math.floor(written[i].at) === Math.floor(n.at)) {
        group.push(written[i++])
      }
    }
    stems(group, beams)
  }
  return { notes: written, beams: beams.join('') }
}

export function engrave(piece: Piece, start: number, bars: number, end = piece.beats) {
  const meter = piece.meter
  const stop = Math.min(piece.beats, end, start + bars * meter)
  const line = piece.melody.filter((n) => n.at < stop && n.at + n.duration > start)
  const bass = line.some((n) => n.pitch > 0 && n.pitch < 55)
  const sharps = signatures[piece.key] ?? 0
  const header = 52 + sharps * 8.8
  const width = 84 + 218 * bars
  const barWidth = (width - header - 4) / bars
  const measures = []
  for (let at = start; at < stop; at += meter) {
    // A rest may straddle a barline. The melody uses the written duration,
    // independent of each instrument's sounding length and articulation.
    const right = Math.min(stop, at + meter)
    const notes = line
      .filter((n) => n.at < right && n.at + n.duration > at)
      .map((n) => {
        const onset = Math.max(at, n.at)
        return { at: onset, pitch: n.pitch, duration: Math.min(n.at + n.duration, right) - onset }
      })
    const x = header + ((at - start) / meter) * barWidth
    measures.push({
      at,
      x,
      end: x + barWidth,
      closing: right === end,
      ...writeBar(notes, x, barWidth, bass, sharps),
    })
  }
  // The darker cursor advances beat by beat within a held note. A lighter
  // tint keeps its notehead visible for the full written duration.
  const cursors = new Map<number, { x: number; width: number; left: number; right: number }>()
  for (const bar of measures) {
    for (let i = bar.at; i < Math.min(bar.at + meter, stop); i++) {
      const group = bar.notes.filter((n) => n.at < i + 1 && n.at + n.duration > i)
      const first = group[0]
      const last = group.at(-1)!
      const x = first.left + ((first.right - first.left) * (i - first.at)) / first.duration
      const endX = last.left + ((last.right - last.left) * (i + 1 - last.at)) / last.duration
      cursors.set(i, { x, width: endX - x, left: first.left, right: last.right })
    }
  }
  return { width, header, sharps, bass, measures, cursors, stop }
}

export type SymbolNote = Written
