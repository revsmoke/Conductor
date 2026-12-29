import { useEffect, useRef } from 'react'
import { arrows, type Game } from './engine'
import type { Direction, Point, TrackingFrame } from './vision'
import { guidePoint, patterns } from './vision/patterns'

export function Pattern({ pattern, game, speed }: { pattern: Direction[]; game?: Game; speed: number }) {
  const len = pattern.length as keyof typeof patterns
  const turns = patterns[len]
  const dot = useRef<SVGCircleElement>(null)
  const group = useRef<SVGGElement>(null)
  useEffect(() => {
    let raf = 0
    const elements = Array.from(group.current!.querySelectorAll('path'))
    let previousPath = -1,
      previousRing = -1
    const start = performance.now()
    function frame() {
      const progress = ((performance.now() - start) * speed) / 60000
      const bounce = len === 1
      const index = game ? game.scheduled % len : Math.floor(progress) % len
      const fraction = game ? game.phase : progress % 1
      const path = bounce ? (fraction < 0.5 ? 1 : 0) : index
      const pos = bounce ? (fraction < 0.5 ? fraction * 2 : fraction * 2 - 1) : fraction
      const point = guidePoint(turns, path, pos)
      // Open the dot into a ring at a target, leaving the beat number legible
      // even when the ensemble is waiting for the player's cue.
      const ring = Math.max(0, 1 - 5 * Math.min(pos, 1 - pos))
      dot.current?.setAttribute('cx', String(point.x))
      dot.current?.setAttribute('cy', String(point.y))
      if (ring !== previousRing) {
        dot.current?.setAttribute('r', String(5 + 11 * ring))
        dot.current?.setAttribute('fill-opacity', String(1 - ring))
        previousRing = ring
      }
      if (path !== previousPath) {
        elements.forEach((el, i) => el.setAttribute('opacity', path === i ? '1' : '.35'))
        previousPath = path
      }
      raf = requestAnimationFrame(frame)
    }
    frame()
    return () => cancelAnimationFrame(raf)
  }, [game, speed, len, turns])
  return (
    <svg className="pattern" viewBox="0 0 240 190" aria-label={pattern.join(', ')}>
      <g ref={group}>
        {turns.map(({ x, y, cx, cy }, i) => {
          const from = turns.at(i - 1)!
          return (
            <path
              d={`M${from.x} ${from.y} Q${cx} ${cy} ${x} ${y}`}
              key={i}
              stroke="#f8d49b"
              fill="none"
              strokeWidth={2.5}
            />
          )
        })}
      </g>
      {turns.map(({ x, y }, i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={15} stroke="#ebc78b" fill="#26201d" />
          <text x={x} y={y + 5} textAnchor="middle" fill="#ffe9ce" fontSize="15">
            {i < len ? i + 1 : arrows.up}
          </text>
        </g>
      ))}
      <circle
        ref={dot}
        r="5"
        stroke="white"
        strokeWidth={2}
        fill="white"
        style={{ filter: 'drop-shadow(0 0 5px #fdba5a)' }}
      />
    </svg>
  )
}

export function drawHand(canvas: HTMLCanvasElement, frame: TrackingFrame) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width,
    h = canvas.height
  ctx.clearRect(0, 0, w, h)
  ctx.strokeStyle = ctx.fillStyle = '#fcd594'
  ctx.lineWidth = 3
  function line(points: Point[]) {
    ctx!.beginPath()
    points.forEach((p) => ctx!.lineTo(p.x * w, p.y * h))
    ctx!.stroke()
  }
  line(frame.arm)
  if (frame.landmarks.length === 21) {
    for (let i = 0; i < 5; i++) line([frame.landmarks[0], ...frame.landmarks.slice(4 * i + 1, 4 * i + 5)])
  }
  for (const p of [frame.other, frame.hand])
    if (p) {
      ctx.fillStyle = p === frame.other ? '#97d7c1' : '#fcd594'
      ctx.beginPath()
      ctx.arc(p.x * w, p.y * h, 9, 0, 2 * Math.PI)
      ctx.fill()
    }
}
