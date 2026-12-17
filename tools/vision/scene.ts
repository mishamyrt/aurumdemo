import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

type Point = [number, number, number]
const { sin, cos, PI } = Math
const iron = 0x383c3b,
  dark = 0x222522,
  steel = 0x87908d,
  pale = 0xd5d3c6
const yellow = 0xf3a716,
  light = 0xffc442,
  rust = 0x9b6224,
  glass = 0x24414b
const up = new T.Vector3(0, 1, 0)

function group(parent: T.Object3D, x = 0, y = 0, z = 0) {
  const part = new T.Group()
  part.position.set(x, y, z)
  parent.add(part)
  return part
}

// Batch the rigid parts of each assembly into a single draw call.
function assembly(parent: T.Object3D, build: (tools: Tools) => void) {
  const parts: T.BufferGeometry[] = []
  function add(shape: T.BufferGeometry, color: number, at: Point, rotation?: T.Quaternion) {
    const geo = shape.index ? shape.toNonIndexed() : shape
    geo.deleteAttribute('uv')
    if (rotation) geo.applyQuaternion(rotation)
    geo.translate(...at)
    const rgb = new T.Color(color)
    const colors = new T.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3)
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, rgb.r, rgb.g, rgb.b)
    geo.setAttribute('color', colors)
    parts.push(geo)
  }
  function box(at: Point, size: Point, color: number) {
    add(new T.BoxGeometry(...size), color, at)
  }
  function span(a: Point, b: Point, color: number, r: number, w?: number) {
    const axis = new T.Vector3(...b).sub(new T.Vector3(...a))
    const shape = w
      ? new T.BoxGeometry(w, axis.length(), r)
      : new T.CylinderGeometry(r, r, axis.length(), r > 0.3 ? 32 : 10)
    const mid = a.map((v, i) => (v + b[i]) / 2) as Point
    add(shape, color, mid, new T.Quaternion().setFromUnitVectors(up, axis.normalize()))
  }
  build({ add, box, span })
  const geo = mergeGeometries(parts)
  const mesh = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.87, flatShading: true }),
  )
  mesh.castShadow = mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}
type Tools = {
  box: (at: Point, size: Point, color: number) => void
  span: (a: Point, b: Point, color: number, r: number, w?: number) => void
  add: (shape: T.BufferGeometry, color: number, at: Point, rotation?: T.Quaternion) => void
}

function plate(points: number[][], width: number) {
  const shape = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)))
  return new T.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false }).translate(0, 0, -width / 2)
}

// Both ends of the telescopic cylinder stay pinned to their respective assemblies.
function hydraulic(parent: T.Group, base: Point, moving: T.Group, pin: Point, radius: number) {
  const cylinder = group(parent, ...base)
  const rod = group(cylinder)
  assembly(cylinder, ({ span }) => span([0, 0, 0], [0, 1, 0], iron, radius))
  assembly(rod, ({ span }) => span([0, 0, 0], [0, 1, 0], pale, radius * 0.63))
  const end = new T.Vector3()
  moving.localToWorld(end.set(...pin))
  const barrel = parent.worldToLocal(end).distanceTo(cylinder.position) * 0.7
  return () => {
    parent.worldToLocal(moving.localToWorld(end.set(...pin))).sub(cylinder.position)
    const length = end.length()
    cylinder.quaternion.setFromUnitVectors(up, end.normalize())
    cylinder.scale.y = barrel
    rod.position.y = 0.98
    rod.scale.y = length / barrel - 0.98
  }
}

const rockColors = [0x8e714e, 0x746044, 0x58493b, 0xb2946b, 0x977d5b, 0x625546]

// Local origin at the lip. The toe stays on the floor as the back of the pile recedes.
function payload(parent: T.Group, rand: () => number, lip: Point, length: number, width: number, height: number) {
  const load = group(parent, ...lip)
  const nx = Math.ceil(length * 14), nz = Math.ceil(width * 14)
  const surface = (u: number, v: number) => {
    const crest = 0.54 + 0.09 * sin(7 * v)
    const shoulder = Math.abs(v - 0.1 * sin(9 * u))
    const slope = Math.min(1, u / crest) - 0.74 * Math.max(0, u - crest)
    const ripple = 0.05 * sin(18 * u + 3 * v) + 0.04 * cos(13 * v - 4 * u)
    return height * Math.max(0.02, 0.05 + slope * (1 - 0.4 * shoulder + ripple))
  }
  assembly(load, ({ add }) => {
    const base = new T.PlaneGeometry(length, width, nx, nz).rotateX(-PI / 2)
    const pos = base.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const u = 0.5 - pos.getX(i) / length, v = 2 * pos.getZ(i) / width
      const edge = u > 0.999 || Math.abs(v) > 0.999 || u < 0.001
      pos.setY(i, edge ? 0 : surface(u, v) * (0.92 + 0.12 * rand()))
    }
    base.computeVertexNormals()
    add(base, 0x766046, [-length / 2, 0, 0])
    for (let i = 0; i < nx * nz; i++) {
      const u = (i % nx + rand()) / nx, v = 2 * (Math.floor(i / nx) + rand()) / nz - 1
      const y = surface(u, v)
      const r = Math.min(0.032 + rand() ** 2 * 0.09, y * 0.72)
      const rock = new T.IcosahedronGeometry(r)
        .scale(0.7 + rand() * 0.55, 0.48 + rand() * 0.5, 0.65 + rand() * 0.45)
        .rotateY(rand() * PI).rotateX(rand())
      add(rock, rockColors[Math.floor(rand() * rockColors.length)], [
        -r - (length - 2 * r) * u, y - 0.018, (width / 2 - r) * v,
      ])
    }
  })
  return load
}

function tyre(parent: T.Group, x: number, r: number, track: number, width: number) {
  const wheel = group(parent, x, r + 0.045, 0)
  assembly(wheel, ({ span }) => {
    for (const s of [-1, 1]) {
      const z = track * s
      const rim = (offset: number, depth: number, radius: number, color: number) =>
        span([0, 0, z + s * offset], [0, 0, z + s * (offset + depth)], color, radius)
      const face = width / 2
      rim(-face, width, r * 0.96, 0x171917)
      rim(face, 0.028, r * 0.84, dark)
      rim(face + 0.028, 0.02, r * 0.57, light)
      rim(face + 0.048, 0.027, r * 0.45, rust)
      rim(face + 0.075, 0.048, r * 0.26, yellow)
      for (let i = 0; i < 20; i++) {
        const a = i * PI / 10
        span([r * 0.944 * cos(a), r * 0.944 * sin(a), z - face],
          [r * 0.944 * cos(a + 0.12), r * 0.944 * sin(a + 0.12), z + face], dark, r * 0.063)
        if (i % 2 === 0) {
          const bx = r * 0.35 * cos(a), by = r * 0.35 * sin(a)
          span([bx, by, z + s * (face + 0.075)], [bx, by, z + s * (face + 0.091)], steel, 0.022)
        }
      }
    }
  })
  return wheel
}

export function truck(scene: T.Scene, rand: () => number) {
  const vehicle = group(scene, -1.23, 0, 1.98)
  const body = group(vehicle, 0, 1.62, 0)
  assembly(vehicle, ({ box, span }) => {
    box([-1.85, 0.83, 0], [3.38, 0.55, 1.53], iron)
    box([-3.14, 1.27, 0], [1.24, 0.64, 1.99], yellow)
    box([-3.74, 0.87, 0], [0.22, 0.27, 2.1], yellow)
    box([-3.78, 1.34, 0], [0.05, 0.48, 1.35], dark)
    for (let i = 0; i < 6; i++) box([-3.81, 1.15 + i * 0.077, 0], [0.03, 0.022, 1.34], steel)
    box([-3.1, 1.64, 0], [1.47, 0.13, 2.24], light)
    box([-3.06, 2.06, 0.41], [0.89, 0.84, 1.07], yellow)
    box([-3.07, 2.12, 0.41], [0.9, 0.51, 1.09], glass)
    box([-3.08, 2.52, 0.41], [1.02, 0.12, 1.21], light)
    for (const s of [-1, 1]) {
      box([-3.79, 1.38, s * 0.83], [0.05, 0.14, 0.24], 0xffedb5)
      box([-3.17, 1.17, s * 1.04], [1.25, 0.13, 0.19], yellow)
      span([-2.53, 1.3, s * 0.7], [-2.53, 2.49, s * 0.7], iron, 0.071)
      for (const x of [-3.47, -2.68]) box([x, 2.12, 0.41 + s * 0.53], [0.06, 0.6, 0.06], yellow)
      span([-3.73, 2.04, s * 1.05], [-3.73, 2.04, -s * 1.05], yellow, 0.025)
      span([-3.73, 1.66, s * 1.05], [-3.73, 2.04, s * 1.05], yellow, 0.026)
    }
    for (let i = 0; i < 4; i++) box([-2.61, 0.51 + i * 0.23, 1.03], [0.33, 0.055, 0.14], steel)
  })
  const wheels = [-3.12, -1.58, -0.55].map((x) => tyre(vehicle, x, 0.49, 0.77, 0.45))
  assembly(vehicle, ({ box, span }) => {
    box([-1.18, 1.18, 0], [2.26, 0.19, 1.68], iron)
    for (const s of [-1, 1]) {
      box([-1.09, 1.15, s * 0.95], [2.1, 0.09, 0.35], yellow)
      span([-0.04, 1.21, s * 0.66], [0, 1.62, s * 0.66], iron, 0.095)
      span([-3.52, 2.26, s * 0.88], [-3.54, 2.26, s * 1.19], iron, 0.023)
      box([-3.54, 2.22, s * 1.19], [0.075, 0.19, 0.11], dark)
    }
    box([-3.06, 2.64, 0.41], [0.15, 0.12, 0.15], 0xeb6714)
    for (let i = 0; i < 4; i++) box([-3.01 + i * 0.12, 1.87, -0.58], [0.06, 0.33, 0.55], iron)
  })
  assembly(body, ({ box, span, add }) => {
    box([-1.09, 0, 0], [2.8, 0.14, 2.12], rust)
    box([-2.44, 0.6, 0], [0.12, 1.31, 2.22], yellow)
    box([-2.84, 1.26, 0], [0.94, 0.09, 2.35], light)
    for (const s of [-1, 1]) {
      const z = 1.04 * s
      add(plate([[-2.5, 0], [0.27, 0], [-0.12, 0.74], [-2.5, 1.12]], 0.13), yellow, [0, 0, z])
      span([-2.51, 1.12, z], [-0.09, 0.74, z], light, 0.19, 0.085)
      box([-1.11, 0.04, z], [2.81, 0.115, 0.18], light)
      for (let i = 0; i < 5; i++) {
        const x = -2.4 + i * 0.47
        span([x, 0.05, z * 1.08], [x + 0.19, 1.07 - i * 0.074, z * 1.08], light, 0.09, 0.1)
      }
      span([0, 0.03, z], [0, 0.03, z * 1.12], iron, 0.094)
    }
  })
  const load = payload(body, rand, [0.29, 0.07, 0], 2.65, 1.94, 1.16)
  const rams = [-0.58, 0.58].map(z => hydraulic(vehicle, [-2.06, 1.06, z], body, [-1.04, -0.07, z], 0.102))
  function lift(_rise: number, tip: number) {
    body.rotation.z = -tip * 0.88
    rams.forEach(update => update())
  }
  return { vehicle, load, lift, wheels }
}

// The loader pushes forward. The excavator curls a narrower, deeper bucket back toward the cab.
function bucket(parent: T.Group, rand: () => number, excavator: boolean) {
  const pivot = group(parent, 0, excavator ? -1.65 : 0)
  const scoop = group(pivot, excavator ? 0.19 : -0.14, excavator ? -0.78 : -0.21)
  if (excavator) scoop.rotation.y = PI
  const width = excavator ? 1.16 : 1.78
  const length = excavator ? 1.05 : 1.21
  const wall = excavator
    ? [[0, 0.85], [0, 0.32], [0.1, 0.1], [0.32, 0], [length, 0], [0.7, 0.46], [0.28, 0.85]]
    : [[0, 0.83], [0, 0.17], [0.17, 0], [length, 0], [0.65, 0.6], [0.48, 0.83]]
  assembly(scoop, ({ box, span, add }) => {
    box([length / 2 + 0.06, 0, 0], [length - 0.12, 0.1, width], iron)
    for (let i = 0; i < (excavator ? 3 : 2); i++) {
      const [x, y] = wall[i], [u, v] = wall[i + 1]
      span([x, y, 0], [u, v, 0], yellow, width, 0.1)
    }
    for (const s of [-1, 1]) {
      const z = s * width / 2
      add(plate(wall, 0.075), yellow, [0, 0, z])
      span([0.14, 0.085, z], [length, 0.04, z], rust, 0.105, 0.085)
      span([0.6, 0.54, z], [length, 0.04, z], light, 0.096, 0.063)
      box([0.15, 0.16, z * 1.04], [0.075, 0.21, 0.035], rust)
    }
    box([0.02, 0.83, 0], [0.13, 0.09, width + 0.1], light)
    for (let i = 0; i < 7; i++)
      box([length, 0, (i - 3) * width / 7], [0.21, 0.09, width / 12], steel)
  })
  assembly(pivot, ({ span }) => {
    span([0, 0, -width / 2 - 0.06], [0, 0, width / 2 + 0.06], iron, 0.11)
    span([0, 0, -width / 2 - 0.076], [0, 0, width / 2 + 0.076], steel, 0.062)
  })
  const load = payload(scoop, rand, [length - 0.025, 0.05, 0], length - 0.09, width - 0.08, 0.66)
  return { pivot, load }
}

function tracks(vehicle: T.Group) {
  assembly(vehicle, ({ box, span }) => {
    box([0, 0.54, 0], [2.28, 0.36, 1.68], iron)
    span([0, 0.71, 0], [0, 0.94, 0], dark, 0.91)
    for (const s of [-1, 1]) {
      const z = s * 0.8
      box([0, 0.44, z], [2.74, 0.7, 0.5], dark)
      for (let i = 0; i < 7; i++) {
        const x = (i - 3) * 0.455
        const end = i === 0 || i === 6
        const radius = end ? 0.35 : 0.192
        const y = end ? 0.44 : 0.285
        const hub = (depth: number, r: number, c: number) =>
          span([x, y, z - s * 0.25], [x, y, z + s * depth], c, r)
        hub(0.27, radius, iron)
        hub(0.286, radius * 0.71, end ? rust : dark)
        hub(0.305, radius * 0.46, end ? yellow : steel)
      }
      for (let i = 0; i < 15; i++)
        for (const y of [0.072, 0.807]) box([(i - 7) * 0.19, y, z], [0.166, 0.085, 0.56], iron)
      for (const end of [-1, 1]) {
        for (let j = 0; j < 6; j++) {
          const a = (j + 0.5) * PI / 6
          const x = end * (1.365 + 0.365 * sin(a)), y = 0.44 + 0.365 * cos(a)
          span([x, y, z - 0.28], [x, y, z + 0.28], iron, 0.076)
        }
      }
    }
  })
}

export function machine(scene: T.Scene, rand: () => number, excavator: boolean) {
  const vehicle = group(scene, excavator ? -4.05 : -3.87, 0, 1.98)
  const wheels = excavator ? [] : [-1.03, 1.05].map(x => tyre(vehicle, x, 0.59, 0.86, 0.53))
  if (excavator) tracks(vehicle)
  assembly(vehicle, ({ box, span, add }) => {
    if (excavator) {
      box([0, 1.02, 0], [3.04, 0.27, 1.95], yellow)
      add(plate([[-1.71, 1], [-1.72, 1.56], [-1.48, 1.81], [-0.29, 1.81], [-0.19, 1]], 1.94), yellow, [0, 0, 0])
      box([-1.69, 1.19, 0], [0.1, 0.26, 1.96], iron)
      box([-0.94, 1.83, 0], [0.88, 0.06, 1.7], light)
    } else {
      box([0, 0.83, 0], [3.06, 0.63, 1.36], yellow)
      box([-1.04, 1.38, 0], [1.32, 0.59, 1.64], yellow)
      box([-1.04, 1.71, 0], [1.34, 0.095, 1.68], light)
      box([-1.71, 1.38, 0], [0.04, 0.46, 1.29], iron)
      for (const s of [-1, 1]) {
        for (const x of [-1.05, 1.05]) {
          box([x, 1.32, s * 0.92], [0.99, 0.09, 0.51], yellow)
          span([x - 0.5, 1.32, s * 0.92], [x - 0.75, 1.07, s * 0.92], yellow, 0.5, 0.08)
        }
        for (const y of [0.36, 0.61, 0.86]) box([0, y, s * 0.89], [0.49, 0.07, 0.29], steel)
      }
    }
    const x = excavator ? 0.64 : -0.1, z = excavator ? 0.46 : 0
    span([-0.84, 1.5, -0.51], [-0.84, 2.19, -0.51], iron, 0.073)
    box([x, 1.28, z], [1.14, 0.54, 1.02], yellow)
    box([x, 1.99, z], [1, 1.08, 0.94], glass)
    box([x, 2.55, z], [1.16, 0.12, 1.08], light)
    box([x - 0.28, 2.68, z], [0.13, 0.14, 0.13], 0xeb6714)
    for (const side of [-1, 1]) {
      const outer = excavator ? 0.98 : 0.83
      for (let i = 0; i < 9; i++) box([-1.35 + i * 0.087, 1.49, side * outer], [0.047, 0.27, 0.04], iron)
      for (const end of [-1, 1]) box([x + end * 0.484, 1.99, z + 0.46 * side], [0.072, 1.1, 0.07], iron)
      box([x - 0.16, 1.99, z + 0.48 * side], [0.051, 1.1, 0.045], yellow)
      box([x, 1.77, z + 0.48 * side], [1, 0.04, 0.04], iron)
      box([x + 0.565, 2.49, z + 0.39 * side], [0.08, 0.085, 0.16], 0xffedb5)
      span([x + 0.48, 2.33, z + 0.44 * side], [x + 0.51, 2.35, z + 0.65 * side], iron, 0.019)
      box([x + 0.51, 2.29, z + 0.65 * side], [0.064, 0.19, 0.11], dark)
    }
  })

  const arm = group(vehicle, excavator ? 0.48 : 1.1, 1.28, excavator ? -0.22 : 0)
  const elbow = group(arm, excavator ? 2.42 : 2.6, excavator ? 2.76 : 0)
  const rams: (() => void)[] = []
  if (excavator) {
    assembly(arm, ({ span, add }) => {
      add(plate([[-0.18, 0.06], [0.59, 2.24], [0.82, 2.49], [2.42, 2.94],
        [2.49, 2.61], [1.05, 2.09], [0.16, -0.07]], 0.36), yellow, [0, 0, 0])
      span([0.89, 2.47, 0.11], [2.17, 2.85, 0.11], dark, 0.038)
      span([0.94, 2.14, -0.32], [0.94, 2.14, 0.32], iron, 0.112)
    })
    for (const z of [-0.23, 0.23])
      rams.push(hydraulic(vehicle, [1.31, 1.16, z - 0.22], arm, [0.94, 2.14, z], 0.079))
    assembly(elbow, ({ span, add }) => {
      add(plate([[-0.17, 0.42], [0.13, 0.43], [0.19, 0], [0.12, -1.65], [-0.12, -1.65],
        [-0.21, 0]], 0.32), light, [0, 0, 0])
      span([0, 0, -0.24], [0, 0, 0.24], iron, 0.126)
      span([0, 0, -0.25], [0, 0, 0.25], steel, 0.058)
    })
    rams.push(hydraulic(arm, [0.76, 2.42, 0], elbow, [0, 0.4, 0], 0.085))
  } else {
    assembly(arm, ({ span, add }) => {
      for (const z of [-0.43, 0.43]) {
        add(plate([[-0.1, -0.12], [0, 0.14], [1.1, 0.22], [2.64, 0.11],
          [2.63, -0.11], [1.14, -0.12]], 0.21), yellow, [0, 0, z])
        span([0, 0, z - 0.16], [0, 0, z + 0.16], iron, 0.1)
        span([1.37, 0, z - 0.16], [1.37, 0, z + 0.16], iron, 0.09)
      }
      span([0.31, 0.3, -0.43], [0.31, 0.3, 0.43], iron, 0.1)
      for (const z of [-0.43, 0.43])
        span([0.3, 0, z], [0.31, 0.3, z], yellow, 0.16, 0.2)
      span([1.64, 0, -0.43], [1.64, 0, 0.43], iron, 0.105)
    })
    for (const z of [-0.43, 0.43])
      rams.push(hydraulic(vehicle, [0.78, 0.78, z], arm, [1.37, 0, z], 0.081))
  }
  const { pivot, load } = bucket(elbow, rand, excavator)
  if (excavator) {
    rams.push(hydraulic(elbow, [0.14, -0.1, 0], pivot, [0.17, -0.28, 0], 0.068))
  } else {
    assembly(pivot, ({ span }) => {
      for (const z of [-0.13, 0.13])
        span([-0.13, 0.26, z], [-0.34, 0.42, z], yellow, 0.085, 0.17)
      span([-0.34, 0.42, -0.2], [-0.34, 0.42, 0.2], iron, 0.085)
    })
    rams.push(hydraulic(arm, [0.31, 0.3, 0], pivot, [-0.34, 0.42, 0], 0.09))
  }
  function lift(rise: number, tip: number) {
    arm.rotation.z = excavator ? -0.065 + 0.095 * rise : 0.04 + rise * 0.62
    elbow.rotation.z = excavator ? 0.8 * rise - arm.rotation.z : 0
    const pitch = excavator ? -0.38 + 1.42 * tip : 0.29 - 1.27 * tip
    pivot.rotation.z = pitch - arm.rotation.z - elbow.rotation.z
    rams.forEach(update => update())
  }
  return { vehicle, load, lift, wheels }
}

// The bucket must clear the receiver before the loader moves over it.
export function positionMachine(rig: ReturnType<typeof machine>, type: string, t: number) {
  const ease = T.MathUtils.smoothstep
  const truck = type === 'truck', excavator = type === 'excavator'
  const travel = 1 - ease(t, 0, 1.68)
  const retreat = type === 'loader' ? ease(t, 5.85, 6.8) * 0.63 : 0
  const offset = (excavator ? 0 : 2.4 * travel) + retreat
  rig.vehicle.position.x = (truck ? -1.23 : excavator ? -4.05 : -3.87) - offset
  for (const wheel of rig.wheels) wheel.rotation.z = offset / (truck ? 0.49 : 0.59)

  const rise = ease(t, 0.05, 2.54) - 0.43 * ease(t, 5.9, 6.8)
  const tip = ease(t, truck ? 2.1 : 2.52, 4.27) - ease(t, 5.25, 6.6)
  rig.lift(rise, tip)

  const remaining = 1 - ease(t, 3.32, 4.96)
  rig.load.scale.set(0.18 + 0.82 * remaining, Math.sqrt(remaining), 1)
  rig.load.visible = remaining > 0.002
}

const beltX = 0.46

function washPlant(scene: T.Scene) {
  const rotor = group(scene, 2.77, 2.22, -1.89)
  assembly(rotor, ({ span, box }) => {
    const ring = (x: number, d: number, r: number, c: number) => span([x, 0, 0], [x + d, 0, 0], c, r)
    ring(-1.81, 3.62, 0.84, iron)
    for (let j = 0; j < 20; j++) {
      const a = (j * PI) / 10
      box([0, 0.81 * cos(a), 0.81 * sin(a)], [3.57, 0.073, 0.073], steel)
    }
    for (const i of [-1.77, -1.18, -0.28, 0.28, 1.18, 1.77]) {
      ring(i - 0.09, 0.18, 0.91, yellow)
      ring(i - 0.102, 0.02, 0.925, rust)
      for (let j = 0; j < 10; j++) {
        const a = (j * PI) / 5
        box([i, 0.88 * cos(a), 0.88 * sin(a)], [0.06, 0.055, 0.055], pale)
      }
    }
    ring(1.86, 0.02, 0.74, dark)
    ring(1.88, 0.025, 0.6, iron)
    for (let i = 0; i < 6; i++) {
      const a = (i * PI) / 3
      span([1.93, 0, 0], [1.93, 0.71 * cos(a), 0.71 * sin(a)], yellow, 0.039)
    }
    ring(1.92, 0.22, 0.18, steel)
  })
  assembly(scene, ({ box, span, add }) => {
    // Feed hopper and inclined belt
    const hopper = new T.CylinderGeometry(1.49, 0.62, 0.77, 4, 1, true).rotateY(PI / 4)
    add(hopper, yellow, [0, 0.79, 1.98])
    add(hopper.clone().scale(-0.96, 1, 0.96), rust, [0, 0.79, 1.98])
    for (let i = -4; i <= 4; i++)
      box([0, 1.04, 1.98 + i * 0.2], [1.92, 0.07, 0.055], iron)
    box([0, 0.49, 1.98], [0.99, 0.24, 1], dark)
    for (const s of [-1, 1]) {
      box([0, 1.17, 1.98 + s * 1.05], [2.26, 0.15, 0.12], iron)
      box([s * 1.05, 1.17, 1.98], [0.13, 0.15, 2.12], iron)
      for (const z of [1.31, 2.65]) box([s * 0.67, 0.44, z], [0.14, 0.88, 0.14], iron)
      const rail = beltX + s * 0.56
      span([rail, 0.54, 1.32], [rail, 3.79, -1.98], yellow, 0.22, 0.11)
      span([rail, 0.06, 1.32], [rail, 3.31, -1.98], iron, 0.046)
      for (let i = 0; i < 9; i++) {
        const a = i * 0.36
        span([rail, a + 0.12, 1.28 - a], [rail, a + 0.38, 1.45 - a], steel, 0.037)
      }
      for (const z of [-1.83, -0.42]) {
        box([rail, (1.59 - z) / 2, z], [0.12, 1.59 - z, 0.12], iron)
      }
      span([rail, 0, -0.42], [rail, 3.26, -1.83], iron, 0.04)
    }
    span([beltX, 0.59, 1.3], [beltX, 3.8, -1.94], dark, 0.12, 1.04)
    box([beltX, 3.62, -1.94], [1.26, 0.47, 0.65], yellow)
    span([beltX, 3.44, -1.94], [1.25, 2.44, -1.94], steel, 0.65, 0.86)
    // Steel supports, access platform and walkway
    box([2.77, 1.11, -1.89], [4.6, 0.24, 2.36], iron)
    for (const x of [0.75, 2.7, 4.79]) {
      for (const z of [-2.9, -0.84]) {
        box([x, 0.62, z], [0.18, 1.24, 0.18], steel)
        box([x, 0.12, z], [0.45, 0.24, 0.45], pale)
        if (x < 4) span([x, 0.12, z], [x + 2, 1.1, z], iron, 0.055)
      }
    }
    for (const x of [1.55, 3.92]) {
      box([x, 1.34, -1.89], [0.37, 0.29, 2.05], yellow)
      for (const z of [-1.22, -2.56]) span([x - 0.22, 1.5, z], [x + 0.22, 1.5, z], iron, 0.2)
    }
    box([3.13, 1.14, -0.43], [3.82, 0.14, 0.69], steel)
    for (let i = 0; i < 6; i++) box([1.34 + i * 0.708, 1.62, -0.12], [0.047, 0.95, 0.047], yellow)
    for (const y of [1.65, 2.07]) box([3.13, y, -0.12], [3.68, 0.048, 0.048], light)
    for (let i = 0; i < 6; i++)
      box([4.51, 1.05 - i * 0.182, 0.08 + i * 0.22], [0.84, 0.09, 0.24], steel)
    for (const x of [4.1, 4.94]) {
      span([x, 2.07, -0.12], [x, 0.86, 1.4], yellow, 0.032)
      span([x, 0, 1.4], [x, 0.86, 1.4], yellow, 0.032)
    }
    // Washing channel, spray bar and return pipe
    span([2.6, 0.9, -1.5], [2.6, 0.12, 3.4], steel, 0.13, 1.73)
    for (const x of [1.78, 3.42]) span([x, 1.04, -1.5], [x, 0.26, 3.4], iron, 0.38, 0.1)
    for (let i = 0; i < 9; i++) {
      const z = 0.1 + i * 0.36
      box([2.6, 0.81 - z * 0.16, z], [1.64, 0.065, 0.048], pale)
    }
    span([0.48, 3.43, -1.89], [4.4, 3.43, -1.89], steel, 0.092)
    span([4.4, 3.43, -1.89], [4.4, 3.43, -3.39], steel, 0.092)
    span([4.4, 0.25, -3.39], [4.4, 3.43, -3.39], steel, 0.092)
    for (let i = 0; i < 5; i++)
      span([1.29 + i * 0.67, 3.43, -1.89], [1.29 + i * 0.67, 3.05, -1.89], steel, 0.043)
    // Small corrugated control cabin
    box([-2.29, 0.83, -2.6], [2.34, 1.66, 1.66], 0xc1bba6)
    box([-2.29, 1.69, -2.6], [2.52, 0.12, 1.82], iron)
    for (let i = 0; i < 19; i++) box([-3.39 + i * 0.122, 0.82, -1.75], [0.029, 1.63, 0.04], pale)
    box([-2.07, 1.05, -1.7], [1.32, 0.68, 0.075], glass)
    box([-2.07, 1.05, -1.65], [0.058, 0.7, 0.045], pale)
    box([-3.09, 0.72, -1.7], [0.51, 1.44, 0.095], iron)
    span([-1.45, 1.72, -3.14], [-1.45, 2.94, -3.14], steel, 0.028)
    span([-1.45, 2.94, -3.14], [-1.45, 3.07, -3.14], 0xe6632b, 0.075)
  })
  return rotor
}

function yard(scene: T.Scene, rand: () => number) {
  assembly(scene, ({ box, add }) => {
    box([0, -0.38, 0], [12.25, 0.55, 7.86], 0x786651)
    box([0, -0.16, 0], [12.27, 0.31, 7.88], 0xa18b69)
    box([0, -0.022, 0], [12.28, 0.05, 7.89], 0xc1b194)
    // Compacted haul road and tyre tracks
    box([-3.07, 0.013, 1.98], [6.12, 0.024, 2.75], 0xac9777)
    for (const z of [1.16, 2.8]) box([-3.06, 0.035, z], [6.1, 0.012, 0.39], 0x9b8669)
    for (const [x, z, r] of [
      [-4.9, -2.36, 1.2],
      [-5.37, -1.23, 0.7],
      [-4.3, -1.1, 0.64],
      [5.3, 2.5, 0.73],
      [4.38, 2.84, 0.47],
      [-0.94, 3.6, 0.29],
    ]) {
      const shape = new T.ConeGeometry(r, r * 0.94, 15, 4)
      const pos = shape.attributes.position
      for (let i = 0; i < pos.count; i++) {
        const h = pos.getY(i)
        pos.setY(i, h + (rand() - 0.5) * 0.13)
      }
      add(shape, 0x806c51, [x, r * 0.45, z])
      for (let i = 0; i < 118; i++) {
        const a = rand() * 2 * PI,
          d = rand() * r
        add(new T.DodecahedronGeometry(0.03 + rand() * 0.094), rand() > 0.5 ? 0x948164 : 0x75634e, [
          x + d * cos(a),
          0.91 * (r - d),
          z + d * sin(a),
        ])
      }
    }
    for (let i = 0; i < 1250; i++) {
      const x = rand() * 12.1 - 6.05,
        z = rand() * 7.68 - 3.84
      const r = 0.009 + rand() ** 3 * 0.062
      add(new T.IcosahedronGeometry(r).scale(1, 0.53, 1), rand() > 0.5 ? 0x9d8b72 : 0xd9cdb5, [
        x,
        0.02,
        z,
      ])
    }
    for (let i = 0; i < 2300; i++) {
      const y = rand() * 0.6 - 0.64,
        c = rand() > 0.5 ? 0x665643 : 0xb8a084
      const w = rand() * 0.093,
        h = rand() * 0.034
      if (i < 1450) box([rand() * 12.23 - 6.115, y, 3.93], [w, h, 0.035], c)
      else box([6.125, y, rand() * 7.8 - 3.9], [0.03, h, w], c)
    }
  })
}

function createYard(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true })
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-8.1, 8.1, 5.25, -5.25, 0.1, 70)
  camera.position.set(9, 12.5, 19)
  camera.lookAt(0, 0.64, 0)
  camera.updateMatrixWorld()
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const sun = new T.DirectionalLight(0xfff0cf, 2.55)
  sun.position.set(-5, 12, 6)
  sun.castShadow = true
  sun.shadow.mapSize.set(1536, 1536)
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 28 })
  sun.shadow.normalBias = 0.019
  sun.shadow.bias = -0.00015
  scene.add(sun, new T.HemisphereLight(0xfffaff, 0xdec89e, 1.58))
  const ground = new T.Mesh(new T.PlaneGeometry(30, 30), new T.ShadowMaterial({ opacity: 0.075 }))
  ground.position.y = -0.67
  ground.rotation.x = -PI / 2
  ground.receiveShadow = true
  scene.add(ground)
  let seed = 8345
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  yard(scene, rand)
  const rotor = washPlant(scene)
  return { scene, renderer, camera, rotor, rand }
}

export function createDeck(canvas: HTMLCanvasElement) {
  const { scene, renderer, camera } = createYard(canvas)
  scene.background = new T.Color(0xd3cabb)
  camera.position.set(13, 12.5, 6)
  camera.lookAt(2.84, 0.96, 1.83)
  Object.assign(camera, { left: -2.51, right: 2.51, top: 2.19, bottom: -2.19 })
  camera.updateProjectionMatrix()

  assembly(scene, ({ box }) => {
    box([3.2, -0.035, 4.7], [6.8, 0.08, 1.6], 0xc1b194)
  })
  const deck = group(scene, 2.6, 0.81, 0)
  deck.rotation.x = 0.158
  assembly(deck, ({ box }) => {
    box([0, -0.024, 1.7], [1.52, 0.038, 3.4], 0x38494a)
    for (let index = 0; index < 38; index++)
      box([0, 0.005, index * 0.09], [1.51, 0.022, 0.014], 0x697975)
    for (const side of [-1, 1])
      box([side * 0.82, 0.185, 1.8], [0.105, 0.055, 3.19], yellow)
  })
  const cover = group(deck, -0.82, 0.225, 0.26)
  assembly(cover, ({ box, span }) => {
    for (const center of [0.52, 1.56, 2.6]) {
      box([0.82, 0, center], [1.64, 0.055, 1.025], 0x596262)
      for (const offset of [-0.46, 0.46]) {
        box([0.82, 0, center + offset], [1.64, 0.098, 0.068], steel)
        span([0, 0, center + offset - 0.055], [0, 0, center + offset + 0.055], dark, 0.068)
      }
      for (const side of [-1, 1]) {
        box([1.51, 0.085, center + side * 0.12], [0.032, 0.14, 0.033], iron)
        box([0.82 + side * 0.77, 0, center], [0.075, 0.09, 1.025], yellow)
      }
      box([1.51, 0.15, center], [0.032, 0.032, 0.27], iron)
    }
  })

  const worker = group(scene)
  const navy = 0x253444
  const vest = 0xee611d
  assembly(worker, ({ box, span, add }) => {
    for (const side of [-1, 1]) {
      const hip = side * 0.105
      const foot = side * 0.158
      box([foot, 0.087, 0.044], [0.166, 0.158, 0.31], dark)
      span([foot, 0.15, 0], [hip, 0.91, 0], navy, 0.104)
      span([foot, 0.25, 0], [foot, 0.312, 0], pale, 0.11)
      span([side * 0.21, 1.36, 0.02], [side * 0.3, 1.08, 0.11], navy, 0.094)
      span([side * 0.3, 1.08, 0.11], [side * 0.19, 1.02, 0.39], navy, 0.077)
      add(new T.DodecahedronGeometry(0.082), dark, [side * 0.19, 1.02, 0.415])
      box([side * 0.135, 1.31, 0], [0.058, 0.29, 0.311], pale)
    }
    box([0, 1.13, 0], [0.45, 0.62, 0.3], vest)
    for (const level of [0.94, 1.09]) box([0, level, 0], [0.46, 0.065, 0.312], pale)
    span([0, 1.41, 0.04], [0, 1.68, 0.04], 0xab7250, 0.117)
    span([0, 1.45, 0], [0, 1.6, 0], navy, 0.135)
    add(new T.SphereGeometry(0.161, 16, 8), yellow, [0, 1.65, 0.06])
    span([0, 1.63, 0.093], [0, 1.66, 0.093], light, 0.178)
    box([0, 1.794, 0.06], [0.052, 0.045, 0.19], light)
  })
  return (event: string) => {
    const closed = event === 'closed'
    cover.rotation.z = closed ? 0 : 1.8
    worker.visible = event !== 'empty'
    worker.position.set(3.94, 0.04, closed ? 2.26 : 1.78)
    worker.rotation.y = closed ? -2.1 : -1.42
    renderer.render(scene, camera)
  }
}

export function createPlant(canvas: HTMLCanvasElement, type: string) {
  const { scene, renderer, camera, rotor, rand } = createYard(canvas)
  const dump = type === 'truck'
  const rig = dump ? truck(scene, rand) : machine(scene, rand, type === 'excavator')
  const lip = new T.Vector3()
  const gravel = new T.InstancedMesh(
    new T.IcosahedronGeometry(1),
    new T.MeshStandardMaterial({ flatShading: true }),
    375,
  )
  gravel.castShadow = true
  const flow = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshStandardMaterial(), 100)
  const water = new T.Mesh(
    new T.BoxGeometry(1.54, 0.062, 4.52),
    new T.MeshStandardMaterial({ color: 0x6199a2 }),
  )
  water.position.set(2.6, 0.66, 1.16)
  water.rotation.x = 0.158
  scene.add(gravel, flow, water)
  const seeds = Array.from({ length: gravel.count }, (_, i) => {
    gravel.setColorAt(i, new T.Color([0x85694d, 0x6a5943, 0xae9670, 0xc0ad8e][i % 4]))
    if (i < flow.count) flow.setColorAt(i, new T.Color(i % 3 ? 0xb5e0dc : 0xf4ffff))
    return [rand(), rand(), rand()]
  })
  const matrix = new T.Matrix4()
  renderer.setSize(canvas.width, canvas.height, false)

  // Clip arriving vehicles at the edge of the yard.
  const clip = new T.Plane(new T.Vector3(1, 0, 0), 6.13)
  renderer.clippingPlanes = [clip]
  // Project the same machine into a site overview and two overlapping camera views.
  const shots = [
    { position: [9, 12.5, 19], center: [0, 0.64, 0], width: 16.2 },
    { position: [-13, 9, 13], center: [-2.7, 1.9, 1.93], width: 8.32 },
    { position: [8.2, 8, 15], center: [-2.7, 1.9, 1.93], width: 8.32 },
    { position: [1, 6, 16], center: [-2.85, 1.94, 1.9], width: 7.1 },
  ]
  function frame(t: number, view: number) {
    positionMachine(rig, type, t)
    rig.load.getWorldPosition(lip)
    rotor.rotation.x = t * 3
    const flight = dump ? 0.47 : 0.55
    const reach = dump ? 1.1 : type === 'loader' ? 0.52 : -0.2
    const width = dump ? 1.38 : type === 'loader' ? 1.22 : 0.83
    gravel.count = dump ? 375 : 270
    for (let i = 0; i < gravel.count; i++) {
      const [u, v, w] = seeds[i]
      const d = (u + t * 0.84) % 1
      const r = 0.04 + w * 0.065
      matrix.makeScale(r, r * 0.87, r)
      if (i < 123) matrix.setPosition(beltX + (v - 0.5) * 0.82, 0.72 + d * 3.22 + w * 0.09, 1.31 - d * 3.24)
      else if (i < 165) matrix.setPosition(beltX + d * 0.77, 3.8 - 1.43 * d * d, -1.89 + 0.65 * (v - 0.5))
      else {
        // Phase each stone by its release time, including the tail of the stream.
        const age = (u + t / flight) % 1
        const released = t - age * flight
        const amount = T.MathUtils.smoothstep(released, 3.27, 3.66) *
          (1 - T.MathUtils.smoothstep(released, 4.48, 4.97))
        if (w > amount) {
          gravel.setMatrixAt(i, matrix.makeScale(0, 0, 0))
          continue
        }
        const fall = lip.y - 0.71
        matrix.setPosition(
          lip.x + 0.09 + age * reach + (w - 0.5) * 0.28,
          lip.y + (dump ? 0.4 : 0.18) * w - fall * age * (0.25 + 0.75 * age),
          lip.z + width * (v - 0.5) * (1 - age * 0.4),
        )
      }
      gravel.setMatrixAt(i, matrix)
      if (i < flow.count) {
        const z = ((u + t * 1.22) % 1) * 4.4 - 1.02
        matrix.makeScale(w * 0.055 + 0.024, 0.027, 0.08 + 0.24 * w)
        matrix.setPosition(1.88 + 1.44 * v, 0.895 - 0.16 * z, z)
        flow.setMatrixAt(i, matrix)
      }
    }
    gravel.instanceMatrix.needsUpdate = flow.instanceMatrix.needsUpdate = true
    const shot = shots[view]
    camera.position.fromArray(shot.position)
    camera.lookAt(new T.Vector3().fromArray(shot.center))
    const half = shot.width / 2
    const height = half * (view === 0 ? 0.65 : 0.835)
    Object.assign(camera, { left: -half, right: half, top: height, bottom: -height })
    camera.updateProjectionMatrix()
    const hidden =
      view === 3
        ? scene.children.filter((obj) => obj !== rig.vehicle && !(obj instanceof T.Light))
        : []
    hidden.forEach((obj) => (obj.visible = false))
    renderer.render(scene, camera)
    hidden.forEach((obj) => (obj.visible = true))
  }
  return frame
}
