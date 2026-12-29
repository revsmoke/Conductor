import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

// Camera motion stays within 0.36 m of this point for every aspect ratio.
// Any future orbit controls must also expand the visibility bounds.
export const cameraCenter = { y: 6.75, z: 12.98 }

export const sections = ['strings', 'woodwinds', 'brass', 'percussion'] as const
export type Levels = Partial<Record<(typeof sections)[number], number>>

export const stageLights = () => ({
  clock: { value: 0 },
  phase: { value: 0 },
  energy: { value: 0 },
  accent: { value: 0 },
  levels: { value: new T.Vector4() },
})
export type Lights = ReturnType<typeof stageLights>

type Instrument = 'Violin' | 'Cello' | 'Trumpet' | 'Horn' | 'Timpani' | 'Oboe' | 'Flute'
type Player = {
  x: number
  y: number
  z: number
  angle: number
  height: number
  instrument: Instrument
  profile: number
  section: number
  seed: number
  stand: number
}
const fastRand = (seed: number) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) | 0
  return (seed >>> 0) / 4294967296
}
export const randomStream = fastRand

/** The strings form three close arcs around the podium. Winds, brass and
 * percussion sit on sight-line risers behind them. Units are metres. */
export function seating() {
  const random = fastRand(813)
  const chairs: Player[] = []
  const add = (x: number, z: number, y: number, instrument: Instrument, angle?: number, height = 1) => {
    chairs.push({
      x,
      y,
      z,
      instrument,
      seed: random(),
      angle: (angle ?? Math.atan2(-x, 6.4 - z)) + (random() - 0.5) * 0.08,
      height: height * (0.946 + 0.112 * random()),
      profile: Math.floor(random() * 4),
      section:
        instrument === 'Timpani'
          ? 3
          : ['Horn', 'Trumpet'].includes(instrument)
            ? 2
            : ['Flute', 'Oboe'].includes(instrument)
              ? 1
              : 0,
      stand: (x < 0 ? 1 : -1) * (0.29 + random() * 0.09),
    })
  }
  for (const side of [-1, 1]) {
    for (const [radius, count] of [
      [4.14, 4],
      [5.94, 5],
      [7.73, 7],
    ]) {
      for (let i = 0; i < count; i++) {
        const theta = (side * (i + 0.63) * 1.24) / count
        add(
          radius * Math.sin(theta),
          6.1 - radius * Math.cos(theta),
          0,
          side === 1 && (radius < 5 || i > 2) ? 'Cello' : 'Violin',
          -theta * 0.84,
        )
      }
    }
    for (let i = 0; i < 3; i++) {
      add((8.14 + 0.64 * i) * side, 1.94 - 1.62 * i, 0, side === 1 ? 'Cello' : 'Violin', -side * 1.02, 1.085)
    }
    for (let i = 0; i < 7; i++) {
      const outer = i >= 4
      const x = side * (0.725 + i * 1.46)
      add(x, -3.33, 0.34, outer ? (side === 1 ? 'Cello' : 'Violin') : side === 1 ? 'Oboe' : 'Flute')
      add(x, -5.11, 0.68, outer ? 'Horn' : side === 1 ? 'Oboe' : 'Flute')
      add(x, -6.89, 1.02, side === 1 ? 'Trumpet' : 'Horn')
    }
    for (let i = 0; i < 4; i++) {
      add(side * (3.62 + 1.57 * i), -8.71, 1.36, i > 2 ? 'Cello' : 'Trumpet')
    }
    add(1.52 * side, -8.71, 1.36, 'Timpani', undefined, 1.07)
  }
  return chairs
}

export type Chairs = ReturnType<typeof seating>

export function placement(p: Player, distance: number, side: number) {
  const c = Math.cos(p.angle),
    s = Math.sin(p.angle)
  return [p.x + distance * s + side * c, p.z + distance * c - side * s]
}

const playerVertex = /*glsl*/ `
attribute vec4 persona;
attribute vec2 desk;
attribute float role;
attribute vec4 ink;
uniform vec4 movements[PLAYER_COUNT];
uniform float phase, accent;
varying vec3 lit;
void main() {
  vec4 movement = movements[int(persona.x)];
  float group=persona.y;
  float activity=movement.x;
  float breath=movement.y;
  float vibrato=movement.z;
  float motion=movement.w;
  vec3 p=position;
  // Motion weights are authored per joint in the second UV coordinate.
  if (role==2.) p += vec3(.159,.051,-.151)*uv.y*motion;
  if (role==3.) p += vec3(.165,-.021,-.029)*-uv.y*motion;
  if (role==4.) {
    float hit = pow(max(0.,cos(phase*3.141593)*sign(uv.y)),4.);
    p.y -= (.34*hit-.058)*abs(uv.y)*activity*smoothstep(.28,.78,p.z);
  }
  if (role>0.) {
    float top = smoothstep(.55,1.41,p.y);
    p.x += top*(breath*.016 + motion*.043);
    p.z += top*(.032*breath + (.026+.031*vibrato)*activity + .021*accent);
    p.y -= top*(.033*accent + .005*breath + .014*vibrato);
    if(role==5.) {
      p.y -= .083*(p.z+.04) + .07*accent*(p.z+.10);
      p.z += .046 + persona.z*.024;
      p.x += (persona.z-.5)*.063;
    }
  }
  float height = p.y;
  if (role > 0.) p *= desk.x;
  else if (role < 0.) p.xz += vec2(desk.y,.924);
  vec4 world = instanceMatrix * vec4(p,1.);
  vec3 n = mat3(instanceMatrix) * normal;
  vec3 viewDir = normalize(cameraPosition-world.xyz);
  vec3 key = normalize(vec3(-.3-world.x*.05, .92, .42));
  vec3 edge = normalize(vec3(.55,.75,-.51));
  vec3 albedo = ink.rgb;
  if(uv.x==3.) albedo *= mix(vec3(.28,.175,.131),vec3(1.22,1.28,1.12),persona.z);
  if(uv.x==4.) albedo *= mix(vec3(.28,.32,.31),vec3(6.1,5.1,1.84),persona.w);
  float metal = uv.x==1. ? 1. : .0;
  float rim = max(.0,1.-abs(dot(n,viewDir)));
  rim*=rim*rim;
  float warm = max(0.,dot(n,key));
  float cool = max(0.,dot(n,edge));
  float gloss = pow(max(0.,dot(n,normalize(key+viewDir))),mix(15.,38.,metal));
  float light = 1.17-.04*abs(world.x) + .22*activity + .21*accent;
  float ao = mix(.21,1.,smoothstep(.0,.91,height));
  vec3 lightColor = vec3(1.,.69,.42)*light;
  lit = albedo * (vec3(.12,.16,.32) + lightColor*(.165+warm*.94) + vec3(.20,.34,.66)*cool);
  lit += lightColor * (.83*gloss+.105*rim)*(.17+1.6*metal);
  lit += vec3(1.,.58,.24)*cool*cool*cool*rim*.851;
  float spec = max(.0,dot(n,normalize(vec3(-.6,.39,-.8))));
  spec *= spec;
  lit += vec3(.28,.33,.70)*spec*spec*rim;
  if (uv.x==2.) lit = albedo * vec3(.91,.81,.66)*(1.+.21*accent+.17*activity);
  float cone = max(.0,cos((world.x+world.z*.19)*1.33));
  lit *= ao*(.72+.31*cone+.17*activity);
  lit += vec3(.007,.011,.031)*(.8-abs(n.y)*.47);
  float distanceFade = 1.-smoothstep(-15.,1.,world.z);
  lit = mix(lit, vec3(.025,.027,.068), distanceFade*.42);
  gl_Position = projectionMatrix * viewMatrix * world;
  // Timpanists have no music stand.
  if (group==3. && role<0.) gl_Position = vec4(0.,0.,2.,1.);
}`

const playerFragment = /*glsl*/ `
varying vec3 lit;
void main() {
  gl_FragColor = vec4(lit,1.);
  #include <colorspace_fragment>
}`

/** Keep grazing angles and hinged surfaces. These instanced meshes can
 * only be seen from the podium, even when the camera drifts or the viewport
 * changes. Reject a closed face only when every instance faces away. */
function visibleFaces(geometry: T.BufferGeometry, players: Chairs, role: number) {
  const pos = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const uv = geometry.getAttribute('uv')
  const index = geometry.getIndex()!
  const views = players.map((p) => {
    const c = Math.cos(p.angle),
      s = Math.sin(p.angle)
    const h = role > 0 ? p.height : 1
    return [
      (-p.x * c - (cameraCenter.z - p.z) * s) / h - (role === -1 ? p.stand : 0),
      (cameraCenter.y - p.y) / h,
      (-p.x * s + (cameraCenter.z - p.z) * c) / h - (role === -1 ? 0.924 : 0),
    ]
  })
  // Signed distances are in local metres. Reserve extra space for nods,
  // changes of posture and bow strokes. Never trim a moving joint.
  const margin = role <= 0 ? 0.55 : role === 5 ? 2.8 : 2.1
  const kept: number[] = []
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i),
      b = index.getX(i + 1),
      c = index.getX(i + 2)
    const nx = normal.getX(a),
      ny = normal.getY(a),
      nz = normal.getZ(a)
    const x = pos.getX(a),
      y = pos.getY(a),
      z = pos.getZ(a)
    if (
      uv.getY(a) !== uv.getY(b) ||
      uv.getY(a) !== uv.getY(c) ||
      views.some(([vx, vy, vz]) => nx * (vx - x) + ny * (vy - y) + nz * (vz - z) > -margin)
    )
      kept.push(a, b, c)
  }
  geometry.setIndex(kept)
}

export async function ensemble(chairs: Chairs, uniforms: Lights) {
  const gltf = await new GLTFLoader().loadAsync('/stage/ensemble.glb')
  const ensemble = new T.Group()
  const random = fastRand(18)
  const people = chairs.map(() => [Math.pow(random(), 0.69), Math.pow(random(), 3.8)])
  const transform = new T.Object3D()
  const meshes = new Map<string, T.BufferGeometry>()
  const rolesByMesh: Record<string, number> = { Seat: 0, Stand: -1, Violin: 2, Cello: 3, Timpani: 4 }
  gltf.scene.traverse((node) => {
    if (!(node instanceof T.Mesh)) return
    const name = node.name
    const role = name.startsWith('Head') ? 5 : (rolesByMesh[name] ?? 1)
    const geometry = node.geometry as T.BufferGeometry
    geometry.setAttribute('ink', geometry.getAttribute('color'))
    geometry.deleteAttribute('color')
    const roles = new Float32Array(geometry.getAttribute('position').count)
    roles.fill(role)
    geometry.setAttribute('role', new T.BufferAttribute(roles, 1))
    const group = chairs.filter((p) => {
      if (role === 5) return p.profile === Number(name[4])
      if (role <= 0) return true
      if (name === 'Suit') return [0, 3].includes(p.profile)
      if (name === 'Gown') return [1, 2].includes(p.profile)
      return name === p.instrument
    })
    visibleFaces(geometry, group, role)
    meshes.set(name, geometry)
    node.material.dispose()
  })
  const movements = new Float32Array(chairs.length * 4)
  const material = new T.ShaderMaterial({
    uniforms: { ...uniforms, movements: { value: movements } },
    defines: { PLAYER_COUNT: chairs.length },
    vertexShader: playerVertex,
    fragmentShader: playerFragment,
  })
  // Once per musician per frame, shared by body and instrument. Previously
  // every vertex independently evaluated the same pulse and breath curves.
  let lastTime = -1
  material.onBeforeRender = () => {
    const time = uniforms.clock.value
    if (time === lastTime) return
    lastTime = time
    for (let i = 0; i < chairs.length; i++) {
      const { section, seed } = chairs[i]
      const pulse = (uniforms.phase.value - 0.46) * Math.PI + (seed - 0.5) * 0.39 + section * 0.073
      const level = uniforms.levels.value.getComponent(section)
      const activity = uniforms.energy.value * (0.032 + 0.968 * T.MathUtils.smoothstep(level, 0.001, 0.38))
      movements[i * 4] = activity
      movements[i * 4 + 1] = Math.sin(time * (1.33 + seed * 0.38) + seed * 22)
      movements[i * 4 + 2] = Math.sin(pulse * 2) * activity
      movements[i * 4 + 3] = Math.sin(pulse) * activity
    }
  }
  const batch = (name: string, geometry: T.BufferGeometry, group: Chairs) => {
    const persona = new Float32Array(group.length * 4)
    const desk = new Float32Array(group.length * 2)
    const mesh = new T.InstancedMesh(geometry, material, group.length)
    for (const [i, p] of group.entries()) {
      transform.position.set(p.x, p.y, p.z)
      transform.rotation.y = p.angle
      transform.updateMatrix()
      mesh.setMatrixAt(i, transform.matrix)
      const seat = chairs.indexOf(p)
      persona.set([seat, p.section, ...people[seat]], i * 4)
      desk.set([p.height, p.stand], i * 2)
    }
    geometry.setAttribute('persona', new T.InstancedBufferAttribute(persona, 4))
    geometry.setAttribute('desk', new T.InstancedBufferAttribute(desk, 2))
    mesh.name = name
    ensemble.add(mesh)
  }
  // Four instanced desk layouts plus seven instrument batches. Per-instance
  // height and stand placement keep individual differences intact.
  for (let profile = 0; profile < 4; profile++) {
    const parts = ['Seat', 'Stand', profile === 0 || profile === 3 ? 'Suit' : 'Gown', 'Head' + profile].map(
      (n) => meshes.get(n)!,
    )
    batch(
      'Desk' + profile,
      mergeGeometries(parts),
      chairs.filter((p) => p.profile === profile),
    )
  }
  for (const name of new Set(chairs.map((p) => p.instrument))) {
    batch(
      name,
      meshes.get(name)!,
      chairs.filter((p) => p.instrument === name),
    )
  }
  return ensemble
}
