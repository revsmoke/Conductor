// Each numbered beat is a turn at (x, y). Keep the incoming stroke's dominant
// axis clear even when the camera frame has a different aspect ratio.
type Turn = { x: number; y: number; cx: number; cy: number }
export const patterns = {
  1: [
    { x: 120, y: 158, cx: 120, cy: 93 },
    { x: 120, y: 28, cx: 120, cy: 93 },
  ],
  3: [
    { x: 79, y: 166, cx: 78, cy: 93 },
    { x: 188, y: 142, cx: 110, cy: 112 },
    { x: 130, y: 22, cx: 125, cy: 110 },
  ],
  4: [
    { x: 120, y: 166, cx: 118, cy: 94 },
    { x: 40, y: 134, cx: 97, cy: 117 },
    { x: 200, y: 134, cx: 119, cy: 77 },
    { x: 144, y: 22, cx: 135, cy: 119 },
  ],
}

export function guidePoint(turns: Turn[], step: number, fraction: number) {
  const { x, y, cx, cy } = turns[step]
  const from = turns.at(step - 1)!
  // Ease into the ictus so each turn is readable at camera frame rates.
  const t = (1 - Math.cos(fraction * Math.PI)) / 2
  const u = 1 - t
  return {
    x: u * u * from.x + 2 * u * t * cx + t * t * x,
    y: u * u * from.y + 2 * u * t * cy + t * t * y,
  }
}
