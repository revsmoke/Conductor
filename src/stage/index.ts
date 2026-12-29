import * as T from 'three'
import { ensemble, cameraCenter, type Levels, seating, sections, stageLights } from './ensemble'
import { hall } from './hall'

export type Stage = {
  beat(strength?: number, sections?: Levels): void
  setDynamics(level: number): void
  setLevels(levels: Levels): void
  setPlaying(active: boolean): void
  dispose(): void
}

function release(group: T.Object3D) {
  const materials = new Set<T.Material>()
  group.traverse((node) => {
    if (node instanceof T.InstancedMesh) node.dispose()
    if (node instanceof T.Mesh || node instanceof T.Points) {
      node.geometry.dispose()
      if (node.material.map) node.material.map.dispose()
      materials.add(node.material)
    }
  })
  for (const material of materials) material.dispose()
}

const clamp = (v: number) => Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0))

/** A nonblocking visual instrument. Its clock never schedules or delays sound. */
export function createStage(canvas: HTMLCanvasElement, venue = 0): Stage {
  const original = canvas.style.background
  const still = () => {
    canvas.style.background = "url('/stage/house.webp') center / cover no-repeat"
  }
  let renderer: T.WebGLRenderer
  try {
    const context = canvas.getContext('webgl2', {
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    })
    if (!context) throw new Error('WebGL 2 unavailable')
    renderer = new T.WebGLRenderer({ canvas, context, alpha: true })
    // All motion lives in uniforms. The two translucent effects are additive,
    // so their blending order is independent of the camera's slow drift.
    renderer.sortObjects = false
  } catch {
    still()
    return {
      beat() {},
      setDynamics() {},
      setLevels() {},
      setPlaying() {},
      dispose() {
        canvas.style.background = original
      },
    }
  }
  const gl = renderer.getContext() as WebGL2RenderingContext
  let fence: WebGLSync | null = null
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(44, 1, 0.25, 80)
  const chairs = seating()
  const lights = stageLights()
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  let active = false,
    disposed = false,
    loaded = false,
    lost = false
  let dynamics = 0.65,
    lastBeat = -Infinity,
    period = 650,
    position = 0
  let frame = 0,
    lastFrame = performance.now(),
    lastResize = 0
  let pixelBudget = 2350000
  const levels = new T.Vector4()
  const setLevels = (activity: Levels) => {
    for (const [i, part] of sections.entries()) levels.setComponent(i, clamp(activity[part] ?? 0))
  }
  const resize = () => {
    const w = Math.max(1, canvas.clientWidth),
      h = Math.max(1, canvas.clientHeight)
    camera.aspect = w / h
    // Very narrow screens frame the central desks, avoiding a miniature stage.
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(Math.min(0.64, Math.max(0.354, 0.781 / camera.aspect))))
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65, Math.sqrt(pixelBudget / (w * h))))
    renderer.setSize(w, h, false)
    lastResize = performance.now()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  let frameTime = 1000 / 60
  function tick(now: number) {
    if (disposed) return
    frame = requestAnimationFrame(tick)
    const elapsed = now - lastFrame
    if (elapsed < 1000 / 62 || (!active && elapsed < 1000 / 32) || document.hidden) return
    // On a congested GPU, keep the queue short so camera and UI rendering
    // are never stuck behind several frames of scenery.
    if (fence) {
      if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) return
      gl.deleteSync(fence)
      fence = null
    }
    lastFrame = now
    if (active && elapsed < 600) frameTime = frameTime * 0.93 + elapsed * 0.07
    if (active && frameTime > 29 && pixelBudget > 410000 && now - lastResize > 1900) {
      pixelBudget = Math.max(410000, canvas.width * canvas.height * (frameTime > 46 ? 0.43 : 0.7))
      resize()
      frameTime = 1000 / 60
    }
    const dt = Math.min(0.07, elapsed / 1000)
    const sinceBeat = (now - lastBeat) / period
    const sounding = active && sinceBeat < 2.4
    const smooth = 1 - Math.exp(-12 * dt)
    lights.clock.value += dt
    lights.energy.value += ((sounding ? 0.42 + dynamics * 0.58 : 0) - lights.energy.value) * smooth
    lights.accent.value *= Math.exp(-dt * 6.8)
    lights.levels.value.lerp(levels, smooth)
    const target = position + Math.min(1.13, sinceBeat)
    if (sounding) {
      // A suspended tab can miss many visual frames while audio keeps playing.
      if (target - lights.phase.value > 1.5) lights.phase.value = position
      lights.phase.value +=
        Math.min(0.28, Math.max(0, target - lights.phase.value)) * (1 - Math.exp(-25 * dt))
    }
    const t = lights.clock.value
    const drift = reducedMotion ? 0 : 1
    camera.position.set(
      0.32 * drift * Math.sin(t * 0.147),
      cameraCenter.y + drift * 0.084 * Math.cos(t * 0.197),
      cameraCenter.z + drift * 0.12 * Math.cos(t * 0.143),
    )
    camera.lookAt(0, 0.94, -1.54)
    renderer.render(scene, camera)
    if (!active || frameTime > 35) fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  }
  still()
  ensemble(chairs, lights)
    .then((players) => {
      if (disposed) {
        release(players)
        return
      }
      scene.background = new T.Color(0x0a0912)
      scene.add(players, hall(chairs, lights, venue))
      scene.updateMatrixWorld()
      scene.matrixWorldAutoUpdate = false
      loaded = true
      if (!lost) frame = requestAnimationFrame(tick)
    })
    .catch((error) => {
      if (!disposed) console.warn('The orchestra is using the still stage.', error)
    })
  const onLoss = (event: Event) => {
    event.preventDefault()
    lost = true
    fence = null
    cancelAnimationFrame(frame)
    still()
  }
  const onRestore = () => {
    lost = false
    if (loaded && !disposed) frame = requestAnimationFrame(tick)
  }
  canvas.addEventListener('webglcontextlost', onLoss)
  canvas.addEventListener('webglcontextrestored', onRestore)
  return {
    beat(strength = 1, activity) {
      const now = performance.now()
      const gap = now - lastBeat
      if (gap > 200 && gap < 2000) period = period * 0.33 + gap * 0.67
      position = Number.isFinite(lastBeat) ? position + 1 : Math.ceil(lights.phase.value)
      lastBeat = now
      lights.accent.value = clamp(strength) * (0.42 + 0.58 * dynamics)
      if (activity) setLevels(activity)
      else levels.setScalar(1)
    },
    setLevels,
    setDynamics(value) {
      dynamics = clamp(value)
    },
    setPlaying(value) {
      active = value
      if (!active) lastBeat = -Infinity
    },
    dispose() {
      if (disposed) return
      disposed = true
      observer.disconnect()
      cancelAnimationFrame(frame)
      canvas.removeEventListener('webglcontextlost', onLoss)
      canvas.removeEventListener('webglcontextrestored', onRestore)
      if (fence) gl.deleteSync(fence)
      release(scene)
      renderer.dispose()
      canvas.style.background = original
    },
  }
}
