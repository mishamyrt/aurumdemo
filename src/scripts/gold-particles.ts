const gold = ['#d58c32', '#ffc25a', '#ffdb87', '#fff1be']

export function mountGoldParticles(canvas: HTMLCanvasElement, card: HTMLElement) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  let visible = false
  let frame = 0
  let last = 0
  let time = 0

  function createField() {
    const w = canvas.clientWidth / 2
    const h = canvas.clientHeight / 2
    const x = card.offsetWidth / 2
    const y = card.offsetHeight / 2
    const scale = Math.max(0.85, Math.min(1.6, w / 370))
    const count = Math.round(Math.max(850, Math.min(4200, (w * h - x * y) / 30)))

    return Array.from({ length: count }, () => {
      const angle = Math.random() * Math.PI * 2
      const dx = Math.cos(angle)
      const dy = Math.sin(angle)
      // Only draw the visible part of each ray, from behind the card to the canvas edge.
      const start = Math.min(x / Math.abs(dx), y / Math.abs(dy)) - 10
      const end = Math.min(w / Math.abs(dx), h / Math.abs(dy))
      const distance = end - start
      const depth = Math.random() ** 3
      return {
        dx,
        dy,
        start,
        distance,
        phase: Math.random(),
        speed: (25 + 65 * depth + Math.random() * 28) * scale / Math.max(distance, 70),
        size: (0.85 + 1.55 * depth) * scale,
        trail: (0.5 + depth * Math.random() ** 4 * 13) * scale,
        color: gold[Math.floor(Math.random() * gold.length)],
      }
    })
  }
  let particles: ReturnType<typeof createField> = []

  function draw() {
    if (!ctx) return
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    ctx.clearRect(-w / 2, -h / 2, w, h)
    for (const p of particles) {
      const progress = (p.phase + time * p.speed) % 1
      const radius = p.start + progress * p.distance
      const x = radius * p.dx
      const y = radius * p.dy
      const glint = 0.72 + 0.28 * Math.sin(time * 3 + p.phase * 60)
      const opacity = (1 - progress) ** 2 * (1 + 2 * progress) * glint
      ctx.globalAlpha = opacity
      ctx.strokeStyle = p.color
      ctx.lineWidth = p.size
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x - p.dx * p.trail, y - p.dy * p.trail)
      ctx.stroke()
      if (p.size > 1.7) {
        ctx.globalAlpha = opacity * 0.1
        ctx.lineWidth = p.size * 3
        ctx.stroke()
      }
    }
  }

  function tick(now: number) {
    if (now - last >= 16) {
      time += Math.min(0.05, (now - last) / 1000)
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
    canvas.width = canvas.clientWidth * dpr
    canvas.height = canvas.clientHeight * dpr
    ctx.setTransform(dpr, 0, 0, dpr, canvas.width / 2, canvas.height / 2)
    ctx.lineCap = 'round'
    particles = createField()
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
}
