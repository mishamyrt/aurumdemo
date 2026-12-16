import { mountSources } from './agent-sources'

const { sin, cos, PI } = Math

function wave(group: number, u: number, v: number, phase: number, time: number) {
  if (group === 0) return 0.245 * sin(7.5 * u - 0.1 + phase) + v * 0.23 * cos(5 * u + time)
  if (group === 1) return 0.21 * sin(6.3 * u + 2.45 + phase) - v * 0.24 * sin(6 * u - time)
  return 0.32 * sin(5.5 * u + 3.75 + phase) + v * 0.15
}

// Each strand carries a mix of bright moving grains and more diffuse dust.
function makeStream() {
  const count = 108
  return Array.from({ length: count }, (_, i) => {
    const group = i < 56 ? 0 : i < 88 ? 1 : 2
    const v = group === 0 ? i / 55 : group === 1 ? (i - 56) / 31 : (i - 88) / 19
    return {
      group,
      offset: v - 0.5,
      speed: 0.085 + Math.random() * 0.125,
      grains: Array.from({ length: 56 }, () => ({
        phase: Math.random(),
        dust: (Math.random() - 0.5) * Math.random() ** 3,
        size: 0.65 + 1.65 * Math.random() ** 3,
        x: Math.random() - 0.5,
        y: Math.random() - 0.5,
      })),
    }
  })
}

export function mountStory(story: HTMLElement) {
  const canvas = story.querySelector('canvas')!
  const flow = story.querySelector<HTMLElement>('.flow')!
  const setView = mountSources(flow)
  const request = flow.querySelector<HTMLElement>('.request')!
  const ctx = canvas.getContext('2d')
  const scenes = [...story.querySelectorAll<HTMLElement>('[data-scene]')]
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const compact = matchMedia('(max-width: 800px)')
  const stream = makeStream()
  const samples = 108
  const heights = new Float32Array(samples + 1)
  let active = -1
  let width = 0, height = 0
  let inputWidth = 0, inputHeight = 0, panelHeight = 0
  let pointerX = 0.5, pointerY = 0, targetX = 0.5, targetY = 0
  let elapsed = 0, last = 0, raf = 0
  let visible = false
  let reveal = 0
  let transfer = 1
  let previous = 0

  function measure() {
    const focusY = compact.matches
      ? (canvas.getBoundingClientRect().bottom + innerHeight) / 2
      : innerHeight / 2
    let index = 0
    scenes.forEach((s, i) => {
      if (s.getBoundingClientRect().top <= focusY) index = i
    })
    if (index === active) return
    const initial = active === -1
    previous = active
    active = index
    const view = scenes[index].dataset.scene!
    story.dataset.phase = view
    setView(view)
    transfer = previous > 0 && active > 0 && !motion.matches ? 0 : 1
    if (initial || index > 1) {
      reveal = index === 0 ? 0 : 1
      draw(0)
    }
    sync()
  }

  // Carry a short pulse from the previous group of documents to the next.
  function drawTransfer(ctx: CanvasRenderingContext2D) {
    const levels = [[0], [0], [-0.26, 0, 0.26], [-0.12, -0.02, 0.22], [-0.33, -0.14, 0.28]]
    const start = levels[previous]
    const end = levels[active]
    for (const [i, strand] of stream.entries()) {
      const { group, offset } = strand
      const y1 = start[group % start.length]
      const y2 = end[group % end.length]
      const arc = (0.25 + 0.95 * offset) * (i % 2 ? 1 : -1)
      const path = new Path2D()
      for (const grain of strand.grains) {
        const t = transfer * 1.6 - grain.phase * 0.6
        if (t <= 0 || t >= 1) continue
        const bend = sin(t * PI)
        const x = width * (0.5 + arc * bend + grain.x * 0.14)
        const y = height / 2 + panelHeight * (y1 + (y2 - y1) * t + grain.y * 0.18 + bend * offset * 0.6)
        const r = grain.size * bend
        path.rect(x, y, r, r)
      }
      ctx.globalAlpha = 0.42 * sin(transfer * PI)
      ctx.fillStyle = '#ffcb69'
      ctx.fill(path)
    }
  }

  function draw(dt: number) {
    if (!ctx || !width || !height) return
    const ease = 1 - Math.exp(-dt * 6)
    elapsed += dt
    pointerX += (targetX - pointerX) * ease
    pointerY += (targetY - pointerY) * ease
    ctx.clearRect(0, 0, width, height)
    reveal = Math.min(1, Math.max(0, reveal + (active > 0 ? 1 : -1) * dt / 0.75))
    if (reveal === 1) {
      transfer = Math.min(1, transfer + dt / 0.88)
      if (transfer < 1) drawTransfer(ctx)
      return
    }
    const gather = reveal ** 2 * (3 - 2 * reveal)
    const size = Math.min(width, height)
    const scale = Math.max(0.65, size / 720)
    const burst = sin(PI * reveal) * size * 0.34
    const time = elapsed * 0.6
    const originX = width * (compact.matches ? 0.1 : 0.145)
    const originY = height * (0.51 + 0.024 * sin(time) + pointerY * 0.05)
    const length = width - originX + 8
    const amplitude = Math.min(height, width * 1.04)
    const fade = 1 - gather
    ctx.globalCompositeOperation = 'lighter'

    for (const [i, strand] of stream.entries()) {
      const { group, offset: v } = strand
      const phase = 0.32 * sin(time * 0.74 + group) + v * 1.42
      const depth = 0.5 + 0.5 * cos(v * 7 - time + group)
      const glint = (0.5 + 0.5 * sin(i * 0.41 + time * 1.9)) ** 4
      const luminosity = (0.55 + depth * 0.45) * (group === 0 ? 1 : 0.8)
      ctx.beginPath()
      for (let j = 0; j <= samples; j++) {
        const u = j / samples
        const flare = 1 - (1 - u) ** 3
        const x = originX + length * u
        const curve = wave(group, u, v, phase, time)
        const ripple = 0.045 * sin(u * 11 + time + 3 * v + group)
        const bend = pointerY * Math.exp(-16 * (x / width - pointerX) ** 2)
        const y = originY + amplitude * flare * (curve + ripple + bend * (0.16 + 0.12 * depth))
        heights[j] = y
        ctx.lineTo(x, y)
      }
      ctx.strokeStyle = '#ffae48'
      ctx.globalAlpha = (0.16 + glint * 0.35) * luminosity * Math.max(0, 1 - reveal * 3)
      ctx.lineWidth = Math.max(0.52, scale * 0.78)
      ctx.stroke()

      const sparks = new Path2D()
      const dust = new Path2D()
      for (const part of strand.grains) {
        const u = part.phase - elapsed * strand.speed
        const t = u - Math.floor(u)
        const sample = t * samples
        const j = Math.floor(sample)
        const y = heights[j] + (heights[j + 1] - heights[j]) * (sample - j)
        const spread = part.dust * amplitude * 0.28 * Math.sqrt(t)
        const x = originX + length * t
        const px = x * fade + (width * 0.5 + inputWidth * part.x) * gather + part.y * burst
        const py = (y + spread) * fade + (height * 0.5 + inputHeight * (part.y + 0.2)) * gather + part.x * burst
        const pulse = (0.5 + 0.5 * cos(t * 9 + elapsed * 1.7 + group + v)) ** 6
        const r = part.size * scale * (0.8 + pulse * 0.52 + 0.24 * cos(elapsed * 2 + part.phase * 63))
        const path = Math.abs(part.dust) > 0.025 ? dust : sparks
        path.rect(px, py, r, r)
      }
      ctx.fillStyle = '#ffcf77'
      ctx.globalAlpha = (0.68 + glint * 0.32) * luminosity * fade
      ctx.fill(sparks)
      ctx.globalAlpha *= 0.56
      ctx.fill(dust)
    }

    const radius = size * (0.09 + 0.01 * sin(time * 3))
    const glow = ctx.createRadialGradient(originX, originY, 0, originX, originY, radius)
    glow.addColorStop(0, '#fff5c7')
    glow.addColorStop(0.055, '#ffd875a8')
    glow.addColorStop(0.22, '#f69a3340')
    glow.addColorStop(1, '#ed872000')
    ctx.globalAlpha = fade
    ctx.fillStyle = glow
    ctx.fillRect(originX - radius, originY - radius, radius * 2, radius * 2)
  }

  function tick(now: number) {
    if (now - last >= 16) {
      draw(Math.min(0.06, (now - last) / 1000))
      last = now
    }
    if (active === 0 || reveal < 1 || transfer < 1) raf = requestAnimationFrame(tick)
  }
  function sync() {
    cancelAnimationFrame(raf)
    if (motion.matches) {
      transfer = 1
      reveal = active > 0 ? 1 : 0
      pointerY = elapsed = 0
      draw(0)
    } else if (visible && !document.hidden && (active === 0 || reveal < 1 || transfer < 1)) {
      raf = requestAnimationFrame(tick)
    }
  }
  new ResizeObserver(() => {
    measure()
    if (!ctx) return
    inputWidth = request.offsetWidth
    inputHeight = request.offsetHeight
    panelHeight = flow.offsetHeight
    const dpr = Math.min(devicePixelRatio, 2)
    width = canvas.clientWidth
    height = canvas.clientHeight
    canvas.width = width * dpr
    canvas.height = height * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    draw(0)
  }).observe(canvas)
  story.addEventListener('pointermove', (event) => {
    if (active !== 0 || event.pointerType === 'touch') return
    const box = canvas.getBoundingClientRect()
    targetX = (event.clientX - box.left) / box.width
    targetY = targetX > 0 ? (event.clientY - box.top) / box.height - 0.5 : 0
  })
  story.addEventListener('pointerleave', () => {
    targetY = 0
  })
  window.addEventListener('scroll', measure, { passive: true })
  document.addEventListener('visibilitychange', sync)
  motion.addEventListener('change', sync)
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    sync()
  }).observe(canvas)
}
