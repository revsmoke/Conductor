import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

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
attribute vec3 ink;
uniform vec4 levels;
uniform float clock, phase, energy, accent, role;
varying vec3 lit;
void main() {
  float seed = persona.x;
  float group = persona.y;
  float level = levels[int(group)];
  float activity = energy * (.032+.968*smoothstep(.001,.38,level));
  float breath = sin(clock*(1.33+seed*.38)+seed*22.);
  float pulse = (phase-.46)*3.141593 + (seed-.5)*.39 + group*.073;
  float vibrato = sin(pulse*2.)*activity;
  float motion = sin(pulse)*activity;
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
  vec4 world = modelMatrix * instanceMatrix * vec4(p,1.);
  vec3 n = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vec3 viewDir = normalize(cameraPosition-world.xyz);
  vec3 key = normalize(vec3(-.3-world.x*.05, .92, .42));
  vec3 edge = normalize(vec3(.55,.75,-.51));
  vec3 albedo = ink;
  if(uv.x==3.) albedo *= mix(vec3(.28,.175,.131),vec3(1.22,1.28,1.12),persona.z);
  if(uv.x==4.) albedo *= mix(vec3(.28,.32,.31),vec3(6.1,5.1,1.84),pow(persona.w,3.8));
  float metal = uv.x==1. ? 1. : .0;
  float rim = pow(max(.0,1.-abs(dot(n,viewDir))),3.);
  float warm = max(0.,dot(n,key));
  float cool = max(0.,dot(n,edge));
  float gloss = pow(max(0.,dot(n,normalize(key+viewDir))),mix(15.,38.,metal));
  float light = 1.17-.04*abs(world.x) + .22*activity + .21*accent;
  float ao = mix(.21,1.,smoothstep(.0,.91,p.y));
  vec3 lightColor = vec3(1.,.69,.42)*light;
  lit = albedo * (vec3(.12,.16,.32) + lightColor*(.165+warm*.94) + vec3(.20,.34,.66)*cool);
  lit += lightColor * (.83*gloss+.105*rim)*(.17+1.6*metal);
  lit += vec3(1.,.58,.24)*pow(cool,3.)*rim*.851;
  lit += vec3(.28,.33,.70)*pow(max(.0,dot(n,normalize(vec3(-.6,.39,-.8)))),4.)*rim;
  if (uv.x==2.) lit = albedo * vec3(.91,.81,.66)*(1.+.21*accent+.17*activity);
  float cone = max(.0,cos((world.x+world.z*.19)*1.33));
  lit *= ao*(.72+.31*cone+.17*activity);
  lit += vec3(.007,.011,.031)*(.8-abs(n.y)*.47);
  float distanceFade = 1.-smoothstep(-15.,1.,world.z);
  lit = mix(lit, vec3(.025,.027,.068), distanceFade*.42);
  gl_Position = projectionMatrix * viewMatrix * world;
}`

const playerFragment = /*glsl*/ `
varying vec3 lit;
void main() {
  gl_FragColor = vec4(lit,1.);
  #include <colorspace_fragment>
}`

export async function ensemble(chairs: Chairs, uniforms: Lights) {
  const gltf = await new GLTFLoader().loadAsync('/stage/ensemble.glb')
  const ensemble = new T.Group()
  const random = fastRand(18)
  const people = chairs.map(() => [Math.pow(random(), 0.69), random()])
  const transform = new T.Object3D()
  gltf.scene.traverse((node) => {
    if (!(node instanceof T.Mesh)) return
    const name = node.name
    const role =
      name === 'Seat' || name === 'Stand'
        ? 0
        : name === 'Violin'
          ? 2
          : name === 'Cello'
            ? 3
            : name === 'Timpani'
              ? 4
              : name.startsWith('Head')
                ? 5
                : 1
    const group = chairs.filter((p) => {
      if (role === 5) return p.profile === Number(name[4])
      if (name === 'Seat') return true
      if (name === 'Stand') return p.instrument !== 'Timpani'
      if (name === 'Suit') return [0, 3].includes(p.profile)
      if (name === 'Gown') return [1, 2].includes(p.profile)
      return name === p.instrument
    })
    const material = new T.ShaderMaterial({
      uniforms: { ...uniforms, role: { value: role } },
      side: T.DoubleSide,
      vertexShader: playerVertex,
      fragmentShader: playerFragment,
    })
    const geometry = node.geometry as T.BufferGeometry
    const colors = geometry.getAttribute('color')
    const ink = new Float32Array(colors.count * 3)
    for (let i = 0; i < colors.count; i++) {
      ink.set([colors.getX(i), colors.getY(i), colors.getZ(i)], i * 3)
    }
    geometry.setAttribute('ink', new T.BufferAttribute(ink, 3))
    const persona = new Float32Array(group.length * 4)
    const mesh = new T.InstancedMesh(geometry, material, group.length)
    for (const [i, p] of group.entries()) {
      const [x, z] = name === 'Stand' ? placement(p, 0.924, p.stand) : [p.x, p.z]
      transform.position.set(x, p.y, z)
      transform.rotation.y = p.angle
      transform.scale.setScalar(role === 0 ? 1 : p.height)
      transform.updateMatrix()
      mesh.setMatrixAt(i, transform.matrix)
      persona.set([p.seed, p.section, ...people[chairs.indexOf(p)]], i * 4)
    }
    geometry.setAttribute('persona', new T.InstancedBufferAttribute(persona, 4))
    mesh.name = name
    ensemble.add(mesh)
    node.material.dispose()
  })
  return ensemble
}
