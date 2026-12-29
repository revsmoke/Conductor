import { memo, useMemo } from 'react'
import type { Piece } from '../audio'
import { glyphLicense, glyphs } from './glyphs'
import { bottom, engrave, middle, top, type SymbolNote } from './layout'

type Props = {
  piece: Piece
  /** First beat of the system, zero-based and aligned to a bar. */
  start: number
  bars: number
  /** Optional exclusive end of a lesson excerpt, in absolute beats. */
  end?: number
  active?: number
  names?: boolean
}

const ink = '#251d18'
const accent = '#8c3612'

function Glyph({ symbol, x, y }: { symbol: keyof typeof glyphs; x: number; y: number }) {
  return <path d={glyphs[symbol]} transform={`translate(${x} ${y}) scale(.032 -.032)`} />
}

function Mark({ n }: { n: SymbolNote }) {
  const { x, y, duration, stem, accidental } = n
  if (!n.pitch) {
    const rest =
      duration >= 4
        ? 'restWhole'
        : duration >= 2
          ? 'restHalf'
          : duration >= 1
            ? 'restQuarter'
            : duration >= 0.5
              ? 'rest8th'
              : 'rest16th'
    return <Glyph symbol={rest} x={x - 4.4} y={duration >= 4 ? middle - 8 : middle} />
  }
  const whole = duration >= 4
  const ledgers = []
  for (let row = top - 8; row >= y; row -= 8) ledgers.push(row)
  for (let row = bottom + 8; row <= y; row += 8) ledgers.push(row)
  const dotted = [0.375, 0.75, 1.5, 3].includes(duration)
  return (
    <>
      {ledgers.map((row) => (
        <rect key={row} x={x - 8} y={row - 0.6} width={16} height={1.2} />
      ))}
      {accidental && (
        <Glyph
          symbol={accidental === '♯' ? 'accidentalSharp' : 'accidentalNatural'}
          x={x - (accidental === '♯' ? 15 : 13)}
          y={y}
        />
      )}
      <Glyph
        symbol={whole ? 'noteheadWhole' : duration >= 2 ? 'noteheadHalf' : 'noteheadBlack'}
        x={x - (whole ? 6.75 : 4.72)}
        y={y}
      />
      {stem && (
        <>
          <path
            d={`M${stem.x} ${y + (stem.up ? -1 : 1)}V${stem.y}`}
            stroke="currentColor"
            strokeWidth="1.1"
          />
          {stem.flagged && (
            <Glyph
              symbol={
                stem.up
                  ? n.levels === 1
                    ? 'flag8thUp'
                    : 'flag16thUp'
                  : n.levels === 1
                    ? 'flag8thDown'
                    : 'flag16thDown'
              }
              x={stem.x - 0.52}
              y={stem.y}
            />
          )}
        </>
      )}
      {dotted && <circle cx={x + 9} cy={y - ((y - top) % 8 === 0 ? 4 : 0)} r={1.55} />}
    </>
  )
}

const Note = memo(function Note({ n, active, names }: { n: SymbolNote; active: boolean; names: boolean }) {
  return (
    <g data-at={n.at} data-pitch={n.pitch} color={active ? accent : ink} fill="currentColor">
      <Mark n={n} />
      {names && n.pitch > 0 && (
        <text
          className="staff-name"
          textAnchor="middle"
          fontSize={12}
          fontWeight={active ? 800 : 600}
          fill={active ? accent : '#5a4b40'}
          x={n.x}
          y={103}
        >
          {n.name}
        </text>
      )}
    </g>
  )
})

/** A single concert-pitch melody system. Only the cursor and affected
 * notes need to change when the conductor advances to another beat. */
export const Staff = memo(function Staff({ piece, start, bars, end, active = -1, names = false }: Props) {
  const system = useMemo(() => engrave(piece, start, bars, end), [piece, start, bars, end])
  const { width, header, measures, bass, sharps, cursors } = system
  const beat = Math.floor(active)
  const cursor = cursors.get(beat)
  const desc = useMemo(
    () =>
      measures
        .map(
          (bar) =>
            'Bar ' +
            (1 + bar.at / piece.meter) +
            '. ' +
            bar.notes
              .map((n) => (n.name || 'Rest') + ' for ' + n.duration + (n.duration === 1 ? ' beat' : ' beats'))
              .join(', '),
        )
        .join('. '),
    [measures, piece.meter],
  )
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className="staff-system"
      data-start={start}
      data-active={cursor ? beat : undefined}
      viewBox={`0 0 ${width} ${names ? 110 : 95}`}
      width="100%"
      style={{ display: 'block', fontFamily: '"DM Sans Variable", sans-serif' }}
      role="img"
      aria-label={`${piece.title}, ${piece.key}, ${piece.meter}/4. ${desc}`}
      fill={ink}
    >
      <metadata>{glyphLicense}</metadata>
      {cursor && (
        <g fill="#f3c371">
          <rect
            x={cursor.left}
            width={cursor.right - cursor.left}
            y={2}
            height={names ? 106 : 91}
            rx={5}
            fillOpacity={0.28}
          />
          <rect
            className="staff-cursor"
            x={cursor.x}
            width={cursor.width}
            y={2}
            height={names ? 106 : 91}
            rx={5}
            fillOpacity={0.59}
          />
        </g>
      )}
      {[0, 1, 2, 3, 4].map((row) => (
        <path
          key={row}
          d={`M2 ${top + row * 8}H${measures.at(-1)?.end ?? width}`}
          stroke={ink}
          strokeOpacity={0.74}
          strokeWidth={0.85}
        />
      ))}
      <Glyph symbol={bass ? 'fClef' : 'gClef'} x={5} y={bass ? top + 8 : bottom - 8} />
      {[0, 12, -4, 8].slice(0, sharps).map((dy, i) => (
        <Glyph key={dy} symbol="accidentalSharp" x={30 + i * 8.8} y={top + dy + (bass ? 8 : 0)} />
      ))}
      <Glyph
        symbol={piece.meter === 3 ? 'timeSig3' : 'timeSig4'}
        x={header - (piece.meter === 3 ? 17 : 18)}
        y={top + 8}
      />
      <Glyph symbol="timeSig4" x={header - 18} y={top + 24} />
      {measures.map((bar) => (
        <g key={bar.at} data-bar={1 + bar.at / piece.meter}>
          <text x={bar.x} y={15} textAnchor="middle" fill="#76604b" fontSize={10} fontWeight={600}>
            {1 + bar.at / piece.meter}
          </text>
          {bar.notes.map((n) => (
            <Note
              key={n.at}
              n={n}
              names={names}
              active={!!cursor && n.at < beat + 1 && n.at + n.duration > beat}
            />
          ))}
          <path d={bar.beams} />
          <rect x={bar.end - 1} y={top} width={bar.closing ? 3 : 1} height={32} />
          {bar.closing && <rect x={bar.end - 5} y={top} width={1} height={32} />}
        </g>
      ))}
    </svg>
  )
})
