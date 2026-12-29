import { useEffect, useRef } from 'react'
import { arrows, type Game } from './engine'
import type { Direction, Point, TrackingFrame } from './vision'

const shapes = {
  1: [
    [120, 158],
    [120, 28],
  ],
  3: [
    [86, 160],
    [200, 114],
    [86, 28],
  ],
  4: [
    [120, 162],
    [29, 109],
    [211, 109],
    [120, 24],
  ],
}
const curves = {
  1: ['M120 28 L120 158', 'M120 158 L120 28'],
  3: ['M86 28 Q72 90 86 160', 'M86 160 Q129 80 200 114', 'M200 114 Q111 129 86 28'],
  4: [
    'M120 24 Q134 101 120 162',
    'M120 162 Q102 93 29 109',
    'M29 109 Q115 68 211 109',
    'M211 109 Q135 113 120 24',
  ],
}
export function Pattern({ pattern, game, speed }: { pattern: Direction[]; game?: Game; speed: number }) {
  const len = pattern.length as 1 | 3 | 4
  const paths = curves[len]
  const dot = useRef<SVGCircleElement>(null)
  const group = useRef<SVGGElement>(null)
  useEffect(() => {
    let raf = 0
    const elements = Array.from(group.current!.querySelectorAll('path'))
    const lengths = elements.map((p) => p.getTotalLength())
    const start = performance.now()
    function frame() {
      const progress = ((performance.now() - start) * speed) / 60000
      const bounce = len === 1
      const index = game ? game.scheduled % len : Math.floor(progress) % len
      const fraction = game ? game.phase : progress % 1
      const path = bounce ? (fraction < 0.5 ? 1 : 0) : index
      const pos = bounce ? (fraction * 2) % 1 : fraction
      const point = elements[path].getPointAtLength(pos * lengths[path])
      dot.current?.setAttribute('cx', String(point.x))
      dot.current?.setAttribute('cy', String(point.y))
      elements.forEach((el, i) => el.setAttribute('opacity', path === i ? '1' : '.35'))
      raf = requestAnimationFrame(frame)
    }
    frame()
    return () => cancelAnimationFrame(raf)
  }, [game, speed, len])
  return (
    <svg className="pattern" viewBox="0 0 240 190" aria-label={pattern.join(', ')}>
      <g ref={group}>
        {paths.map((p, i) => (
          <path d={p} key={i} stroke="#f8d49b" fill="none" strokeWidth={2.5} />
        ))}
      </g>
      {shapes[len].map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={15} stroke="#ebc78b" fill="#26201d" />
          <text x={x} y={y + 5} textAnchor="middle" fill="#ffe9ce" fontSize="15">
            {i < len ? i + 1 : arrows.up}
          </text>
        </g>
      ))}
      <circle ref={dot} r="7" fill="white" style={{ filter: 'drop-shadow(0 0 5px #fdba5a)' }} />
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
      ctx.beginPath()
      ctx.arc(p.x * w, p.y * h, 9, 0, 2 * Math.PI)
      ctx.fill()
    }
}
