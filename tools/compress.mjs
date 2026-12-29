// Pay for compression once at build time. The server keeps gzip and identity
// as fallbacks for older clients and builds without sidecars.
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { brotliCompress, constants } from 'node:zlib'

const encode = promisify(brotliCompress)
export async function compress(root) {
  const jobs = []
  for (const dir of ['assets', 'stage', 'vision']) {
    const files = await readdir(join(root, dir), { withFileTypes: true }).catch((e) => {
      if (e.code === 'ENOENT') return []
      throw e
    })
    for (const f of files) {
      if (f.isFile() && /\.(js|css|wasm|task|glb)$/.test(f.name)) jobs.push(join(root, dir, f.name))
    }
  }
  async function next() {
    while (jobs.length) {
      const file = jobs.pop()
      const data = await readFile(file)
      if (data.length < 1024) continue
      const br = await encode(data, {
        params: {
          [constants.BROTLI_PARAM_QUALITY]:
            file.endsWith('.wasm') || file.endsWith('gesture_recognizer.task') ? 11 : 9,
        },
      })
      if (br.length < data.length) await writeFile(file + '.br', br)
    }
  }
  await Promise.all([next(), next()])
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await compress('dist')
