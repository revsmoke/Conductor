// Optional editorial step. Never run as part of a build or on a player's device.
// node --env-file=.env.local --import tsx tools/mark-scores.mjs --generate
import { writeFile } from 'node:fs/promises'
import { pieces } from '../src/audio/scores.ts'

if (process.argv[2] !== '--generate' || !process.env.OPENAI_API_KEY?.trim()) {
  throw new Error('Pass --generate and set OPENAI_API_KEY to prepare fresh Astra rehearsal marks.')
}
const studies = pieces.map(({ id, title, meter, melody, beats, bpm }) => ({
  id,
  title,
  meter,
  bpm,
  groups: Array.from({ length: Math.ceil(beats / (meter * 4)) }, (_, i) =>
    melody.filter(({ at }) => Math.floor(at / (meter * 4)) === i).map((n) => [n.pitch, n.duration]),
  ),
}))

const response = await fetch('https://api.openai.com/v1/responses', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Authorization: 'Bearer ' + process.env.OPENAI_API_KEY.trim(),
  },
  signal: AbortSignal.timeout(90000),
  body: JSON.stringify({
    model: 'gpt-6.3-astra',
    store: false,
    reasoning: { effort: 'low' },
    max_output_tokens: 6000,
    instructions: `Prepare rehearsal annotations for The Podium's beginner conducting sheet music. Each study provides groups of up to four bars in order, with [MIDI pitch, duration in beats] and pitch 0 for a rest. Read this arrangement. For each group choose an expressive starting dynamic and one friendly, very short physical conducting suggestion specific to that part of the melody or rhythm. Vary the tips. A player always marks every main beat with the right hand, even through rests or long notes. Never ask to mark subdivisions or skip a beat. The left hand height controls volume. Make suggestions usable without a camera, no promises about game effects. Use plain English, 5 to 12 words, no colons or semicolons. No new music. Return only a JSON object keyed by the study id. Each value is an array with exactly one {"dynamic":"mp","cue":"..."} per supplied group, in order. Allowed dynamic values are p, mp, mf, f.`,
    input: JSON.stringify(studies),
  }),
})
if (!response.ok) throw new Error('Astra request failed (HTTP ' + response.status + ')')
const data = await response.json()
const result = data.output?.flatMap((item) => item.content ?? []).find((c) => c.type === 'output_text')?.text
if (!result || data.status !== 'completed') throw new Error('Missing Astra response')
const parsed = JSON.parse(result)
const marks = {}
for (const { id, groups } of studies) {
  if (!Array.isArray(parsed[id]) || parsed[id].length !== groups.length)
    throw new Error('Wrong number of marks for ' + id)
  marks[id] = parsed[id].map(({ dynamic, cue }) => {
    if (
      !['p', 'mp', 'mf', 'f'].includes(dynamic) ||
      typeof cue !== 'string' ||
      !cue.trim() ||
      cue.length > 110
    )
      throw new Error('Invalid mark for ' + id)
    return { dynamic, cue: cue.trim() }
  })
}
await writeFile(new URL('../src/sheet/markings.json', import.meta.url), JSON.stringify(marks, null, 2) + '\n')
console.log('Review src/sheet/markings.json before publishing.')
