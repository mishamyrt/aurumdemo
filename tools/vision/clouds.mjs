// Bake the scanner illustrations from the same models as the product films.
// Run with node tools/vision/clouds.mjs (requires cwebp).
import * as T from 'three'
import { execFileSync } from 'node:child_process'
import { truck, machine } from './scene.ts'
import { equipment } from '../../src/data/shift.ts'

const width = 1500,
  height = 1100
for (const { id } of equipment) {
  let seed = 127
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const scene = new T.Scene()
  if (id === 'truck') {
    const { lift } = truck(scene, rand)
    lift(0, 0.21)
  } else machine(scene, rand, id === 'excavator').lift(0.8, 0.12)
  const camera = new T.PerspectiveCamera(26, width / height, 0.1, 80)
  const center = new T.Box3().setFromObject(scene).getCenter(new T.Vector3())
  camera.position.copy(center).add(new T.Vector3(id === 'truck' ? -7 : 6, 3.8, 11))
  camera.lookAt(center)
  camera.updateMatrixWorld()
  scene.updateMatrixWorld()
  const bounds = new T.Box2()
  const surfaces = []
  scene.traverse((obj) => {
    if (!obj.isMesh) return
    const { position, color } = obj.geometry.attributes
    for (let i = 0; i < position.count; i += 3) {
      const pts = [i, i + 1, i + 2].map((j) =>
        new T.Vector3().fromBufferAttribute(position, j).applyMatrix4(obj.matrixWorld),
      )
      const face = new T.Triangle(...pts)
      const normal = face.getNormal(new T.Vector3())
      if (normal.dot(camera.position.clone().sub(pts[0])) < 0) continue

      for (const pt of pts) {
        pt.project(camera)
        pt.x *= width
        pt.y *= -height
        bounds.expandByPoint(pt)
      }
      const light = 0.37 + Math.max(0, normal.dot(new T.Vector3(-0.25, 0.84, 0.48)))
      const tone = 0.11 + Math.sqrt(color.getX(i)) * 1.28
      surfaces.push({ pts, light: light * tone })
    }
  })
  const size = bounds.getSize(new T.Vector2()),
    mid = bounds.getCenter(new T.Vector2())
  const scale = Math.min((width * 0.91) / size.x, (height * 0.89) / size.y)
  const depth = new Float32Array(width * height).fill(Infinity)
  const value = new Float32Array(width * height)
  // Rasterize the visible surface before sampling. Edges get denser points.
  for (const { pts, light } of surfaces) {
    const [a, b, c] = pts.map(
      (v) => new T.Vector3((v.x - mid.x) * scale + width / 2, (v.y - mid.y) * scale + height / 2, v.z),
    )
    const dx = b.x - a.x,
      dy = b.y - a.y,
      ex = c.x - a.x,
      ey = c.y - a.y
    const det = dx * ey - dy * ex
    if (!det) continue
    for (let y = Math.ceil(Math.min(a.y, b.y, c.y)); y <= Math.max(a.y, b.y, c.y); y++) {
      for (let x = Math.ceil(Math.min(a.x, b.x, c.x)); x <= Math.max(a.x, b.x, c.x); x++) {
        const u = ((x - a.x) * ey - (y - a.y) * ex) / det
        const v = ((y - a.y) * dx - (x - a.x) * dy) / det
        if (u < 0 || v < 0 || u + v > 1) continue
        const pos = y * width + x,
          z = a.z + (b.z - a.z) * u + (c.z - a.z) * v
        if (z < depth[pos]) {
          depth[pos] = z
          value[pos] = light
        }
      }
    }
  }
  const pixels = Buffer.alloc(width * height * 3)
  function point(index, intensity) {
    const offset = index * 3
    for (let i = 0; i < 3; i++) {
      const gain = [1, 0.72, 0.39][i]
      const v = intensity * gain + Math.max(0, intensity - 240) * 0.4
      pixels[offset + i] = Math.min(255, pixels[offset + i] + v)
    }
  }
  for (let i = 0; i < depth.length; i++) {
    if (!value[i]) continue
    const edge = [-width * 4, width * 4, 4, -4].some(
      (d) => depth[i + d] > depth[i] + 0.000045 || value[i + d] - value[i] > 0.14,
    )
    const bright = value[i]
    if (rand() > (edge ? 0.24 : 0.08)) continue
    const noise = rand()
    const intensity = (edge ? 135 : 16) + bright * (65 + rand() * 195)
    const offset =
      noise < 0.075 ? Math.round((rand() - 0.5) * 95) * width + Math.round((rand() - 0.5) * 160) : 0
    const p = i + offset
    point(p, intensity)
    for (const delta of [1, -1, width, -width]) point(p + delta, intensity * 0.67)
    for (const delta of [width + 1, width - 1, 1 - width, -width - 1])
      point(p + delta, intensity * 0.34)
  }
  const ppm = Buffer.concat([Buffer.from(`P6\n${width} ${height}\n255\n`), pixels])
  execFileSync(
    'cwebp',
    ['-quiet', '-q', '82', '-o', 'public/images/aurumvision/' + id + '-cloud.webp', '--', '-'],
    { input: ppm },
  )
}
