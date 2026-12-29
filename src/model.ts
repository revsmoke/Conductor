import { Orchestra, pieces, type Piece, type TakeBeat } from './audio'

export const ensemble = new Orchestra()
export const halls = [
  {
    name: 'Vienna Philharmonic',
    place: 'Musikverein, Vienna',
    color: 'Warm strings · Long reverb',
    reverb: 0.46,
    mix: { strings: 1, woodwinds: 0.8, brass: 0.74, percussion: 0.72 },
  },
  {
    name: 'Berlin Philharmonic',
    place: 'Philharmonie Berlin',
    color: 'Full brass · Clear attacks',
    reverb: 0.28,
    mix: { strings: 0.85, woodwinds: 0.74, brass: 1, percussion: 0.94 },
  },
  {
    name: 'London Symphony Orchestra',
    place: 'Barbican Hall, London',
    color: 'Bright winds · Dry acoustics',
    reverb: 0.19,
    mix: { strings: 0.76, woodwinds: 1, brass: 0.78, percussion: 0.86 },
  },
  {
    name: 'New York Philharmonic',
    place: 'David Geffen Hall, New York',
    color: 'Strong percussion · Balanced reverb',
    reverb: 0.35,
    mix: { strings: 0.83, woodwinds: 0.84, brass: 0.9, percussion: 1 },
  },
]
export const byId = (id: string) => pieces.find((p) => p.id === id) ?? pieces[0]
export const art = (p: Piece) => '/art/' + p.id + '.webp'
export const duration = (seconds: number) =>
  Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
export const lessons = [
  {
    id: 'pulse',
    title: 'Find the pulse',
    piece: 'joy',
    beats: 16,
    bpm: 66,
    info: 'Mark a steady beat. Lift your right hand, then bring it down on each click. Let your wrist rebound gently between beats.',
    goal: 'Land a downstroke on every click.',
  },
  {
    id: 'four',
    title: 'Conduct in four',
    piece: 'joy',
    beats: 24,
    bpm: 76,
    info: 'Trace four points with your right hand. Drop straight down, move left across your body, sweep right, then lift back to the top. Change direction on the click.',
    goal: 'Down, left, right, up. Repeat for six bars.',
  },
  {
    id: 'three',
    title: 'Shape a waltz',
    piece: 'danube',
    beats: 24,
    bpm: 84,
    info: 'Give the first beat a little weight. Bounce to your right on two and lift on three. Keep the three beats evenly spaced.',
    goal: 'Down, right, up. Repeat for eight bars.',
  },
  {
    id: 'swell',
    title: 'Lead a crescendo',
    piece: 'spring',
    beats: 32,
    bpm: 90,
    info: 'Start softly. Raise your left hand gradually to bring out the orchestra, then lower it to ease back. Without a camera, use W and S or the dynamics slider.',
    goal: 'Follow the gold volume target while beating four.',
  },
]
export type Lesson = (typeof lessons)[number]
export type Settings = {
  volume: number
  mute: boolean
  hall: number
  click: boolean
  guide: boolean
  cameraView: boolean
  follow: boolean
  noteNames: boolean
}
export const defaults: Settings = {
  volume: 0.78,
  mute: false,
  hall: 0,
  click: false,
  guide: true,
  cameraView: true,
  follow: false,
  noteNames: true,
}
export type Session = { piece: Piece; lesson?: Lesson }
export type Result = {
  id: string
  lesson?: string
  date: number
  hall: number
  accuracy: number
  streak: number
  hits: number
  score: number
  xp: number
  take: TakeBeat[]
  errors: number[]
  correct: number
  challenge: boolean
}
export const grade = (acc: number) =>
  acc >= 94 ? 'S' : acc >= 85 ? 'A' : acc >= 75 ? 'B' : acc >= 60 ? 'C' : 'D'
export const read = <T>(key: string, initial: T): T => {
  try {
    return JSON.parse(localStorage.getItem('maestro.' + key) ?? 'null') ?? initial
  } catch {
    return initial
  }
}
export function save(key: string, value: unknown) {
  try {
    localStorage.setItem('maestro.' + key, JSON.stringify(value))
  } catch {
    /* Private sessions can still play. */
  }
}
export function applySettings(settings: Settings) {
  const preset = halls[settings.hall]
  ensemble.setVolume(settings.mute ? 0 : settings.volume)
  ensemble.setMix(preset.mix)
  ensemble.setReverb(preset.reverb)
}
export const clamp = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, v))
