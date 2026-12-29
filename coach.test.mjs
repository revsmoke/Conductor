import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createCoach } from './coach.mjs'

test('Coach accepts only bounded same-origin audio from an identified study', async (t) => {
  let payload
  const handler = createCoach('test-only', async (_, options) => {
    payload = JSON.parse(options.body)
    return Response.json({ output: [{ content: [{ type: 'output_text', text: 'test feedback' }] }] })
  })
  const server = createServer(handler)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port + '/api/listen?accuracy=91&hits=15&beats=16&piece='
  const body = Buffer.alloc(48044)
  const headers = { 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'audio/wav' }
  const request = (p = 'joy') => fetch(url + p, { method: 'POST', headers, body })
  assert.equal((await request()).status, 400)
  body.write('RIFF')
  body.writeUInt32LE(body.length - 8, 4)
  body.write('WAVEfmt ', 8)
  body.writeUInt32LE(16, 16)
  body.writeUInt16LE(1, 20)
  body.writeUInt16LE(1, 22)
  body.writeUInt32LE(24000, 24)
  body.writeUInt32LE(48000, 28)
  body.writeUInt16LE(2, 32)
  body.writeUInt16LE(16, 34)
  body.write('data', 36)
  body.writeUInt32LE(body.length - 44, 40)
  assert.equal((await request('not_a_piece')).status, 400)
  headers['Sec-Fetch-Site'] = 'cross-site'
  assert.equal((await request()).status, 403)
  headers['Sec-Fetch-Site'] = 'same-origin'
  const r = await request()
  assert.equal(r.status, 200)
  assert.deepEqual(await r.json(), { feedback: 'test feedback' })
  assert.equal(payload.model, 'gpt-6.3-astra')
  assert.equal(payload.store, false)
  assert.equal(payload.input[0].content[1].audio_url, 'data:audio/wav;base64,' + body.toString('base64'))
  for (const id of ['twinkle', 'minuet', 'largo']) assert.equal((await request(id)).status, 200)
  assert.equal((await request()).status, 429)
})

test('lossless coach uploads, UTF-8 streaming, bounded decode and interrupted responses', async (t) => {
  const { packTake, readReview } = await import('./src/coach.ts')
  const { gzipSync } = await import('node:zlib')
  const wave = Buffer.alloc(48044)
  wave.write('RIFF')
  wave.writeUInt32LE(wave.length - 8, 4)
  wave.write('WAVEfmt ', 8)
  wave.writeUInt32LE(16, 16)
  wave.writeUInt16LE(1, 20)
  wave.writeUInt16LE(1, 22)
  wave.writeUInt32LE(24000, 24)
  wave.writeUInt32LE(48000, 28)
  wave.writeUInt16LE(2, 32)
  wave.writeUInt16LE(16, 34)
  wave.write('data', 36)
  wave.writeUInt32LE(48000, 40)
  for (let i = 0; i < 24000; i++) wave.writeInt16LE(((i % 21) - 10) * 3072, 44 + i * 2)
  wave.writeInt16LE(-32768, 44)
  wave.writeInt16LE(32767, 46)
  let calls = 0
  const handler = createCoach('fake', async (_, options) => {
    calls++
    const data = JSON.parse(options.body)
    assert.equal(data.input[0].content[1].audio_url, 'data:audio/wav;base64,' + wave.toString('base64'))
    assert.equal(data.stream, true)
    const events = [
      { type: 'response.created', private: 'secret' },
      { type: 'response.output_text.delta', delta: 'At 0:05, ' },
      { type: 'response.output_text.delta', delta: 'lift gently 🎵' },
      { type: calls === 1 ? 'response.completed' : 'response.incomplete', private: 'secret' },
    ]
    const chunk = Buffer.from(
      events.map((e) => 'event: ' + e.type + '\r\ndata: ' + JSON.stringify(e) + '\r\n\r\n').join(''),
    )
    const stream = new ReadableStream({
      start(c) {
        for (let i = 0; i < chunk.length; i += 3) c.enqueue(chunk.subarray(i, i + 3))
        c.close()
      },
    })
    return new Response(stream, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } })
  })
  const server = createServer(handler)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => server.close())
  const url =
    'http://127.0.0.1:' + server.address().port + '/api/listen?piece=joy&hits=10&beats=16&accuracy=66'
  const headers = {
    'Sec-Fetch-Site': 'same-origin',
    'Content-Type': 'application/octet-stream',
    'X-Podium-Pack': 'delta2-v1',
    Accept: 'application/x-ndjson',
  }
  const post = (body) => fetch(url, { method: 'POST', headers, body })
  const packed = await packTake(new Blob([wave], { type: 'audio/wav' }))
  assert.ok(packed.size < wave.length * 0.75)
  for (const payload of [wave, gzipSync(Buffer.alloc(44)), gzipSync(Buffer.alloc(6_000_000))])
    assert.equal((await post(payload)).status, 400)
  assert.equal(calls, 0)
  const r = await post(packed)
  assert.equal(r.status, 200)
  const all = []
  await readReview(r, (text) => all.push(text))
  assert.deepEqual(all, ['At 0:05, ', 'At 0:05, lift gently 🎵'])
  await assert.rejects(readReview(await post(packed), () => {}))
  await assert.rejects(readReview(new Response('{"delta":"unfinished"}\n'), () => {}))
  await readReview(Response.json({ feedback: 'older client' }), (text) => assert.equal(text, 'older client'))
})
