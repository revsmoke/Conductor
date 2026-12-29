import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { request } from 'node:http'
import { once } from 'node:events'
import { gunzipSync } from 'node:zlib'
import { createApp } from './server.mjs'

let scratch, app, port
const privateValue = 'private-fixture-value'
const js = 'const tempo = 90;\n'.repeat(128)

before(async () => {
  scratch = await mkdtemp(join(tmpdir(), 'the-podium-static-'))
  const root = join(scratch, 'dist')
  const files = {
    'index.html': '<title>The Podium</title>',
    'baton.svg': '<svg/>',
    'assets/app-abc12345.js': js,
    'assets/theme.css': 'body{}',
    'assets/score.woff2': 'font',
    'assets/vision.wasm': 'wasm',
    'art/spring.webp': 'cover',
    'stage/ensemble.glb': 'model',
    'vision/gesture_recognizer.task': 'task',
    'vision/LICENSE': 'notice',
    'audio/desks.flac': 'sound',
    '.env.local': privateValue,
    'coach.mjs': privateValue,
    'package.json': privateValue,
    'assets/app.js.map': privateValue,
    'assets/.private.js': privateValue,
  }
  await mkdir(root)
  for (const dir of ['assets', 'art', 'audio', 'stage', 'vision']) await mkdir(join(root, dir))
  for (const [name, value] of Object.entries(files)) await writeFile(join(root, name), value)
  const secret = join(scratch, '.env.local')
  await writeFile(secret, privateValue)
  await symlink(secret, join(root, 'assets', 'linked.js'))
  app = await createApp(async (req, res) => {
    if (req.url === '/api/error') throw new Error(privateValue)
    res.end(req.method + ' ' + req.url)
  }, root)
  app.listen(0, '127.0.0.1')
  await once(app, 'listening')
  port = app.address().port
})

after(async () => {
  if (app) await new Promise((resolve) => app.close(resolve))
  if (scratch) await rm(scratch, { recursive: true, force: true })
})

// Use raw request targets so the client cannot normalize dot segments first.
function read(path, method = 'GET', headers = {}) {
  return new Promise((resolve, reject) => {
    request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      const chunks = []
      res.on('data', (chunk) => chunks.push(chunk))
      res.on('end', () =>
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }),
      )
      res.on('error', reject)
    })
      .on('error', reject)
      .end()
  })
}

test('root serves only the HTML entry with camera and local WASM permissions', async () => {
  const { status, headers, body } = await read('/?source=preview')
  assert.equal(status, 200)
  assert.match(headers['content-type'], /^text\/html/)
  assert.match(headers['permissions-policy'], /camera=\(self\), microphone=\(\)/)
  assert.match(headers['content-security-policy'], /'wasm-unsafe-eval'/)
  assert.match(headers['content-security-policy'], /media-src 'self' blob:/)
  assert.equal(headers['cache-control'], 'no-cache')
  assert.equal(body.toString(), '<title>The Podium</title>')
  assert.equal((await read('/unlisted')).status, 404)
})

test('assets have the correct type, content length, and bodyless HEAD response', async () => {
  for (const [path, mime] of Object.entries({
    '/baton.svg': 'image/svg+xml',
    '/assets/theme.css': 'text/css',
    '/assets/score.woff2': 'font/woff2',
    '/assets/vision.wasm': 'application/wasm',
    '/vision/gesture_recognizer.task': 'application/octet-stream',
    '/audio/desks.flac': 'audio/flac',
    '/stage/ensemble.glb': 'model/gltf-binary',
    '/art/spring.webp': 'image/webp',
    '/vision/LICENSE': 'text/plain',
  })) {
    const res = await read(path, 'HEAD')
    assert.equal(res.status, 200, path)
    assert.equal(res.headers['content-type'].split(';')[0], mime)
    assert.ok(Number(res.headers['content-length']) > 0)
    assert.equal(res.body.length, 0)
  }
})

test('Vite assets support gzip, strong caching and ETag revalidation', async () => {
  const path = '/assets/app-abc12345.js'
  const { headers, body } = await read(path, 'GET', { 'Accept-Encoding': 'br, gzip, deflate' })
  assert.match(headers['content-type'], /^text\/javascript/)
  assert.match(headers['cache-control'], /immutable/)
  assert.equal(headers['content-encoding'], 'gzip')
  assert.equal(headers.vary, 'Accept-Encoding')
  assert.equal(gunzipSync(body).toString(), js)
  assert.equal((await read(path, 'GET', { 'Accept-Encoding': 'gzip;q=0' })).body.toString(), js)
  assert.equal((await read(path, 'GET', { 'If-None-Match': headers.etag })).status, 304)
})

test('private files, symlinks, unknown paths and invalid encodings stay private', async () => {
  for (const path of [
    '/.env.local',
    '/../.env.local',
    '/%2e%2e%2f.env.local',
    '/assets/%2e%2e/.env.local',
    '/assets/linked.js',
    '/assets/app.js.map',
    '/assets/.private.js',
    '/coach.mjs',
    '/package.json',
    '/assets',
    '/assets/../index.html',
    '/%00',
    '/%zz',
  ]) {
    const { status, body } = await read(path)
    assert.ok(status === 404 || status === 400, path)
    assert.ok(!body.includes(privateValue))
  }
})

test('only API requests reach the coach and an API failure cannot leak exception details', async () => {
  const blocked = await read('/index.html', 'POST')
  assert.equal(blocked.status, 405)
  assert.equal(blocked.headers.allow, 'GET, HEAD')
  const { headers, body } = await read('/api/coach?test=yes', 'POST')
  assert.equal(body.toString(), 'POST /api/coach?test=yes')
  assert.equal(headers['cache-control'], 'no-store')
  const error = await read('/api/error')
  assert.equal(error.status, 500)
  assert.ok(!error.body.includes(privateValue))
})

test('precompressed assets serve Brotli, fall back to gzip, and never expose sidecar paths', async (t) => {
  const { compress } = await import('./tools/compress.mjs')
  const { brotliDecompressSync } = await import('node:zlib')
  const root = join(scratch, 'dist')
  await compress(root)
  const host = await createApp(() => {}, root)
  host.listen(0, '127.0.0.1')
  await once(host, 'listening')
  t.after(() => host.close())
  const old = port
  port = host.address().port
  try {
    const path = '/assets/app-abc12345.js'
    const r = await read(path, 'GET', { 'Accept-Encoding': 'gzip, br' })
    assert.equal(r.headers['content-encoding'], 'br')
    assert.equal(r.headers['content-type'], 'text/javascript; charset=utf-8')
    assert.equal(brotliDecompressSync(r.body).toString(), js)
    assert.equal(Number(r.headers['content-length']), r.body.length)
    assert.equal((await read(path + '.br')).status, 404)
    assert.equal(
      (await read(path, 'GET', { 'Accept-Encoding': 'br;q=0, gzip' })).headers['content-encoding'],
      'gzip',
    )
    assert.equal((await read(path)).body.toString(), js)
  } finally {
    port = old
  }
})
