const { floor, ceil, sin, cos, exp, min, max } = Math
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (t: number) => t * t * (3 - 2 * t)
const bell = (t: number) => exp(-t * t)
export const ground = (u: number, v: number) => 252 + 108 * u - 149 * v

export function quarry() {
  let seed = 814
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const field = Float32Array.from({ length: 65536 }, () => rand() - 0.5)
  function noise(x: number, y: number) {
    const ix = floor(x),
      iy = floor(y),
      index = ix + iy * 256
    const u = smooth(x - ix),
      v = smooth(y - iy)
    const row = (k: number) => mix(field[k & 65535], field[(k + 1) & 65535], u)
    return mix(row(index), row(index + 256), v)
  }
  function channel(v: number) {
    return 0.46 + 0.093 * sin(v * 7 + 1.5) + 0.025 * sin(v * 18) + 0.008 * cos(v * 33)
  }
  // An irregular oval with five benches cut into the hillside above the river.
  function pit(u: number, v: number) {
    const x = (u - 0.727 + 0.035 * sin(11 * v)) / 0.208
    const z = (v - 0.66) / 0.284
    return Math.sqrt(x * x + z * z) + noise(u * 15, v * 12) * 0.087
  }
  function relief(u: number, v: number) {
    const x = u + 0.075 * noise(u * 6, v * 5)
    const distance = Math.abs(u - channel(v))
    const fold =
      noise(x * 5, v * 4) * 55 +
      noise(x * 11, v * 9) * 28 +
      noise(x * 23, v * 20) * 14 +
      noise(x * 49, v * 39) * 6 +
      noise(x * 96, v * 78) * 3
    const hills =
      48 * bell((x - 0.13) * 5) * (1 - 0.5 * v * v) + 45 * bell((x - 0.82) * 4) * bell((v - 0.73) * 2.5)
    const natural = 9 + 12 * v + (1 - bell(distance * 6)) * max(3, 20 + hills + fold)
    const r = pit(u, v)
    if (r > 1.34) return natural
    const bench = min(5, max(0, (r - 0.18) * 6.25))
    const level = floor(bench) + min(1, (bench % 1) * 3)
    const cut = 4 + level * 9 + 10 * (u - 0.72) + fold * 0.05
    return mix(cut, natural, smooth(max(0, (r - 1) / 0.34)))
  }

  return { relief, pit, channel, rand }
}

// The cover uses a pre-rendered surface. Keep the same generator as a fallback
// if the image cannot be loaded, and for rebuilding it with pnpm render:geo.
export async function rasterize(scale: number, { relief, pit, channel, rand }: ReturnType<typeof quarry>) {
  const width = 800 * scale, height = 556 * scale
  const data = new Uint8ClampedArray(width * height * 4)
  const steps = 260 * scale
  const prev = new Float32Array(width)
  const bottom = new Uint16Array(width)
  let startTime = performance.now()
  for (let j = steps; j >= 0; j--) {
    if (typeof requestAnimationFrame === 'function' && performance.now() - startTime > 6) {
      await new Promise(requestAnimationFrame)
      startTime = performance.now()
    }
    const v = j / steps
    const river = channel(v)
    const start = (48 + 200 * v) * scale
    let left = 0
    for (let i = ceil(start); i < start + 506 * scale; i++) {
      const u = (i - start) / (506 * scale)
      const h = relief(u, v)
      const y = floor((ground(u, v) - h) * scale)
      const slope = (h - left) * scale
      const rise = ((h - prev[i]) * scale) / 2
      const light = (slope * 0.77 + rise * 0.6 + 0.4) / Math.hypot(slope, rise, 0.8)
      const ink = h % 5 < 0.6 ? 36 : 0
      const grit = (rand() - 0.5) * 25
      const tone = 50 * light + h * 0.25 + grit - ink
      const water = Math.abs(u - river) < 0.008 + 0.003 * sin(39 * v)
      const bank = Math.abs(u - river) < 0.015
      const radius = pit(u, v)
      const stone = 138 + 56 * light + grit + radius * 14
      const rgb =
        radius < 0.18
          ? [75 + grit, 110 + grit, 107 + grit]
          : radius < 1.06
            ? [stone + 15, stone, stone - 23]
            : water
              ? [98 + grit, 147 + grit, 149 + grit]
              : bank
                ? [206 + grit, 193 + grit, 151 + grit]
                : [104 + tone, 112 + tone, 72 + tone * 0.87]
      const startY = bottom[i] ? min(bottom[i], y) : y
      for (let k = startY; k <= y; k++) {
        const offset = (k * width + i) * 4
        data[offset] = rgb[0]
        data[offset + 1] = rgb[1]
        data[offset + 2] = rgb[2]
        data[offset + 3] = 255
      }
      bottom[i] = y
      prev[i] = left = h
    }
  }
  return { width, height, data }
}
