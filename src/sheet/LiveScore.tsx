import { memo, useSyncExternalStore } from 'react'
import type { Piece } from '../audio'
import { Staff } from '../notation/Staff'

const compact = matchMedia(
  '(max-width: 880px), (max-height: 550px), (max-width: 1030px) and (max-height: 650px)',
)
const listen = (change: () => void) => {
  compact.addEventListener('change', change)
  return () => compact.removeEventListener('change', change)
}
const isCompact = () => compact.matches

type Props = { piece: Piece; beat: number; end: number; names: boolean; counting: boolean }
export default memo(function LiveScore({ piece, beat, end, names, counting }: Props) {
  const bars = useSyncExternalStore(listen, isCompact) ? 1 : 2
  if (counting) return null
  const size = piece.meter * bars
  const start = Math.floor(Math.max(beat, 0) / size) * size
  return (
    <div className="live-score" data-beat={beat}>
      <Staff piece={piece} start={start} bars={bars} end={end} names={names} active={beat} />
    </div>
  )
})
