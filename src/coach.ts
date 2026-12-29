// Reversible prediction on the 16-bit game mix. PCM bass and sustained notes
// have small second differences. Group high bytes so gzip can exploit this.
// The WAV header and every original sample survive the round trip.
export async function packTake(wav: Blob) {
  if (typeof CompressionStream === 'undefined' || wav.size < 48044) return wav
  const data = await wav.arrayBuffer()
  const src = new DataView(data)
  const packed = new Uint8Array(data.byteLength)
  packed.set(new Uint8Array(data, 0, 44))
  const n = (packed.length - 44) / 2
  let prev = 0,
    slope = 0
  for (let i = 0; i < n; i++) {
    const value = src.getInt16(44 + i * 2, true)
    const step = value - prev
    const delta = step - slope
    packed[44 + i] = delta
    packed[44 + n + i] = delta >> 8
    slope = step
    prev = value
  }
  const stream = new Blob([packed]).stream().pipeThrough(new CompressionStream('gzip'))
  const zipped = await new Response(stream).blob()
  return zipped.size < wav.size ? zipped.slice(0, zipped.size, 'application/octet-stream') : wav
}

export async function readReview(r: Response, write: (text: string) => void) {
  if (!r.ok || !r.body) throw Error('No review')
  if (r.headers.get('content-type')?.includes('application/json')) {
    const data = await r.json()
    if (typeof data.feedback !== 'string' || !data.feedback.trim()) throw Error('Empty review')
    return write(data.feedback)
  }
  const reader = r.body.getReader()
  const decoder = new TextDecoder()
  let line = '',
    text = ''
  try {
    while (true) {
      const part = await reader.read()
      if (part.done) throw Error('Incomplete review')
      line += decoder.decode(part.value, { stream: true })
      const lines = line.split('\n')
      line = lines.pop()!
      for (const event of lines) {
        const data = JSON.parse(event)
        if (data.done && text.trim()) return
        if (typeof data.delta !== 'string') throw Error('Review stopped')
        text += data.delta
        write(text)
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}
