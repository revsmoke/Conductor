import * as T from 'three'
import { cameraCenter, type Chairs, type Lights, placement, randomStream } from './ensemble'

/** Generate the wood grain and bake contact shadows for this exact seating
 * chart once. Every riser samples the same atlas in world coordinates. */
function floor(chairs: Chairs) {
  const canvas = document.createElement('canvas')
  const random = randomStream(1357)
  canvas.width = 2048
  canvas.height = 1536
  const ctx = canvas.getContext('2d')!
  const scale = canvas.width / 28
  ctx.scale(scale, scale)
  ctx.translate(14, 11)
  for (let z = -11; z < 10; z += 0.17) {
    for (let x = -20 + random() * 5; x < 14; x += 5) {
      const tone = random() * 14
      ctx.fillStyle = `rgb(${83 + tone} ${49 + tone} ${47 + tone})`
      ctx.fillRect(x, z, 5, 0.17)
      ctx.fillStyle = '#381c1d4d'
      ctx.fillRect(x, z, 5, 0.012)
      ctx.fillRect(x, z, 0.012, 0.17)
      for (let j = 0; j < 10; j++) {
        ctx.fillStyle = random() < 0.5 ? '#bd875214' : '#57230b1a'
        ctx.fillRect(x + random() * 2, z + 0.17 * random(), random() * 3, 0.01)
      }
    }
  }
  ctx.strokeStyle = '#cca059a3'
  for (const radius of [2.24, 2.3, 8.72, 8.78]) {
    ctx.beginPath()
    ctx.lineWidth = 0.024
    ctx.arc(0, 6.1, radius, 0, Math.PI * 2)
    ctx.stroke()
  }
  function pool(x: number, z: number, rx: number, rz: number, color: string) {
    ctx.save()
    ctx.translate(x, z)
    ctx.scale(rx, rz)
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    gradient.addColorStop(0, color)
    gradient.addColorStop(1, color.slice(0, 7) + '00')
    ctx.fillStyle = gradient
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  const vignette = ctx.createRadialGradient(0, -0.4, 2, 0, -0.4, 13)
  vignette.addColorStop(0, '#0c0a1700')
  vignette.addColorStop(0.76, '#0c0a1766')
  vignette.addColorStop(1, '#0c0a17ff')
  ctx.fillStyle = vignette
  ctx.fillRect(-14, -11, 28, 21)
  for (const x of [-6, -3, 3, 6]) {
    pool(x, x % 2 ? 2 : -2, 3.7, 3.8, '#ffc57655')
    pool(x, -6, 3.4, 3.3, '#ffbd672c')
  }
  for (let i = 0; i < 4; i++) {
    const z = -2.21 - 1.78 * i
    const shadow = ctx.createLinearGradient(0, z, 0, z + 0.54)
    shadow.addColorStop(0, '#100c18c9')
    shadow.addColorStop(1, '#100c1800')
    ctx.fillStyle = shadow
    ctx.fillRect(-14, z, 28, 0.54)
  }
  for (const p of chairs) {
    pool(p.x, p.z + 0.28, 0.89, 1.1, '#130e1bd9')
    pool(p.x, p.z, 0.565, 0.55, '#0d0a18f8')
    const [x, z] = placement(p, 0.924, p.stand)
    pool(x, z, 0.32, 0.22, '#180d16de')
    const [fx, fz] = placement(p, 0.62, 0)
    pool(fx, fz, 0.48, 0.36, '#140a18be')
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  const geometry = new T.BufferGeometry()
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  for (let i = 0; i < 5; i++) {
    const top = i === 4 ? -11 : -2.21 - i * 1.78
    const bottom = i === 0 ? 10 : -2.21 - (i - 1) * 1.78
    for (const z of [top, bottom])
      for (const x of [-14, 14]) {
        positions.push(x, i * 0.34, z)
        uv.push(0.5 + x / 28, (10 - z) / 21)
      }
    const a = i * 4
    indices.push(a, a + 2, a + 1, a + 2, a + 3, a + 1)
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  return new T.Mesh(geometry, new T.MeshBasicMaterial({ map: texture }))
}

type Glow = [number, number, number, number, number, number, number]
type Module = [number, number, number, number, number, number, number, number?, number?]

/** One instanced draw for all luminous details, from pin lights to shafts. */
function luminosity(glows: Glow[], lights: Lights) {
  const geometry = new T.PlaneGeometry(1, 1)
  const params = new Float32Array(glows.length * 2)
  const mesh = new T.InstancedMesh(
    geometry,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      uniforms: lights,
      vertexShader: /*glsl*/ `
      attribute vec2 glow;
      varying vec2 vUv;
      varying vec3 tint;
      varying vec2 strength;
      void main() {
        // Fit each shaft to its actual trapezoid instead of shading the
        // transparent corners of a full-width rectangle.
        float radius=glow.y>0. ? 1.04-.90*uv.y : 1.;
        vec3 local=vec3(position.x*radius,position.yz);
        vUv=local.xy+.5;
        tint=instanceColor;
        strength=glow;
        vec4 center=modelViewMatrix*instanceMatrix*vec4(.0,.0,.0,1.);
        vec4 offset=instanceMatrix*vec4(local,.0);
        gl_Position=projectionMatrix*(center+offset);
      }`,
      fragmentShader: /*glsl*/ `
      varying vec2 vUv;
      varying vec3 tint;
      varying vec2 strength;
      uniform float accent;
      void main() {
        vec2 p=vUv*2.-1.;
        float alpha;
        if (strength.y>.0) {
          float t=vUv.y;
          float a=abs(p.x)/(.14+.90*(1.-t));
          alpha=(1.-smoothstep(.03,1.,a))*pow(t,.7)*smoothstep(.0,.15,1.-t);
        } else {
          float x=max(0.,1.-length(p));
          alpha=x*x*x;
        }
        gl_FragColor=vec4(tint,strength.x*alpha*(1.+.34*accent));
      }`,
    }),
    glows.length,
  )
  const obj = new T.Object3D()
  for (const [i, [x, y, z, w, h, color, gain]] of glows.entries()) {
    obj.position.set(x, y, z)
    obj.scale.set(w, h, 1)
    obj.rotation.z = h > 9 ? -Math.sign(x) * 0.23 : 0
    obj.updateMatrix()
    mesh.setMatrixAt(i, obj.matrix)
    mesh.setColorAt(i, new T.Color(color))
    params.set([gain, h > 9 ? 1 : 0], i * 2)
  }
  geometry.setAttribute('glow', new T.InstancedBufferAttribute(params, 2))
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  return mesh
}

function dust(lights: Lights) {
  const geometry = new T.BufferGeometry()
  const random = randomStream(4321)
  const points: number[] = []
  for (let i = 0; i < 560; i++) points.push(24 * random() - 12, random() * 9, -10 + 14 * random())
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: lights,
    vertexShader: /*glsl*/ `
      uniform float clock, energy;
      varying float a;
      void main(){
        float seed=position.x*20.;
        vec3 p=position;
        p.x+=sin(seed+clock*.56)*.17;
        p.y=mod(p.y+clock*(.053+.013*sin(seed)),9.);
        p.y+=.11*cos(seed+clock*.46);
        a=(.5+.5*sin(seed+clock*.97))*(.34+.36*energy)*smoothstep(.0,2.,p.y);
        vec4 view=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp(46./(-view.z),1.,4.);
      }`,
    fragmentShader: /*glsl*/ `
      varying float a;
      void main() {
        gl_FragColor=vec4(1.,.82,.56,a*(1.-smoothstep(0.,.5,length(gl_PointCoord-.5))));
      }`,
  })
  return new T.Points(geometry, material)
}

/** The balcony and organ are static. Bake their world coordinates once
 * and skip faces that point away from every possible camera position. */
function fittings(boxes: Module[], pipes: Module[]) {
  const material = new T.ShaderMaterial({
    vertexColors: true,
    vertexShader: /*glsl*/ `
      varying vec3 shade;
      void main(){
        vec4 world=vec4(position,1.);
        vec3 n=normal;
        float k=dot(n,normalize(vec3(-.69,.31,.91)));
        float edge=pow(max(0.,dot(n,normalize(vec3(.54,.33,.91)))),6.);
        float l=.24+.77*max(k,0.)+.42*max(n.y,.0)+edge*1.35;
        float vertical=.075+.82*exp(-.56*abs(world.y-2.45));
        float depth=1.-smoothstep(9.,15.,abs(world.x))*.37;
        shade=color*pow(l,1.24)*vertical*depth;
        shade+=vec3(.003,.004,.012)*(.91-.22*vertical);
        if (world.z < -10.1 && abs(world.x)<8.1) {
          float spot=pow(max(.0,cos(world.x*1.36)),3.);
          shade*=.39+spot*1.17;
          shade+=vec3(.007,.011,.024)*(1.-spot);
        }
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: /*glsl*/ `
      varying vec3 shade;
      void main() {
        gl_FragColor=vec4(shade,1.);
        #include <colorspace_fragment>
      }`,
  })
  const pieces: [Module[], T.BufferGeometry][] = [
    [boxes, new T.BoxGeometry()],
    [pipes, new T.CylinderGeometry(0.5, 0.5, 1, 12)],
  ]
  const count = pieces.reduce((n, [items, g]) => n + items.length * g.getAttribute('position').count, 0)
  const pos = new Float32Array(count * 3),
    normals = new Float32Array(count * 3),
    colors = new Float32Array(count * 3)
  const indices: number[] = []
  const obj = new T.Object3D()
  const vertex = new T.Vector3(),
    n = new T.Vector3(),
    color = new T.Color()
  let offset = 0
  for (const [items, geometry] of pieces) {
    const points = geometry.getAttribute('position'),
      facing = geometry.getAttribute('normal')
    const idx = geometry.getIndex()!
    for (const [x, y, z, w, h, d, tint, rot = 0, tilt = 0] of items) {
      obj.position.set(x, y, z)
      obj.rotation.set(0, rot, tilt, 'YXZ')
      obj.scale.set(w, h, d)
      obj.updateMatrix()
      color.setHex(tint)
      for (let i = 0; i < points.count; i++) {
        const o = (offset + i) * 3
        vertex.fromBufferAttribute(points, i).applyMatrix4(obj.matrix).toArray(pos, o)
        n.fromBufferAttribute(facing, i).applyQuaternion(obj.quaternion).toArray(normals, o)
        color.toArray(colors, o)
      }
      for (let i = 0; i < idx.count; i += 3) {
        const a = idx.getX(i) + offset,
          b = idx.getX(i + 1) + offset,
          c = idx.getX(i + 2) + offset
        // Box faces have constant normals. Let the GPU cull curved surfaces.
        const k = 3 * a
        if (
          items !== boxes ||
          -normals[k] * pos[k] +
            normals[k + 1] * (cameraCenter.y - pos[k + 1]) +
            normals[k + 2] * (cameraCenter.z - pos[k + 2]) >
            -0.5
        )
          indices.push(a, b, c)
      }
      offset += points.count
    }
  }
  const mesh = new T.BufferGeometry()
  mesh.setAttribute('position', new T.BufferAttribute(pos, 3))
  mesh.setAttribute('normal', new T.BufferAttribute(normals, 3))
  mesh.setAttribute('color', new T.BufferAttribute(colors, 3))
  mesh.setIndex(indices)
  return new T.Mesh(mesh, material)
}

export function hall(chairs: Chairs, lights: Lights, venue = 0) {
  const group = new T.Group()
  const lightsAt: Glow[] = []
  const boxes: Module[] = [],
    pipes: Module[] = []
  // Evocations of four concert-hall interiors, each with its own silhouette,
  // light temperature, balcony profile and choice of acoustic wall treatment.
  const [brass, wood, midnight, key, fixture] = [
    [0xefa944, 0x53332c, 0x15142a, 0xffdbab, 0xffab45],
    [0xd6a665, 0xb27f46, 0x131a27, 0xf6ecff, 0xffd187],
    [0xc68a65, 0x482a3d, 0x171424, 0xd2bcff, 0xff866c],
    [0xebc8a4, 0x926245, 0x14202c, 0xc2ddff, 0x94ddff],
  ][venue] ?? [0xefa944, 0x53332c, 0x15142a, 0xffdbab, 0xffab45]
  for (let i = 0; i < 4; i++) {
    const z = -2.21 - 1.78 * i
    boxes.push(
      [0, 0.17 + 0.34 * i, z - 0.03, 28, 0.34, 0.06, 0x291b24],
      [0, 0.32 + 0.34 * i, z, 28, 0.034, 0.04, 0xaa603b],
    )
  }
  boxes.push(
    [0, 6, -11.3, 37, 15, 0.56, midnight],
    [0, 1.9, -10.75, 26, 1.11, 0.82, wood],
    [0, 2.46, -10.31, 26, 0.048, 0.12, brass],
    [0, 2.58, -10.62, 17, 0.12, 0.37, 0x391e19],
  )
  if (venue === 1) {
    // Folded wooden reflectors above stepped, angular seating.
    for (let i = -5; i <= 5; i++) {
      const x = i * 1.45,
        angle = i % 2 ? 0.364 : -0.364
      const h = 1.54 + 0.24 * Math.abs(i)
      for (let j = 0; j < 4; j++) {
        const y = 2.42 + h * j
        boxes.push(
          [x, y + h * 0.5, -10.615, 1.53, h - 0.05, 0.16, 0x995c33, angle],
          [x, y, -10.53, 1.54, 0.036, 0.11, brass, angle],
        )
        if (!(i % 2)) lightsAt.push([x, y + 0.18, -10.13, 2.56, 3.11, fixture, 0.33])
      }
    }
    for (let i = -30; i <= 30; i++) {
      const x = i * 0.27
      const y = 2.94 + Math.floor(Math.abs(i) / 9) * 0.38
      boxes.push([x, y, -9.975, 0.281, 0.51, 0.46, wood], [x, y + 0.26, -9.707, 0.281, 0.045, 0.1, brass])
      if (!(i % 3)) lightsAt.push([x, y + 0.26, -9.607, 0.68, 0.64, fixture, 0.59])
    }
  } else if (venue === 2) {
    // Deep rectangular coffered panels, warm bronze reveals.
    for (let i = -7; i <= 7; i++) {
      const x = i * 1.07
      for (let j = 0; j < 6; j++) {
        const y = 3.37 + j * 1.45
        const z = -10.86 + 0.39 * Math.abs(Math.sin(i * 2 + j * 0.4))
        boxes.push([x, y, z, 1.014, 1.33, 0.32, 0x5c3239], [x, y - 0.57, z + 0.17, 1.01, 0.016, 0.026, brass])
      }
      if (!(i % 2)) {
        boxes.push([x, 6, -10.19, 0.037, 6, 0.06, brass])
        lightsAt.push([x, 4.16, -10, 1.91, 6.52, 0xd081d8, 0.39])
      }
    }
  } else if (venue === 3) {
    // Rippled, pale acoustic fins lit by a cool pool of light.
    for (let i = -58; i <= 58; i++) {
      const x = i * 0.137
      const t = Math.sin(x * 1.21)
      const offset = 0.58 * Math.cos(x * 0.94)
      const z = -10.61 + offset * 0.55
      boxes.push([x, 6.59 + t * 0.46, z, 0.094, 7.47, 0.419, 0xb98155, offset * 0.6])
      if (!(i % 9)) lightsAt.push([x, 4.18, -9.98, 3.22, 6.24, fixture, 0.28])
    }
  } else {
    // Central organ and polished bronze pipe lips.
    for (let i = -44; i <= 44; i++) {
      const x = i * 0.179
      const h = 3.37 + 2.87 * Math.pow(0.5 + 0.5 * Math.cos(x * 1.31), 1.5) + 1.26 * (1 - Math.abs(x) / 8)
      const z = -10.64 + 0.136 * Math.cos(x * 1.31)
      const color = Math.abs(i) % 3 === 0 ? 0x984428 : 0x795240
      pipes.push(
        [x, h * 0.5 + 2.68, z, 0.157, h, 0.157, color],
        [x, 3.31, z, 0.164, 0.047, 0.164, brass],
        [x, 3.48, z, 0.166, 0.185, 0.166, 0x311c19],
      )
      if (!(i % 13)) {
        boxes.push([x, 6.2, z + 0.18, 0.152, 8, 0.197, 0x352121], [x, 6.2, z + 0.29, 0.051, 8, 0.11, brass])
        lightsAt.push([x, 3.2, z + 0.42, 1.97, 4.6, 0xffb268, 0.39])
      }
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 40; i++) {
      const a = (i / 39) * Math.PI * 0.57
      const x = side * (8.08 + 6.23 * Math.sin(a)),
        z = -4.75 - 6.2 * Math.cos(a)
      const rot = -side * a
      const front = (d: number) => [x + Math.sin(rot) * d, z + Math.cos(rot) * d]
      boxes.push([x, 6.1, z, 0.35, 13, 0.52, i % 2 ? 0x21182c : 0x351f28, rot])
      if (i % 5 === 1) {
        const [u, v] = front(0.33)
        boxes.push([u, 6.1, v, 0.097, 13, 0.065, 0xa36b45, rot])
      }
      for (const step of [2.23, 5.67, 9.4]) {
        const tilt = venue === 3 ? side * 0.24 * Math.cos(i * 0.172) : 0
        const base =
          step + (venue === 1 ? 0.32 * Math.floor(i / 9) : venue === 3 ? 0.48 * Math.sin(i * 0.172) : 0)
        for (const [off, depth, h, color] of [
          [0, 0.67, 1.04, wood],
          [-0.34, 0.89, 0.07, brass],
          [0.38, 0.89, 0.041, 0xd48439],
          [0.5, 0.96, 0.09, brass],
          [0.73, 0.82, 0.04, 0x7e5038],
        ]) {
          const [u, v] = front(depth * 0.5)
          boxes.push([u, base + off, v, 0.364, h, depth, color, rot, tilt])
        }
        if (!(i % 3)) {
          const [u, v] = front(1.09)
          lightsAt.push(
            [u, base + 0.55, v, 1.46, 1.46, fixture, 0.44],
            [u, base + 0.55, v, 0.134, 0.134, 0xffdc88, 4],
          )
        }
      }
    }
    for (let i = 0; i < 24; i++) {
      const z = -6 + i * 0.69
      boxes.push([side * 14, 5.4, z, 0.4, 16, 0.696, i % 2 ? midnight : wood])
      if (!(i % 2)) {
        boxes.push([side * 13.8, 6, z, 0.08, 13, 0.04, brass])
        lightsAt.push([side * 13.57, 4.36, z, 1.43, 2.13, fixture, 0.76])
      }
    }
    for (const [x, z, w, alpha] of [
      [2.9, -7.4, 4.47, 0.09],
      [7.8, -5, 5.32, 0.095],
      [3.9, 0.13, 3.43, 0.078],
      [8.34, 2.85, 4.26, 0.127],
    ]) {
      lightsAt.push([x * side, 4.12, z, w, 13.38, key, alpha * 1.7])
    }
  }
  for (const p of chairs) {
    if (p.instrument === 'Timpani') continue
    const [x, z] = placement(p, 1.04, p.stand + 0.15)
    lightsAt.push([x, p.y + 1.07, z, 0.76, 0.51, 0xffc679, 0.31])
  }
  group.add(floor(chairs), fittings(boxes, pipes), luminosity(lightsAt, lights), dust(lights))
  return group
}
