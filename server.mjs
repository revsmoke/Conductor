import { createServer } from 'node:http'
import { createReadStream } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { pipeline } from 'node:stream/promises'
import { createGzip } from 'node:zlib'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const mime = new Map(
  Object.entries({
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.wasm': 'application/wasm',
    '.task': 'application/octet-stream',
    '.glb': 'model/gltf-binary',
    '.flac': 'audio/flac',
    '.wav': 'audio/wav',
  }),
)

const headers = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  // An embedding preview must also delegate camera access to its iframe.
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
  'Content-Security-Policy': [
    "default-src 'self'",
    "connect-src 'self' blob:",
    "script-src 'self' 'wasm-unsafe-eval'",
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' blob: data:",
    "media-src 'self' blob:",
    "base-uri 'none'",
    "form-action 'self'",
    "object-src 'none'",
    "frame-ancestors 'self' https://replit.com https://*.replit.com https://*.replit.dev https://*.replit.app https://chatgpt.com https://*.chatgpt.com",
  ].join('; '),
}

// Only regular build artifacts enter this immutable URL map. No path from a
// request is ever passed to a filesystem API, even for percent-encoded URLs.
async function assets(root) {
  const map = new Map()
  const folders = new Set(['assets', 'art', 'audio', 'stage', 'vision'])
  async function scan(folder) {
    const base = join(root, folder)
    const entries = await readdir(base, { withFileTypes: true })
    const sidecars = new Set(entries.filter((x) => x.isFile() && x.name.endsWith('.br')).map((x) => x.name))
    for (const item of entries) {
      const name = item.name
      if (!folder && item.isDirectory() && folders.has(name)) {
        await scan(name)
        continue
      }
      if (!item.isFile() || name.startsWith('.')) continue
      if (!folder && name !== 'index.html' && name !== 'baton.svg') continue
      const ext = extname(name)
      const url = folder ? `/${folder}/${name}` : `/${name}`
      const type = /^\/vision\/(LICENSE|NOTICE)$/.test(url) ? 'text/plain; charset=utf-8' : mime.get(ext)
      if (!type || (folder && ext === '.html')) continue
      const file = join(base, name)
      const { size, mtimeMs } = await stat(file)
      const brSize = sidecars.has(name + '.br') ? (await stat(file + '.br')).size : 0
      const asset = {
        file,
        brSize,
        type,
        size,
        etag: `W/"${size}-${mtimeMs}"`,
        compress: size >= 1024 && /\.(css|js|wasm|task|svg|glb)$/.test(name),
        cache:
          folder === 'assets' && /-[\w-]{8,}\./.test(name)
            ? 'public, max-age=31536000, immutable'
            : folder
              ? 'public, max-age=3600, must-revalidate'
              : 'no-cache',
      }
      map.set(url, asset)
      if (url === '/index.html') map.set('/', asset)
    }
  }
  await scan('')
  return map
}

function fail(res, status, message) {
  if (res.headersSent) return res.destroy()
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(message)
}

async function serve(req, res, files, api) {
  for (const [key, value] of Object.entries(headers)) res.setHeader(key, value)
  const raw = req.url.split('?', 1)[0]
  if (raw.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store')
    await api(req, res)
    return
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD')
    return fail(res, 405, 'Method not allowed')
  }
  let path
  try {
    path = decodeURIComponent(raw)
  } catch {
    return fail(res, 400, 'Malformed URL')
  }
  const asset = files.get(path)
  if (!asset) return fail(res, 404, 'Not found')
  res.setHeader('Content-Type', asset.type)
  res.setHeader('Cache-Control', asset.cache)
  res.setHeader('ETag', asset.etag)
  if (asset.compress) res.setHeader('Vary', 'Accept-Encoding')
  if (req.headers['if-none-match'] === asset.etag) {
    res.writeHead(304)
    return res.end()
  }
  const br =
    asset.compress && asset.brSize && /(?:^|,)\s*br\s*(?:,|$)/i.test(req.headers['accept-encoding'] ?? '')
  const gzip = !br && asset.compress && /(?:^|,)\s*gzip\s*(?:,|$)/i.test(req.headers['accept-encoding'] ?? '')
  if (br) {
    res.setHeader('Content-Encoding', 'br')
    res.setHeader('Content-Length', asset.brSize)
  } else if (gzip) res.setHeader('Content-Encoding', 'gzip')
  else res.setHeader('Content-Length', asset.size)
  if (req.method === 'HEAD') return res.end()
  const file = createReadStream(br ? asset.file + '.br' : asset.file)
  if (gzip) await pipeline(file, createGzip({ level: 4 }), res)
  else await pipeline(file, res)
}

export async function createApp(api, root = join(here, 'dist')) {
  const files = await assets(root)
  return createServer({ requestTimeout: 30_000, headersTimeout: 10_000 }, (req, res) => {
    serve(req, res, files, api).catch(() => fail(res, 500, 'Internal server error'))
  })
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    process.loadEnvFile(join(here, '.env.local'))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  // Read local configuration before loading the optional coach credentials.
  const { api } = await import('./coach.mjs')
  const app = await createApp(api)
  app.listen(Number(process.env.PORT || 3000), '0.0.0.0', () => {
    console.log('The Podium listening on port', app.address().port)
  })
}
