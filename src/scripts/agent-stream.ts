const { sin, cos } = Math

export function wave(group: number, u: number, v: number, phase: number, time: number) {
  if (group === 0) return 0.245 * sin(7.5 * u - 0.1 + phase) + v * 0.23 * cos(5 * u + time)
  if (group === 1) return 0.21 * sin(6.3 * u + 2.45 + phase) - v * 0.24 * sin(6 * u - time)
  return 0.32 * sin(5.5 * u + 3.75 + phase) + v * 0.15
}

// Each strand carries a mix of bright moving grains and more diffuse dust.
export function makeStream() {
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

export function drawCore(
  ctx: CanvasRenderingContext2D,
  originX: number,
  originY: number,
  radius: number,
) {
  const glow = ctx.createRadialGradient(originX, originY, 0, originX, originY, radius)
  glow.addColorStop(0, '#fff5c7')
  glow.addColorStop(0.055, '#ffd875a8')
  glow.addColorStop(0.22, '#f69a3340')
  glow.addColorStop(1, '#ed872000')
  ctx.fillStyle = glow
  ctx.fillRect(originX - radius, originY - radius, radius * 2, radius * 2)
}
