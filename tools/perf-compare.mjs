// Compare the measurements from two tools/perf.mjs runs without rounding decisions.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { summarize } from './perf-summary.mjs'

const [a, b] = process.argv.slice(2)
if (!a || !b) throw Error('Usage: node tools/perf-compare.mjs BEFORE.json AFTER.json')
const [before, after] = [a, b].map((f) => JSON.parse(readFileSync(f, 'utf8')))
assert.deepEqual(
  before.metadata,
  after.metadata,
  'Use matching hardware, browser version and test conditions',
)
assert.equal(before.runs.length, after.runs.length, 'Use equal counts of cold browser contexts')
for (const r of [...before.runs, ...after.runs]) {
  assert.equal(r.gpu, before.runs[0].gpu, 'Renderer changed during test')
  assert.equal(r.rate, before.runs[0].rate, 'Audio sample rate changed during test')
}
for (const run of [before, after]) {
  assert.ok(run.runs.length && run.runs.every((r) => r.cueMs.length === 8 && r.cueMs.every((t) => t >= 0)))
  assert.deepEqual(summarize(run.runs), run.summary, 'Summary differs from raw trial values')
}
const budgets = { homeBytes: 2_000_000, setupMs: 350, countInMs: 350, drawCalls: 100, cueP95Ms: 15 }
const rows = []
for (const [metric, budget] of Object.entries(budgets)) {
  const from = before.summary[metric]
  const to = after.summary[metric]
  const target = Math.min(budget, from * 0.75)
  rows.push({
    metric,
    before: from,
    after: to,
    budget,
    'change target': Number((from * 0.75).toFixed(5)),
    reduction: ((1 - to / from) * 100).toFixed(1) + '%',
    pass: to <= target,
  })
}
console.table(rows)
const guards = [before, after].map(({ summary, runs }, i) => ({
  build: i ? 'after' : 'before',
  fcpMs: summary.fcpMs,
  fps: summary.fps,
  busyPct: summary.busyPct,
  streaks: runs.map((r) => r.streak).join(' '),
  pass: summary.fcpMs <= 1500 && summary.fps >= 30 && runs.every((r) => r.streak === 8),
}))
console.table(guards)
if (rows.some((r) => !r.pass) || !guards[1].pass) process.exitCode = 1
