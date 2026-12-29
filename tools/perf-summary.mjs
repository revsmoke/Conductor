const sorted = (a) => a.slice().sort((a, b) => a - b)
export const median = (a) => {
  const s = sorted(a)
  return (s[Math.floor((s.length - 1) / 2)] + s[Math.floor(s.length / 2)]) / 2
}
const p95 = (a) => sorted(a)[Math.ceil(a.length * 0.95) - 1]
export const round = (v) => Number(v.toFixed(3))
export function summarize(runs) {
  const summary = Object.fromEntries(
    ['homeBytes', 'setupMs', 'countInMs', 'drawCalls', 'fps', 'busyPct', 'fcpMs'].map((k) => [
      k,
      round(median(runs.map((x) => x[k]))),
    ]),
  )
  summary.cueP95Ms = p95(runs.flatMap((x) => x.cueMs))
  return summary
}
