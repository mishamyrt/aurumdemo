import { drawCore, makeStream, wave } from './agent-stream'

const { sin, cos, PI } = Math

export function mountChatStream(canvas: HTMLCanvasElement, card: HTMLElement) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const stream = makeStream()
  const samples = 108
  const positions = new Float32Array(samples + 1)
  const heights = new Float32Array(samples + 1)
  let width = 0, height = 0, marginX = 0, marginY = 0
  let visible = false
  let frame = 0, last = 0, time = 0, transition = 1

  function draw() {
    if (!ctx || !width || !height) return
    ctx.clearRect(0, 0, width, height)
    ctx.globalCompositeOperation = 'lighter'
    const scale = Math.max(0.65, Math.min(width, height) / 720)
    const originX = marginX * 0.57
    const originY = height * (0.5 + 0.02 * sin(time))
    const pulse = sin(PI * transition)
    const bend = height / (height + width * 2)

    for (const [index, strand] of stream.entries()) {
      const { group, offset } = strand
      const side = index % 2 ? 1 : -1
      const phase = 0.38 * sin(time * 0.74 + group) + offset * 1.65 + side * 0.55
      const glint = (0.5 + 0.5 * cos(index * 0.41 + time * 1.9)) ** 4
      const spread = marginX * 0.38 * sin(phase + group + time)
      ctx.beginPath()
      for (let step = 0; step <= samples; step++) {
        const progress = step / samples
        const angle = Math.min(1, progress / bend) * PI / 2
        const across = 1 - cos(progress * PI / 2)
        const curve = wave(group, progress, offset, phase, time)
        const rise = height / 2 - marginY * (0.64 - curve * 1.1)
        const horizontal =
          originX + across * (width + 8 - originX) + spread * sin(2 * PI * progress) * (1 - progress)
        const vertical = originY + (height / 2 - originY + side * rise) * sin(angle)
        positions[step] = horizontal
        heights[step] = vertical
        ctx.lineTo(horizontal, vertical)
      }
      ctx.lineWidth = scale * 0.85
      ctx.strokeStyle = '#ffae48'
      ctx.globalAlpha = 0.21 + glint * 0.32
      ctx.stroke()

      const sparks = new Path2D()
      const dust = new Path2D()
      for (const grain of strand.grains) {
        const position = grain.phase - time * strand.speed
        const sample = (position - Math.floor(position)) * samples
        const start = Math.floor(sample)
        const fraction = sample - start
        const scatter = Math.min(1, sample / samples * 5) * grain.dust
        const horizontal = positions[start] + (positions[start + 1] - positions[start]) * fraction
        const vertical = heights[start] + (heights[start + 1] - heights[start]) * fraction
        const size = grain.size * scale * (0.86 + pulse * 0.32 + 0.24 * cos(time * 3 + grain.phase * 63))
        const path = Math.abs(grain.dust) > 0.025 ? dust : sparks
        path.rect(horizontal + marginX * scatter * 0.65, vertical + marginY * scatter, size, size)
      }
      ctx.fillStyle = '#ffcf77'
      ctx.globalAlpha = 0.58 + glint * 0.32
      ctx.fill(sparks)
      ctx.globalAlpha *= 0.54
      ctx.fill(dust)
    }

    ctx.globalAlpha = 1
    drawCore(ctx, originX, originY, marginX * (0.44 + 0.04 * sin(time * 3) + pulse * 0.16))
  }

  function tick(now: number) {
    if (now - last >= 30) {
      const delta = Math.min(0.06, (now - last) / 1000)
      time += delta * (0.6 + 2 * sin(PI * transition))
      transition = Math.min(1, transition + delta / 1.1)
      last = now
      draw()
    }
    frame = requestAnimationFrame(tick)
  }

  function sync() {
    cancelAnimationFrame(frame)
    if (visible && !document.hidden && !motion.matches) frame = requestAnimationFrame(tick)
  }

  const resize = new ResizeObserver(() => {
    const dpr = Math.min(devicePixelRatio, 2)
    width = canvas.clientWidth
    height = canvas.clientHeight
    marginX = card.getBoundingClientRect().left - canvas.getBoundingClientRect().left
    marginY = (height - card.offsetHeight) / 2
    canvas.width = width * dpr
    canvas.height = height * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    draw()
  })
  resize.observe(canvas)
  resize.observe(card)
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting
    sync()
  }).observe(canvas)
  document.addEventListener('visibilitychange', sync)
  motion.addEventListener('change', sync)

  return () => {
    if (!motion.matches) transition = 0
  }
}
