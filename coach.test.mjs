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
  for (let i = 0; i < 3; i++) assert.equal((await request()).status, 200)
  assert.equal((await request()).status, 429)
})
