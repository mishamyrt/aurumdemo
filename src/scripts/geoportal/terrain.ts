import { lines, wells, companies, deposits, initialStage, stages } from '../../data/geo'
import type { createTerrainGPU } from './terrain-gpu'

const { sin, cos, min, max, round, floor, abs, exp } = Math
export const width = 900,
  height = 680
const clamp = (n: number) => max(0, min(1, n))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const ease = (t: number) => t * t * (3 - 2 * t)
const river = (v: number) =>
  0.442 + 0.075 * sin(v * 7 + 0.35) + 0.023 * sin(v * 18) + 0.009 * cos(v * 42)
type Point = [number, number]
type Pick = { x: number; y: number; id: number; w: number; h: number }
export type Survey = ReturnType<typeof survey>
export function survey() {
  return {
    layer: 0,
    stage: initialStage,
    spacing: stages[initialStage].line,
    pitch: stages[initialStage].pitch,
    journal: 1,
    line: 1,
    well: 2,
    block: 1,
    metric: 1,
    company: -1,
  }
}
export function network(state: Survey) {
  // Show a wider stretch of the valley for prospecting and evaluation.
  const span = 400 * Math.sqrt(state.spacing / 100)
  const n = floor((0.38 * span) / state.spacing)
  return Array.from({ length: n ? 2 * n + 1 : 2 }, (_, i) => {
    const v = 0.5 + ((i - (n || 0.5)) * state.spacing) / span
    const points = []
    for (let d = -60; d <= 60; d += state.pitch) {
      const u = 0.5 + d * 0.006
      if (abs(u - river(v)) > 0.012) points.push(u)
    }
    return { v, points }
  })
}

// Generate the valley once. Both the contour drawing and the coloured map
// sample the same height field, including the exposed edge of each section.
function heights() {
  let seed = 676
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const grid = Float32Array.from({ length: 65536 }, () => rand() - 0.5)
  function noise(x: number, y: number) {
    const i = floor(x) + floor(y) * 256,
      a = ease(x - floor(x)),
      b = ease(y - floor(y))
    const row = (n: number) => mix(grid[n & 65535], grid[(n + 1) & 65535], a)
    return mix(row(i), row(i + 256), b)
  }
  // Sample the expensive noise on a coarse grid, then interpolate for the
  // full-resolution contours. The lighting still uses the fine grid.
  const w = 280, h = 200, stride = w + 1
  const values = new Float32Array(stride * (h + 1)),
    vegetation = new Float32Array(values.length)
  for (let y = 0; y <= h; y++) {
    const v = y / h
    for (let x = 0; x <= w; x++) {
      const u = x / w,
        i = y * stride + x
      const d = u - river(v)
      const a = u + noise(u * 6, v * 6) * 0.06,
        b = v + noise(v * 4, u * 4) * 0.07
      const ridge =
        54 * noise(a * 4, b * 5) +
        29 * noise(a * 9, b * 10) +
        13 * noise(a * 21, b * 23) +
        6 * noise(a * 42, b * 45) +
        3 * noise(a * 87, b * 90)
      const mountain = (p: number, q: number) => exp(-((a - p) ** 2 * 27 + (b - q) ** 2 * 19))
      const high =
        60 * mountain(0.14, 0.46) +
        83 * mountain(0.78, 0.74) +
        57 * mountain(0.89, 0.17) +
        37 * mountain(0.25, 0.98)
      values[i] = 9 + 12 * v + (1 - exp(-d * d * 31)) * max(9, 43 + high + ridge)
      vegetation[i] = clamp(
        0.7 -
          (values[i] - 84) / 85 +
          noise(a * 24, b * 16) * 0.9 +
          noise(a * 93, b * 69) * 0.65 +
          noise(u * 220, v * 145) * 0.62,
      )
    }
  }
  const cols = w * 3, rows = h * 3, pitch = cols + 1
  const elevation = new Float32Array(pitch * (rows + 1))
  const lighting = new Float32Array(elevation.length)
  const dark = new Uint8ClampedArray(elevation.length * 4)
  const relief = new Uint8ClampedArray(dark.length)
  const photo = new Uint8ClampedArray(dark.length)
  const geology = new Uint8ClampedArray(dark.length)
  function sample(data: Float32Array, i: number, x: number, y: number) {
    return mix(mix(data[i], data[i + 1], x), mix(data[i + stride], data[i + stride + 1], x), y)
  }
  // Shade once in map coordinates. Frames only project and blend these colours.
  function shadeRow(y: number) {
    const v = y / rows, r = river(v)
    const row = min(h - 1, floor(y / 3)), fy = y / 3 - row
    for (let x = 0; x <= cols; x++) {
      const col = min(w - 1, floor(x / 3)), fx = x / 3 - col
      const cell = row * stride + col
      const i = y * pitch + x, p = 4 * i
      const z = sample(values, cell, fx, fy)
      elevation[i] = z
      const dx = x ? (z - elevation[i - 1]) * 1.5 : 0
      const dy = y ? (z - elevation[i - pitch]) * 2 : 0
      const shade = (dx * 0.84 + dy * 0.43 + 0.53) / Math.sqrt(dx * dx + dy * dy + 1) + (rand() - 0.5) * 0.51
      lighting[i] = shade
      const d = abs(x / cols - r)
      const ink = clamp(1.42 - abs(z - floor(z / 3.5) * 3.5 - 0.95) * 1.44)
      const lum = (ink * 165 + 11) * (1 + shade * 0.62) + z * 0.26
      dark[p] = d < 0.008 ? 255 : lum * 1.12
      dark[p + 1] = d < 0.008 ? 210 : lum * 0.84
      dark[p + 2] = d < 0.008 ? 117 : lum * 0.44
      dark[p + 3] = 255
    }
  }
  for (let y = 0; y <= rows; y++) shadeRow(y)

  // The intro only needs the contour map. Prepare the other palettes in small
  // batches after first paint, or finish immediately on a deep link.
  function colorRow(y: number) {
    const v = y / rows, r = river(v)
    const row = min(h - 1, floor(y / 3)), fy = y / 3 - row
    for (let x = 0; x <= cols; x++) {
      const i = y * pitch + x, p = 4 * i
      const u = x / cols, d = abs(u - r)
      const z = elevation[i], shade = lighting[i]
      relief[p + 3] = geology[p + 3] = photo[p + 3] = 255
      if (d < 0.018) {
        const water = d < 0.011
        relief[p] = geology[p] = photo[p] = water ? 83 + shade * 17 : 206 + shade * 25
        relief[p + 1] = geology[p + 1] = photo[p + 1] = water ? 137 + shade * 17 : 193 + shade * 25
        relief[p + 2] = geology[p + 2] = photo[p + 2] = water ? 153 + shade * 17 : 150
        continue
      }
      const rock = clamp((z - 58) / 47)
      const pigment = shade * 55 + rock * 42 - (z - floor(z / 6) * 6 < 0.77 ? 32 : 0)
      relief[p] = 97 + pigment
      relief[p + 1] = 108 + pigment * 0.94
      relief[p + 2] = 71 + pigment * 0.86 + rock * 19
      const col = min(w - 1, floor(x / 3))
      const cover = sample(vegetation, row * stride + col, x / 3 - col, fy)
      const tone = shade * 51 + rock * 14
      photo[p] = 138 + tone - 83 * cover
      photo[p + 1] = 132 + tone - 54 * cover
      photo[p + 2] = 99 + tone - 61 * cover
      const unit = sin(u * 19 + v * 7 + z * 0.035) < 0
      geology[p] = mix(relief[p], unit ? 192 : 222, 0.76)
      geology[p + 1] = mix(relief[p + 1], unit ? 140 : 192, 0.76)
      geology[p + 2] = mix(relief[p + 2], unit ? 112 : 149, 0.76)
    }
  }
  let next = 0
  function prepare(deadline = Infinity) {
    while (next <= rows) {
      colorRow(next++)
      if (next % 12 === 0 && performance.now() >= deadline) return
    }
  }
  const ready = new Promise<void>(resolve => {
    function batch() {
      prepare(performance.now() + 4)
      if (next <= rows) requestAnimationFrame(batch)
      else resolve()
    }
    requestAnimationFrame(batch)
  })
  const at = (u: number, v: number) => elevation[round(clamp(v) * rows) * pitch + round(clamp(u) * cols)]
  return {
    at, prepare, ready, elevation, cols, rows, pitch,
    dark: new Uint32Array(dark.buffer),
    relief: new Uint32Array(relief.buffer),
    photo: new Uint32Array(photo.buffer),
    geology: new Uint32Array(geology.buffer),
  }
}
export type HeightField = ReturnType<typeof heights>
export type View = ReturnType<typeof view>
export function view(step: number, s: Survey) {
  const base = {
    angle: 0.84,
    rise: 0.89,
    cut: 0,
    depth: 62,
    offset: 0,
    photo: 0,
    geology: 0,
    placer: 0,
    grid: 0,
  }
  switch (step) {
    case 0:
      return { ...base, angle: 1.12, rise: 1.53, depth: 18 }
    case 1:
      if (s.layer === 0) return { ...base, angle: 0, rise: 0, depth: 0, offset: -20, photo: 1 }
      if (s.layer === 2) return { ...base, geology: 1, placer: 1 }
      return base
    case 2:
      return { ...base, geology: 0.25, placer: 1, grid: 1 }
    case 4:
      return { ...base, angle: 0.18, rise: 0.68, cut: 0.25 + s.line * 0.25, depth: 232, offset: -18 }
    case 5:
      return { ...base, angle: 0.96, rise: 0.44, depth: 145 }
    case 6:
      return { ...base, angle: 0.54, rise: 0.47 }
    default:
      return base
  }
}
export function interpolate(a: View, b: View, t: number) {
  const current = { ...a }
  for (const key of Object.keys(a) as (keyof View)[]) current[key] = mix(a[key], b[key], t)
  return current
}

export function createTerrain(onLoss: () => void) {
  const field = heights()
  let gpu: Awaited<ReturnType<typeof createTerrainGPU>>
  if (navigator.gpu) {
    field.ready.then(async () => {
      const { createTerrainGPU } = await import('./terrain-gpu')
      gpu = await createTerrainGPU(field, () => {
        gpu = undefined
        onLoss()
      })
    }).catch(error => console.warn('GeoPortal WebGPU:', error))
  }
  const font = getComputedStyle(document.body).fontFamily
  let ctx: CanvasRenderingContext2D
  const project = (u: number, v: number, h = field.at(u, v)): Point => [
    450 + (u - 0.5) * (762 - 162 * camera.angle) + (v - 0.5 - camera.cut * 0.5) * 232 * camera.angle,
    360 +
      camera.offset +
      (u - 0.5) * 154 * camera.angle -
      (v - 0.5 - camera.cut * 0.5) * (398 + camera.photo * 85 - camera.angle * 165) -
      h * camera.rise -
      camera.cut * 62,
  ]
  let camera = view(0, survey())
  const picks: Pick[] = []
  const path = (pts: Point[], fill: string, stroke = '', line = 1) => {
    ctx.beginPath()
    for (const [x, y] of pts) ctx.lineTo(x, y)
    if (fill) {
      ctx.closePath()
      ctx.fillStyle = fill
      ctx.fill()
    }
    if (stroke) {
      ctx.lineWidth = line
      ctx.strokeStyle = stroke
      ctx.stroke()
    }
  }
  const track = (n: number, point: (t: number) => Point) =>
    Array.from({ length: n + 1 }, (_, i) => point(i / n))
  const surface = (uv: Point[]) =>
    uv.flatMap(([u, v], i) => {
      const [x, y] = uv[(i + 1) % uv.length]
      return track(68, (t) => project(mix(u, x, t), mix(v, y, t)))
    })
  function dot([x, y]: Point, r: number, fill: string, edge: string) {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
    ctx.strokeStyle = edge
    ctx.lineWidth = 2
    ctx.stroke()
  }
  let labelScale = 1
  function tag(x: number, y: number, label: string, active = true, size = 19) {
    size *= labelScale
    ctx.font = '500 ' + size + 'px ' + font
    const w = ctx.measureText(label).width + 29,
      h = size + 20
    y = max(h / 2 + 6, min(height - h / 2 - 6, y))
    const left = max(6, min(width - w - 6, x - w / 2))
    ctx.fillStyle = active ? '#151610' : '#fcfbf3'
    ctx.beginPath()
    ctx.roundRect(left, y - h / 2, w, h, 10)
    ctx.fill()
    ctx.fillStyle = active ? '#ffda84' : '#22231b'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, left + w / 2, y + 1)
    return { x: left + w / 2, y, w, h }
  }
  const background = document.createElement('canvas')
  const raster = background.getContext('2d')!
  let pixels: ImageData
  let prev: Int32Array
  let colors: Uint32Array
  // Blend two pairs of bytes at a time, keeping the opaque alpha unchanged.
  function tint(a: number, b: number, t: number) {
    const mask = 0xff00ff, s = 256 - t
    const rb = (((a & mask) * s + (b & mask) * t) >>> 8) & mask
    const ga = (((a >>> 8) & mask) * s + ((b >>> 8) & mask) * t) & 0xff00ff00
    return rb | ga
  }
  function base(step: number, scale: number) {
    if (!pixels || background.width !== width * scale) {
      background.width = width * scale
      background.height = height * scale
      pixels = raster.createImageData(background.width, background.height)
      colors = new Uint32Array(pixels.data.buffer)
      prev = new Int32Array(background.width)
    } else {
      colors.fill(0)
      prev.fill(0)
    }
    const { angle, cut, rise, photo, geology } = camera
    const { cols, rows, pitch, elevation } = field
    if (step !== 0) field.prepare()
    const from = step === 0 ? field.dark : field.relief
    const photoMix = round(photo * 256)
    const geoMix = round(geology * 256)
    const stride = background.width
    const steps = round((415 + 85 * photo) * scale * (1 - cut))
    const [x0] = project(0, 0, 0)
    const length = (762 - 162 * angle) * scale
    const slope = 154 * angle * scale, vertical = rise * scale
    for (let j = steps; j >= 0; j--) {
      const v = mix(cut, 1, j / steps)
      const start = (x0 + v * angle * 232) * scale
      const y0 = project(0, v, 0)[1] * scale
      const row = round(v * rows) * pitch
      for (let x = Math.ceil(start); x <= start + length; x++) {
        const u = (x - start) / length
        const i = row + round(u * cols)
        const y = floor(y0 + u * slope - elevation[i] * vertical)
        let color = from[i]
        if (photoMix) color = tint(color, field.photo[i], photoMix)
        if (geoMix) color = tint(color, field.geology[i], geoMix)
        const bottom = prev[x] || y
        colors[y * stride + x] = color
        for (let k = bottom; k < y; k++) colors[k * stride + x] = color
        prev[x] = y
      }
    }
    raster.putImageData(pixels, 0, 0)
  }
  const interval = (u: number, line: number) => {
    const row = lines[line].sand,
      t = (u - 0.14) / 0.12,
      i = floor(t)
    return mix(row[i] ?? 0, row[i + 1] ?? 0, ease(t - i))
  }
  function faces(step: number, s: Survey) {
    if (camera.rise === 0) return
    const v = camera.cut
    for (const side of [true, false]) {
      const points = track(250, (t) => (side ? [1, mix(v, 1, t)] : [t, v]))
      function bed(u: number, z: number) {
        return camera.depth * (0.46 + 0.085 * sin(7 * u + z) + 0.043 * sin(15 * u + z * 2))
      }
      const bottom = points.map(([u, z]) => project(u, z, -camera.depth / camera.rise)).reverse()
      function fill(top: (u: number, z: number) => number, color: string) {
        path([...points.map(([u, z]) => project(u, z, -top(u, z) / camera.rise)), ...bottom], color)
      }
      if (step === 0) {
        fill((u, z) => -field.at(u, z) * camera.rise, '#201e15')
        ctx.lineWidth = 1
        for (let i = 0; i < points.length; i += 3) {
          const [u, z] = points[i]
          path([project(u, z), project(u, z, -camera.depth / camera.rise)], '', '#dab46b50')
        }
        path(bottom, '', '#caa057a0', 1.2)
        continue
      }
      fill((u, z) => -field.at(u, z) * camera.rise - 1, '#564e37')
      fill((u, z) => -field.at(u, z) * camera.rise + 6, '#988459')
      fill((u, z) => mix(-field.at(u, z) * camera.rise, bed(u, z), 0.4), '#bc9e6d')
      fill((u, z) => mix(-field.at(u, z) * camera.rise, bed(u, z), 0.74), '#867253')
      fill(bed, step === 4 && !side ? '#ffbd34' : '#635b4a')
      fill((u, z) => bed(u, z) + (step === 4 && !side ? interval(u, s.line) * 12 : 2), '#49463e')
      fill((u, z) => mix(bed(u, z), camera.depth, 0.63), '#363530')
      if (side) fill((u, z) => -field.at(u, z) * camera.rise, '#13120954')
      if (step === 4 && !side) {
        const row = wells.filter((w) => w.line === s.line)
        row.forEach(({ u, i, thickness }) => {
          const [x, y] = project(u, v)
          const b = project(u, v, 0)[1] + bed(u, v)
          const active = s.well === i
          path(
            [
              [x, y],
              [x, b + 12 * thickness + 12],
            ],
            '',
            active ? '#fff5b4' : '#fffdf4cd',
            active ? 4 : 2,
          )
          ctx.fillStyle = active ? '#ffcc42' : '#fff9e4'
          ctx.fillRect(x - 4, b, 8, 12 * thickness)
          dot([x, y], active ? 10 : 6, active ? '#ffc448' : '#fff9e4', '#313329')
          picks.push({ x, y: (y + b) / 2, w: 72, h: b - y + 124, id: i })
          picks.push({
            id: i,
            ...tag(x, project(u, v, 0)[1] + camera.depth - 29, '' + (i + 1), active, 21),
          })
        })
      }
    }
  }
  function boundary() {
    const outline = surface([
      [0.08, 0.07],
      [0.92, 0.07],
      [0.92, 0.88],
      [0.67, 0.96],
      [0.08, 0.92],
    ])
    ctx.setLineDash([10, 6])
    path(outline, '', '#322f227a', 4)
    path(outline, '', '#fff9de', 2.4)
    ctx.setLineDash([])
  }

  function road() {
    // The approach from the west joins the road along the left bank.
    const bank = (v: number) => river(v) - 0.075 - 0.012 * cos(17 * v)
    const route = track(200, (t) => project(bank(t), t))
    const branch = track(130, (t) =>
      project(t * bank(0.38), 0.38 + (1 - t) * (0.26 + 0.095 * sin(t * 9))),
    )
    for (const points of [route, branch]) {
      path(points, '', '#735438', 8)
      path(points, '', '#f6e2bb', 4.8)
    }
  }

  function banks(radius: number) {
    const point = (t: number, side: number) => {
      const v = mix(0.085, 0.91, t)
      const taper = Math.pow(max(0, sin(t * Math.PI)), 0.38)
      const bank = radius * taper * (1 + 0.21 * sin(v * 17 + side) + 0.1 * cos(v * 31))
      return project(river(v) + side * bank, v)
    }
    return [...track(220, (t) => point(t, -1)), ...track(220, (t) => point(1 - t, 1))]
  }

  function layers() {
    const { photo, placer, grid } = camera
    ctx.save()
    if (photo > 0) {
      ctx.globalAlpha = photo
      road()
    }
    const valley = (1 - photo) * (1 - placer)
    if (valley > 0) {
      ctx.globalAlpha = valley
      path(banks(0.102), '#85e8cd66', '#a0f4dc', 2.4)
    }
    if (placer > 0) {
      ctx.globalAlpha = placer
      const outline = banks(0.064)
      path(outline, '#ffb82f99', '#794501aa', 5)
      path(outline, '', '#ffdf77', 2.8)
    }
    ctx.restore()
    boundary()
    if (grid === 1) return
    const callout = (point: Point, label: string, alpha: number) => {
      if (alpha <= 0.5) return
      const [x, y] = point
      ctx.save()
      ctx.globalAlpha = (2 * alpha - 1) * (1 - grid)
      path(
        [
          [x, y],
          [x, y - 58],
        ],
        '',
        '#1e201a',
        1.8,
      )
      dot(point, 6, '#ffcb57', '#272720')
      tag(x, y - 66, label)
      ctx.restore()
    }
    callout(project(0.75, 0.934), 'Граница лицензии', photo)
    callout(project(river(0.65) - 0.055, 0.65), 'Долина реки', valley)
    callout(project(river(0.65) + 0.027, 0.65), 'Золотоносная россыпь', placer)
  }
  function drilling(step: number, s: Survey) {
    const journal = step === 3
    if (journal) boundary()
    const rows = journal ? [0.25, 0.5, 0.75].map((v) => ({ v, points: [] })) : network(s)
    for (const [i, { v, points }] of rows.entries()) {
      // Draw the lines in sequence, placing each well as the line reaches it.
      const progress = journal ? 1 : clamp((camera.grid - 0.12 - 0.24 * i) / 0.4)
      if (!progress) continue
      const line = track(125, (t) => project(0.1 + t * 0.8 * progress, v))
      path(line, '', '#24251d', 4)
      path(line, '', journal && v === 0.5 ? '#ffcd54' : '#f6edd1', 2)
      for (const u of points) {
        const size = clamp((0.1 + 0.8 * progress - u) * 25)
        if (size) dot(project(u, v), size * (s.pitch < 16 ? 5 : 7), '#ffcb57', '#29291f')
      }
    }
    if (!journal) return
    let selected: Point = [0, 0]
    for (const { u, v, i, line, projectOnly } of wells) {
      const fact = s.journal > 0 && !projectOnly
      const chosen = line === 1 && i === s.well
      const planned = project(u, v)
      const point = fact ? project(u + 0.012 * sin(6 * v + 2 * i), v + 0.036 * cos(i + v)) : planned
      if (fact) {
        path([planned, point], '', '#191913', 2)
        dot(planned, 4, '#ffda78', '#28281f')
      }
      if (chosen) selected = point
      const dim = s.journal === 2 && !projectOnly
      dot(point, chosen ? 11 : 7, dim ? '#ffffff66' : fact ? '#fffef7' : '#ffc645', '#29291f')
      if (line === 1 && s.journal !== 2) picks.push({ id: i, x: point[0], y: point[1], w: 54, h: 70 })
    }
    const [x, y] = selected
    dot(selected, 17, 'transparent', '#ffcf59')
    path(
      [
        [x, y - 18],
        [x, y - 60],
      ],
      '',
      '#ffce62',
      2,
    )
    tag(x, y - 74, 'БЛ-275  /  № ' + (s.well + 1))
  }

  // A schematic volume between adjacent sections, separated from the surface.
  function blocks(s: Survey, callouts: boolean) {
    const plane = (u: number, v: number): Point => [
      450 + (u - 0.5) * 625 + (v - 0.5) * 240,
      330 + (u - 0.5) * 114 - (v - 0.5) * 345,
    ]
    const seam = (u: number, v: number, base = false): Point => {
      const [x, y] = plane(u, v)
      return [
        x,
        y +
          17 * sin(u * 8 + v * 5) +
          9 * sin(u * 15 - v * 3) +
          (base ? 4 + 24 * sin(u * Math.PI) ** 2 : 0),
      ]
    }
    const slice = (v: number) => {
      const top = track(170, (t) => {
        const [x, y] = plane(t, v)
        return [x, y - field.at(t, v) * 0.62 - 50]
      })
      const [a, b] = plane(0, v),
        [x, y] = plane(1, v)
      path([...top, [x, y + 84], [a, b + 84]], '#7c776d21', '#716e6166', 1.4)
      for (const u of [0.14, 0.26, 0.38, 0.5, 0.62, 0.74, 0.86]) {
        path([top[round(u * 170)], seam(u, v, true)], '', '#655f518f', 1.5)
      }
    }
    const spacing = 0.29
    slice(0.065 + 3 * spacing)
    for (let i = 2; i >= 0; i--) {
      const v = 0.065 + i * spacing
      const chosen = i === s.block
      const edge = (t: number, d: number, base = false) => seam(0.12 + t * 0.76, v + d * spacing, base)
      for (let k = 60; k >= 0; k--) {
        const top = track(90, (t) => edge(t, k / 60))
        const under = track(90, (t) => edge(1 - t, k / 60, true))
        const color = chosen ? (k % 3 ? '#ffc341' : '#ffce60') : '#be976312'
        path([...top, ...under], k === 0 ? (chosen ? '#c88013' : '#9e7a4944') : color)
        if (k % 10 === 0) path(top, '', chosen ? '#fff1c1aa' : '#80642f66', 1.5)
      }
      slice(v)
      if (callouts) {
        const [x, y] = edge(0.85, 0.55)
        path(
          [
            [x, y],
            [x + 80, y],
          ],
          '',
          '#50462c',
          1.5,
        )
        dot([x, y], 5, '#ffcc55', '#534324')
        picks.push({ id: i, ...tag(x + 99, y, 'Блок ' + deposits[i].id, chosen, 23) })
      }
      for (const u of [0.18, 0.36, 0.54, 0.72]) {
        const [cx, cy] = edge(u, 0.5)
        picks.push({ id: i, x: cx, y: cy, w: 88, h: 70 })
      }
    }
  }

  // Project the licence boundaries onto the same surface as the map.
  function regions() {
    return companies.map((_, i) => {
      const v = 0.8 - i * 0.3,
        u = river(v)
      const outline = surface([
        [u - 0.18, v - 0.13],
        [u + 0.25, v - 0.1],
        [u + 0.19, v + 0.12],
        [u - 0.12, v + 0.13],
      ])
      const [x, y] = project(u, v)
      return { x, y, points: outline.map(([a, b]) => Math.round(a) + ',' + Math.round(b)).join(' ') }
    })
  }
  // Keep the shaded raster between pointer events. Only the overlays change.
  let previous = ''
  return function render(
    { canvas: target, relief }: { canvas: HTMLCanvasElement; relief: HTMLCanvasElement },
    step: number,
    s: Survey,
    position: View,
    { fast = false, callouts = true } = {},
  ) {
    camera = position
    labelScale = target.clientWidth < 500 ? 1.26 : 1
    const density = target.clientWidth * devicePixelRatio / width
    const scale = fast && !gpu ? 1 : min(2, max(1, Math.ceil(density * 2) / 2))
    if (target.width !== width * scale || target.height !== height * scale) {
      target.width = width * scale
      target.height = height * scale
    }
    ctx = target.getContext('2d')!
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.clearRect(0, 0, width, height)
    let projected = false
    if (gpu && step !== 5) {
      if (relief.width !== target.width || relief.height !== target.height) {
        relief.width = target.width
        relief.height = target.height
      }
      projected = gpu(relief, step, camera, JSON.stringify([step, scale, camera]), project)
    }
    relief.hidden = !projected
    if (step !== 5 && !projected) {
      const resolution = fast ? 0.75 : scale
      const key = JSON.stringify([step, resolution, camera])
      if (previous !== key) {
        base(step, resolution)
        previous = key
      }
      ctx.drawImage(background, 0, 0, width, height)
    }
    picks.length = 0
    if (step !== 5) faces(step, s)
    if (step === 1 || step === 2) layers()
    if (((step === 1 || step === 2) && camera.grid > 0) || step === 3) drilling(step, s)
    if (step === 5) blocks(s, callouts)
    return { hits: [...picks], regions: step === 6 ? regions() : [] }
  }
}
