import { ground, quarry, rasterize } from './geoportal/quarry'
import { depth, lines, num } from '../data/geo'
export { lines }

export const views = [
  { name: 'Карта скважин', next: 'Показать разрез' },
  { name: 'Разрез', next: 'Показать план и факт' },
  { name: 'План и факт', next: 'Вернуться к карте' },
]

const { floor, sin, cos, min, max } = Math
const width = 800,
  height = 556
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (t: number) => t * t * (3 - 2 * t)
const trace = (index: number) => 0.06 + index * 0.16
const bore = (i: number) => 0.11 + 0.13 * i

const projectX = (u: number, v: number) => 48 + 506 * u + 200 * v
const pixelsPerMetre = 8
// The example wells extend 1.25 m below the sand.
const sandTop = (line: number, i: number) => depth(line, i) - lines[line].sand[i] - 1.25

async function terrain(scale: number) {
  const model = quarry()
  const image = new Image()
  image.src = `${import.meta.env.BASE_URL}/images/geoportal/quarry.webp`
  try {
    await image.decode()
    return { surface: image, relief: model.relief }
  } catch {
    const pixels = await rasterize(scale, model)
    const surface = document.createElement('canvas')
    surface.width = pixels.width
    surface.height = pixels.height
    surface.getContext('2d')!.putImageData(new ImageData(pixels.data, pixels.width), 0, 0)
    return { surface, relief: model.relief }
  }
}

function drawBlock(canvas: HTMLCanvasElement, model: Awaited<ReturnType<typeof terrain>>, scale: number) {
  const ctx = canvas.getContext('2d')!
  const { surface, relief } = model
  const grain = document.createElement('canvas')
  grain.width = grain.height = 160
  const g = grain.getContext('2d')!
  const noise = g.createImageData(160, 160)
  for (let i = 0; i < noise.data.length; i += 4) {
    const value = Math.random() * 255
    noise.data[i] = noise.data[i + 1] = noise.data[i + 2] = value
    noise.data[i + 3] = 38 * Math.random()
  }
  g.putImageData(noise, 0, 0)
  const texture = ctx.createPattern(grain, 'repeat')!
  // Only the footprint changes. Blur a small mask instead of the Retina canvas.
  const shadow = document.createElement('canvas')
  shadow.width = width / 4
  shadow.height = height / 4
  const shade = shadow.getContext('2d')!
  shade.scale(0.25, 0.25)
  shade.shadowColor = '#35260d47'
  shade.shadowBlur = 8
  shade.shadowOffsetY = 3.5
  shade.fillStyle = '#423d2d'
  return (line: number, selected: number, revealed: number, hovered: number) => {
    // Use CSS-pixel resolution for motion, then restore Retina detail at rest.
    const moving = revealed > 0 && revealed < 1
    const ratio = moving ? 1 : scale
    if (canvas.width !== width * ratio || canvas.height !== height * ratio) {
      canvas.width = width * ratio
      canvas.height = height * ratio
      ctx.scale(ratio, ratio)
    }
    const { sand } = lines[line]
    const lineZ = trace(line)
    const beds = sand.map((_, i) => {
      const u = bore(i)
      return ground(u, lineZ) - relief(u, lineZ) + sandTop(line, i) * pixelsPerMetre
    })
    const v = lineZ * revealed
    const dx = -94 * v,
      dy = 66 * v
    ctx.clearRect(0, 0, width, height)
    ctx.save()
    ctx.translate(dx, dy)
    const samples = moving ? 120 : 240
    const profile = (side: boolean) => {
      return Array.from({ length: samples + 1 }, (_, i) => {
        const t = i / samples
        const u = side ? 1 : t,
          z = side ? mix(v, 1, t) : v
        const y = ground(u, z)
        const top = y - relief(u, z)
        const n = (u - bore(0)) / 0.13
        const a = floor(n)
        const blend = smooth(n - a)
        const baseLayer = y + 44 + 17 * sin(6 * u + 4 * z - 1) + 6 * cos(15 * u - 7 * z)
        const layer = mix(baseLayer, mix(beds[a] ?? baseLayer, beds[a + 1] ?? baseLayer, blend), revealed)
        const thickness = mix(sand[a] ?? 0, sand[a + 1] ?? 0, blend) * pixelsPerMetre * revealed
        return { x: projectX(u, z), top, layer, thickness, base: y + 135 }
      })
    }
    const front = profile(false), side = profile(true)
    function face(points: typeof front, shaded: boolean) {
      type Point = (typeof points)[number]
      function fill(path: (p: Point) => number, color: string | CanvasPattern) {
        ctx.beginPath()
        for (const p of points) ctx.lineTo(p.x, path(p))
        ctx.lineTo(points[samples].x, points[samples].base)
        ctx.lineTo(points[0].x, points[0].base)
        ctx.closePath()
        ctx.fillStyle = color
        ctx.fill()
      }
      fill((p) => p.top - 0.6, '#514433')
      fill((p) => p.top + 6, '#76634a')
      fill((p) => mix(p.top, p.layer, 0.32), '#937b59')
      fill((p) => mix(p.top, p.layer, 0.56), '#b4996d')
      fill((p) => mix(p.top, p.layer, 0.75), '#78644b')
      fill((p) => p.layer, '#ffbe39')
      fill((p) => p.layer + p.thickness, '#48423b')
      fill((p) => mix(p.layer + p.thickness, p.base, 0.5), '#35332f')
      fill((p) => p.top, texture)
      if (shaded) fill((p) => p.top, '#15161066')
    }
    const edge = (u: number, z: number) => shade.lineTo(projectX(u, z), ground(u, z) + 135)
    shade.clearRect(0, 0, width, height)
    shade.beginPath()
    edge(0, v)
    edge(1, v)
    edge(1, 1)
    edge(0, 1)
    shade.closePath()
    shade.fill()
    ctx.drawImage(shadow, 0, 0, width, height)
    ctx.save()
    ctx.beginPath()
    ctx.moveTo(projectX(0, v), 0)
    ctx.lineTo(projectX(1, 1), 0)
    for (const edge of [side, front]) {
      for (let j = samples; j >= 0; j--) ctx.lineTo(edge[j].x, edge[j].top + 1)
    }
    ctx.clip()
    ctx.drawImage(surface, 0, 0, width, height)
    ctx.restore()
    face(side, true)
    face(front, false)
    // Before the cut, all three surveyed lines are visible on the same terrain.
    if (revealed < 1) {
      ctx.save()
      ctx.globalAlpha = 1 - revealed
      for (let j = lines.length - 1; j >= 0; j--) {
        const z = trace(j)
        const active = line === j
        if (z < v) continue
        ctx.beginPath()
        for (let k = 0; k <= 120; k++) {
          const u = 0.06 + (k / 120) * 0.88
          ctx.lineTo(projectX(u, z), ground(u, z) - relief(u, z))
        }
        ctx.lineWidth = active ? 7 : 4
        ctx.strokeStyle = '#211e175c'
        ctx.stroke()
        ctx.strokeStyle = active ? '#ffca44' : j === hovered ? '#fff' : '#fffce1b0'
        ctx.lineWidth = active || j === hovered ? 4 : 2
        if (!active && j !== hovered) ctx.setLineDash([6, 5])
        ctx.stroke()
        ctx.setLineDash([])
        if (active) continue
        for (let k = 0; k < sand.length; k++) {
          const u = bore(k)
          ctx.beginPath()
          ctx.arc(projectX(u, z), ground(u, z) - relief(u, z), 3.5, 0, Math.PI * 2)
          ctx.fillStyle = '#fffce1'
          ctx.fill()
        }
      }
      ctx.restore()
    }
    const wells = sand.map((thickness, i) => {
      const u = bore(i),
        x = projectX(u, lineZ)
      const top = ground(u, lineZ) - relief(u, lineZ)
      const end = top + depth(line, i) * pixelsPerMetre
      const active = i === selected && revealed > 0
      ctx.save()
      ctx.globalAlpha = revealed
      ctx.beginPath()
      ctx.moveTo(x, top)
      ctx.lineTo(x, mix(top, end, revealed))
      ctx.strokeStyle = active ? '#fff1be' : '#ffffffcb'
      ctx.lineWidth = active ? 3 : 1.6
      ctx.stroke()
      ctx.restore()
      ctx.beginPath()
      ctx.arc(x, top, active ? 8 : 6, 0, Math.PI * 2)
      ctx.fillStyle = active || revealed === 0 ? '#ffc03b' : '#fffdf5'
      ctx.fill()
      ctx.strokeStyle = '#302e20'
      ctx.lineWidth = 2
      ctx.stroke()
      if (active && revealed === 1) {
        ctx.fillStyle = '#ffdb71'
        ctx.fillRect(x - 4, beds[i], 8, thickness * pixelsPerMetre)
      }
      return {
        x: x + dx,
        top: top + dy,
        end: end + dy,
        depth: sandTop(line, i),
      }
    })
    ctx.restore()
    return wells
  }
}

export function mountSection(figure: HTMLElement) {
  const canvas = figure.querySelector('canvas')!
  const stages = [...figure.querySelectorAll<HTMLButtonElement>('.stages button')]
  const next = figure.querySelector<HTMLButtonElement>('.next')!
  const group = figure.querySelector<HTMLElement>('.wells')!
  const wells = [...group.querySelectorAll('button')]
  const label = figure.querySelector('output')!
  const report = figure.querySelector<HTMLElement>('.report')!
  const bars = report.querySelectorAll<HTMLElement>('.track div')
  const metrics = report.querySelectorAll('.metric span')
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  figure.hidden = false
  let hovered = -1,
    stage = 0,
    line = 0,
    revealed = 0,
    selected = 0,
    animation = 0
  let draw: ReturnType<typeof drawBlock>
  const metres = (m: number) => num(m, 2) + ' м'

  function showReport() {
    const { plan, budget, spent, sand } = lines[line]
    const drilled = sand.reduce((sum, _, i) => sum + depth(line, i), 0)
    const remaining = plan - drilled
    report.querySelector('strong')!.textContent =
      remaining > 0 ? `Осталось пробурить ${num(remaining, 1)} м` : 'План бурения выполнен'
    metrics[0].textContent = `${num(drilled, 1)} из ${plan} м`
    metrics[1].textContent = `${spent} из ${budget} тыс. ₽`
    bars[0].style.transform = `scaleX(${min(1, drilled / plan)})`
    bars[1].style.transform = `scaleX(${min(1, spent / budget)})`
    report.hidden = false
  }

  function paint() {
    const points = draw(line, stage === 1 ? selected : -1, revealed, hovered)
    if (animation) return
    const { sand, plan } = lines[line]
    if (stage === 2) return showReport()
    const planning = stage === 0
    const index = planning ? floor(points.length / 2) : selected
    const point = points[index]
    const neighbours = points.slice(max(0, index - 2), index + 3)
    const top = planning ? 143 : min(...neighbours.map((p) => p.top))
    label.style.left = (point.x / width) * 100 + '%'
    label.style.top = 'calc(' + (top / height) * 100 + '% - 1.1em)'
    label.style.setProperty('--leader', `calc(${((point.top - top) / width) * 100}cqw + 1.1em)`)
    label.style.setProperty('--anchor', index === 0 ? '28%' : '50%')
    label.querySelector('strong')!.textContent = planning
      ? `${points.length} скважин · ${plan} м`
      : `№ ${selected + 1} · ${metres(sand[selected])} песков`
    label.querySelector('span')!.textContent = planning
      ? 'Линия ' + lines[line].id
      : 'с глубины ' + metres(point.depth)
    label.hidden = false
    if (planning) return
    group.hidden = false
    points.forEach(({ x, top, end, depth }, i) => {
      const well = wells[i]
      well.style.left = (x / width) * 100 + '%'
      well.style.top = ((top + end) / 2 / height) * 100 + '%'
      well.style.height = ((end - top + 36) / height) * 100 + '%'
      well.setAttribute('aria-pressed', String(i === selected))
      well.setAttribute(
        'aria-label',
        `Скважина ${i + 1}, ${metres(sand[i])} песков с глубины ${metres(depth)}`,
      )
    })
  }

  function update(target: number) {
    stage = target
    hovered = -1
    canvas.style.cursor = ''
    canvas.tabIndex = stage === 0 ? 0 : -1
    canvas.setAttribute('aria-hidden', String(stage !== 0))
    canvas.setAttribute('aria-valuenow', String(lines[line].id))
    const { sand } = lines[line]
    selected = sand.indexOf(max(...sand))
    stages.forEach((b, i) => b.setAttribute('aria-pressed', String(i === stage)))
    next.querySelector('span')!.textContent = views[stage].next
    next.classList.toggle('back', stage === views.length - 1)
    group.hidden = label.hidden = report.hidden = true
    cancelAnimationFrame(animation)
    const start = performance.now(),
      before = revealed,
      after = stage === 0 ? 0 : 1
    const animate = !reduced.matches && before !== after
    function move(now: number) {
      const t = animate ? min(1, max(0, (now - start) / 620)) : 1
      revealed = t === 1 ? after : mix(before, after, smooth(t))
      animation = t < 1 ? requestAnimationFrame(move) : 0
      paint()
    }
    move(start)
  }
  async function init() {
    const container = canvas.parentElement!
    container.setAttribute('aria-busy', 'true')
    const scale = canvas.clientWidth * devicePixelRatio > 800 ? 2 : 1
    const model = await terrain(scale)
    draw = drawBlock(canvas, model, scale)

    // Invert the horizontal projection and pick the nearest line under the pointer.
    function pick(e: MouseEvent) {
      const x = (e.offsetX * width) / canvas.clientWidth
      const y = (e.offsetY * height) / canvas.clientHeight
      let nearest = -1,
        distance = 25
      for (let i = 0; i < lines.length; i++) {
        const z = trace(i)
        const u = (x - projectX(0, z)) / (projectX(1, z) - projectX(0, z))
        if (u < 0.04 || u > 0.96) continue
        const dy = Math.abs(y - (ground(u, z) - model.relief(u, z)))
        if (dy < distance) {
          nearest = i
          distance = dy
        }
      }
      return nearest
    }
    function highlight(hit: number) {
      if (hovered === hit) return
      hovered = hit
      canvas.style.cursor = hit < 0 ? '' : 'pointer'
      draw(line, -1, 0, hovered)
    }
    canvas.onpointermove = (e) => {
      if (stage === 0 && !animation && e.pointerType === 'mouse') highlight(pick(e))
    }
    canvas.onpointerleave = () => highlight(-1)
    function chooseLine(index: number) {
      if (stage !== 0 || animation || index === line || !lines[index]) return
      line = index
      update(0)
    }
    canvas.onclick = (e) => chooseLine(pick(e))
    canvas.onkeydown = (e) => {
      const keys: Record<string, number> = {
        ArrowLeft: line - 1, ArrowDown: line - 1, Home: 0,
        ArrowRight: line + 1, ArrowUp: line + 1, End: lines.length - 1,
      }
      if (stage !== 0 || !(e.key in keys)) return
      e.preventDefault()
      chooseLine(keys[e.key])
    }
    update(0)
    container.removeAttribute('aria-busy')
    figure.inert = false
    wells.forEach((well, i) => {
      function inspect() {
        if (selected === i) return
        selected = i
        paint()
      }
      well.onclick = inspect
      well.onpointerenter = (e) => {
        if (e.pointerType === 'mouse') inspect()
      }
    })
    stages.forEach((button, i) => {
      button.onclick = () => {
        if (i !== stage) update(i)
      }
    })
    next.onclick = () => update((stage + 1) % stages.length)
  }
  if (!('IntersectionObserver' in window)) return init()
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer.disconnect()
      init()
    },
    { rootMargin: '650px' },
  )
  observer.observe(figure)
}
