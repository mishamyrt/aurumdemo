import { createValleyGPU } from './valley-gpu'

const { sin, exp, abs, max, min } = Math
const peak = (v: number) => exp(-v * v)
const smooth = (t: number) => t * t * (3 - 2 * t)

function random(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}
const rand = random(177)
const table = Float32Array.from({ length: 65536 }, () => rand() - 0.5)
function noise(x: number, y: number) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = (i + j * 256) & 65535
  const u = smooth(x - i),
    v = smooth(y - j)
  return (
    (table[k] * (1 - u) + table[(k + 1) & 65535] * u) * (1 - v) +
    (table[(k + 256) & 65535] * (1 - u) + table[(k + 257) & 65535] * u) * v
  )
}

// Keep each ridge in its own depth plane so the closest slopes move past the distant peaks.
function profile(x: number, z: number, layer: number) {
  const v = x - 0.5
  const k = layer * 8
  const t = v + 0.04 * sin(z * 3 + k) + noise(x * 6, z + k) * 0.07
  const edge = abs(v) * 2
  const folds =
    noise(t * 9 + z * 0.8, z * 3 + k) * 0.14 +
    noise(t * 19, z * 4 + k) * 0.061 +
    noise(t * 44 + z, z * 10 + k) * 0.038 +
    noise(t * 83, z * 16 + k) * 0.018 +
    noise(t * 188, z * 24 + k) * 0.009
  switch (layer) {
    case 0:
      return 0.595 + 0.25 * z - 0.135 * edge - 0.055 * peak((v - 0.12) * 14) + folds * 0.68
    case 1:
      return (
        0.62 +
        0.24 * z -
        0.18 * edge -
        0.14 * peak((t + 0.31) * 9) -
        0.117 * peak((t - 0.36) * 10) +
        folds * 0.83
      )
    case 2:
      return (
        0.674 +
        0.33 * z -
        0.29 * edge ** 1.5 -
        0.183 * peak((t - 0.435) * 8) -
        0.058 * peak((t + 0.21) * 12) +
        folds
      )
    case 3:
      return (
        0.708 +
        0.42 * z -
        0.28 * edge ** 1.55 -
        0.182 * peak((t + 0.444) * 9) -
        0.078 * peak((t - 0.295) * 10) +
        folds * 1.04
      )
    default:
      return 0.81 + 0.43 * z - 0.245 * edge ** 1.8 - 0.085 * peak((t - 0.39) * 9) + folds
  }
}

function layerCanvas(w: number, h: number, scale: number) {
  const c = new OffscreenCanvas(w * scale, h * scale)
  const ctx = c.getContext('2d')!
  ctx.scale(scale, scale)
  return ctx
}

function drawRidge(width: number, height: number, scale: number, layer: number, phone: boolean) {
  const ctx = layerCanvas(width, height, scale)
  const rand = random(72 + layer * 7)
  const n = phone ? 300 : Math.min(880, Math.ceil(width * 0.64))
  const rows = phone ? 96 : 138
  const dx = width / n
  // Anchor the valley to the sun, but scale both axes from the same world width.
  const span = phone ? 0.8 : 1
  const horizon = height * (phone ? 0.526 : 0.57)
  const relief = width * span * 0.84
  const top = new Float32Array(n + 1).fill(height)
  const lines: Float32Array[] = []
  const tones = ['#573621', '#35261a', '#1a1713', '#111110', '#0b0c0b']
  const tint = ['#ffbe63', '#fcb75e', '#ffba58', '#ffc569', '#fbb659'][layer]
  const contrast = [0.36, 0.52, 0.79, 1, 0.62][layer]
  for (let row = 0; row < rows; row++) {
    const y = new Float32Array(n + 1)
    lines.push(y)
    const z = row / rows
    const path = new Path2D()
    for (let i = 0; i <= n; i++) {
      const u = i / n
      const x = (u - 0.5) * span + 0.5
      const terrain = profile(x, z, layer)
      const shoulder = phone ? 0 : 0.053 * peak((abs(u - 0.5) - 0.31) * 10)
      y[i] = horizon + (terrain - 0.57 + shoulder) * relief
      path.lineTo(i * dx, y[i])
    }
    const body = new Path2D(path)
    body.lineTo(width, height)
    body.lineTo(0, height)
    body.closePath()
    ctx.fillStyle = tones[layer]
    ctx.globalAlpha = row ? 0.22 : 1
    ctx.fill(body)
    ctx.globalCompositeOperation = 'lighter'
    ctx.lineWidth = 0.62
    ctx.strokeStyle = tint
    ctx.globalAlpha =
      contrast * (0.125 + 0.17 * peak(sin(z * 14 + layer) * 2) + 0.32 * peak(z * 18))
    ctx.stroke(path)
    const dim = new Path2D(),
      lit = new Path2D(),
      edge = new Path2D()
    for (let i = 0; i <= n; i++) {
      const v = i / n - 0.5
      const slope = ((y[min(n, i + 1)] - y[max(0, i - 1)]) * n) / relief
      const facing = min(1, max(0.02, -slope * v * 0.73 + 0.12))
      const first = top[i] - y[i]
      top[i] = min(top[i], y[i])
      const glitter = rand()
      const hot = first > -0.5 && rand() < 0.52
      const light =
        facing * (0.67 + 0.27 * sin(i * 0.36 + row * 0.16) + 0.2 * noise(i * 0.04, z * 5))
      const x = i * dx + dx * (rand() - 0.5)
      const py = y[i] + (rand() - 0.5) * (2 + rand() ** 8 * 26)
      const size = (0.45 + rand() ** 6 * 1.05) * (phone ? 0.81 : 1)
      if (hot) edge.rect(x, py, size * 1.24, size * 1.24)
      if (glitter < light * 0.43) lit.rect(x, py, size, size)
      else if (glitter < 0.57) dim.rect(x, py, size, size)
    }
    ctx.fillStyle = tint
    ctx.globalAlpha = 0.18 * contrast
    ctx.fill(dim)
    ctx.globalAlpha = 0.79 * contrast
    ctx.fill(lit)
    ctx.fillStyle = '#ffe2a0'
    ctx.globalAlpha = 0.84 * contrast
    ctx.fill(edge)
    ctx.globalCompositeOperation = 'source-over'
  }
  return { image: ctx.canvas, top, lines, dx }
}

function sky(w: number, h: number, scale: number, phone: boolean) {
  const ctx = layerCanvas(w, h, scale)
  const x = w / 2,
    y = h * (phone ? 0.525 : 0.57),
    radius = phone ? w * 0.85 : min(h * 0.42, w * 0.47) * 1.7
  const sun = ctx.createRadialGradient(x, y, 0, x, y, radius)
  sun.addColorStop(0, '#fff2bb')
  sun.addColorStop(0.045, '#ffb541')
  sun.addColorStop(0.135, '#b66321')
  sun.addColorStop(0.32, '#522c14')
  sun.addColorStop(0.68, '#1b140f')
  sun.addColorStop(1, '#0c0c0b')
  ctx.fillStyle = sun
  ctx.fillRect(0, 0, w, h)
  const rand = random(76)
  ctx.fillStyle = '#ffdc8c'
  for (let i = 0; i < w * h * 0.032; i++) {
    const size = 0.35 + rand() ** 14 * 1.32
    ctx.globalAlpha = 0.016 + rand() ** 10 * 0.22
    ctx.fillRect(rand() * w, rand() * h, size, size)
  }
  return ctx.canvas
}

// A travelling highlight follows the same contour samples as the pointer scan.
function lightContours(
  ctx: OffscreenCanvasRenderingContext2D,
  ridge: ReturnType<typeof drawRidge>,
  center: number,
  reach: number,
  depth: number,
  intensity: number,
) {
  const { lines, dx } = ridge
  const glow = ctx.createLinearGradient(center - reach, 0, center + reach, 0)
  glow.addColorStop(0, '#ff962400')
  glow.addColorStop(0.28, '#ffb44066')
  glow.addColorStop(0.5, '#ffdf91')
  glow.addColorStop(0.72, '#ffb44066')
  glow.addColorStop(1, '#ff962400')
  ctx.strokeStyle = glow
  const first = max(0, Math.floor((center - reach) / dx))
  const end = min(lines[0].length - 1, Math.ceil((center + reach) / dx))
  const band = depth * lines.length
  for (let l = max(0, Math.floor(band) - 13); l <= min(lines.length - 1, band + 13); l++) {
    const row = lines[l]
    const core = peak((l - band) / 1.7)
    ctx.globalAlpha = intensity * (0.32 * peak((l - band) / 7) + 0.68 * core)
    ctx.lineWidth = 0.8 + core * 0.8
    ctx.beginPath()
    for (let j = first; j <= end; j++) ctx.lineTo(j * dx, row[j])
    ctx.stroke()
  }
}

export type ValleyFrame = {
  w: number
  h: number
  scale: number
  phone: boolean
  scroll: number
  target: { x: number; y: number; active: boolean }
  pulse: boolean
}

export type Ridge = ReturnType<typeof drawRidge>

self.onmessage = ({ data }: MessageEvent<{ canvas: OffscreenCanvas; useGPU: boolean }>) => {
  const { canvas, useGPU } = data
  let gpu: Awaited<ReturnType<typeof createValleyGPU>>
  const layerCount = 5
  let width = 0, last = 0, t = 0
  let previous: ValleyFrame | undefined
  let ridges: Ridge[] = []
  let backdrop: OffscreenCanvas
  const pointer = { x: 0, y: 0, power: 0 }
  const waves: { x: number; y: number; at: number }[] = []

  self.onmessage = ({ data }: MessageEvent<ValleyFrame>) => {
    render(data).catch(error => {
      console.error(error)
      self.postMessage(useGPU ? 'fallback' : 'error')
    })
  }

  async function render(data: ValleyFrame) {
    if (!previous && useGPU) gpu = await createValleyGPU(canvas)
    const { w, h, scale, phone, scroll, target, pulse } = data
    if (previous?.w !== w || previous.h !== h || previous.scale !== scale || previous.phone !== phone) {
      previous = data
      waves.length = 0
      pointer.power = 0
      width = w * 1.08
      canvas.width = w * scale
      canvas.height = h * scale
      backdrop = sky(w, h, scale, phone)
      ridges = Array.from({ length: layerCount }, (_, i) => drawRidge(width, h, scale, i, phone))
      if (gpu) {
        gpu.resize(backdrop, ridges)
        ridges = []
      }
    }
    const now = performance.now()
    if (pulse) waves.push({ x: target.x, y: target.y, at: now })
    if (pointer.power < 0.01) {
      pointer.x = target.x
      pointer.y = target.y
    }
    const dt = min(0.08, (now - last) * 0.001)
    last = now
    t += dt
    const follow = 1 - exp(-dt * 9)
    pointer.x += (target.x - pointer.x) * follow
    pointer.y += (target.y - pointer.y) * follow
    pointer.power += (Number(target.active) - pointer.power) * follow
    const idle = 1 - pointer.power
    const mx = (pointer.x - w * 0.5) * pointer.power
    const my = (pointer.y - h * 0.5) * pointer.power
    while (waves.length && now - waves[0].at > 1600) waves.shift()
    const layers = Array.from({ length: layerCount }, (_, i) => {
      const drift = idle * i * 0.0045
      const x = (w - width) / 2 - mx * i * 0.012 + w * drift * sin(t * 0.72 - i * 0.24)
      const y =
        scroll * (4 - i) * 0.062 - my * i * 0.008 + h * drift * 0.6 * sin(t * 0.91 - i * 0.51)
      const phase = t * 0.92 - i * 0.88
      const sunX = width * (0.51 + 0.34 * sin(phase))
      const depth = 0.33 + 0.2 * sin(phase * 1.33) + 0.09 * sin(t * 1.84 + i)
      return { x, y, sunX, depth }
    })
    if (gpu) {
      await gpu.draw(data, width, layers, pointer, waves, now, t)
      self.postMessage('webgpu')
      return
    }

    const ctx = canvas.getContext('2d')!
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.drawImage(backdrop, 0, 0, w, h)
    for (const [i, ridge] of ridges.entries()) {
      const { x, y, sunX, depth } = layers[i]
      ctx.drawImage(ridge.image, x, y, width, h)
      if (scroll > h * 0.87) continue
      ctx.globalCompositeOperation = 'lighter'
      const { dx, lines, top } = ridge
      if (idle > 0.01) {
        ctx.save()
        ctx.translate(x, y)
        lightContours(ctx, ridge, sunX, width * 0.3, depth, idle * (i < 2 ? 0.44 : 0.83))
        ctx.restore()
      }
      const center = pointer.x - x
      const col = max(0, min(top.length - 2, Math.floor(center / dx)))
      const fraction = center / dx - col
      const reach = min(w * 0.24, 235)
      const focusY = max(top[col], pointer.y - y)
      if (pointer.power > 0.005) {
        const scan = ctx.createLinearGradient(center - reach, 0, center + reach, 0)
        scan.addColorStop(0, '#ffb03d00')
        scan.addColorStop(0.24, '#ffba3c66')
        scan.addColorStop(0.5, '#ffdf89')
        scan.addColorStop(0.76, '#ffba3c66')
        scan.addColorStop(1, '#ffb03d00')
        const distance = max(0, top[col] - pointer.y + y)
        const power = pointer.power * exp(-distance / (h * 0.13))
        ctx.save()
        ctx.translate(x, y)
        ctx.strokeStyle = scan
        const first = max(0, Math.floor((center - reach) / dx))
        const end = min(top.length - 1, Math.ceil((center + reach) / dx))
        const sweep = sin(t * 2.7) * 1.32
        for (let line = 0; line < lines.length; line += 2) {
          const row = lines[line]
          const localY = row[col] + fraction * (row[col + 1] - row[col])
          const offset = (localY - focusY) / (h * 0.089)
          const light = power * peak(offset)
          if (light < 0.012) continue
          const beam = peak((offset - sweep) * 7)
          ctx.lineWidth = 1.1 + 1.65 * beam
          ctx.globalAlpha = light * (0.59 + 0.41 * beam)
          ctx.beginPath()
          for (let j = first; j <= end; j += 2) ctx.lineTo(j * dx, row[j])
          ctx.stroke()
        }
        ctx.restore()
      }
      // Propagate each pulse across exposed contours, leaving the sky untouched.
      for (const wave of waves) {
        const age = max(0, (now - wave.at) / 1600)
        const radius = age * max(w, h) * 0.82
        if (age > 0.92) continue
        const originX = wave.x - x
        const originY = max(wave.y - y, top[max(0, min(top.length - 1, Math.round(originX / dx)))])
        const glow = ctx.createRadialGradient(
          originX,
          originY,
          max(0, radius - 62),
          originX,
          originY,
          radius + 24,
        )
        glow.addColorStop(0, '#ffbb4400')
        glow.addColorStop(0.59, '#ffbf4766')
        glow.addColorStop(0.74, '#fff6bb')
        glow.addColorStop(1, '#ffb84700')
        ctx.save()
        ctx.translate(x, y)
        ctx.globalAlpha = (1 - age) ** 2
        ctx.strokeStyle = glow
        ctx.lineWidth = 1.8
        const first = max(0, Math.floor((originX - radius - 30) / dx))
        const end = min(top.length - 1, Math.ceil((originX + radius + 30) / dx))
        const near = max(0, radius - 66) ** 2,
          far = (radius + 29) ** 2
        for (let l = 0; l < lines.length; l += 4) {
          const row = lines[l]
          let drawing = false
          ctx.beginPath()
          for (let j = first; j <= end; j += 4) {
            const d = (j * dx - originX) ** 2 + (row[j] - originY) ** 2
            if (d < near || d > far) {
              drawing = false
              continue
            }
            if (drawing) ctx.lineTo(j * dx, row[j])
            else ctx.moveTo(j * dx, row[j])
            drawing = true
          }
          ctx.stroke()
        }
        ctx.restore()
      }
      ctx.fillStyle = '#ffe59e'
      const n = ridge.top.length - 1
      for (let j = 0; j < n; j += 2) {
        const px = x + (j / n) * width
        const py = y + ridge.top[j]
        const glow = peak((px - pointer.x) / 125) * peak((py - pointer.y) / 140) * pointer.power
        const sparkle = idle * peak((px - x - sunX) / (width * 0.14))
        const flicker = sin(j * 38.42 + t * 2.15 + i) ** 16
        const size = 1.25 + 0.8 * sparkle
        ctx.globalAlpha = flicker * (0.35 + 0.55 * glow + 0.6 * sparkle)
        ctx.fillRect(px, py - 5 - (7 + 7 * sparkle) * sin(j * 77 + t * 0.8), size, size)
      }
      ctx.globalAlpha = 1
      ctx.globalCompositeOperation = 'source-over'
    }
    self.postMessage(null)
  }
}
