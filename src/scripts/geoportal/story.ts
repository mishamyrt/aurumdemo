import { createTerrain, height, interpolate, survey, view, width } from './terrain'
import { controls } from './controls'
import { indicators, lines, mapLayers } from '../../data/geo'

const story = document.querySelector<HTMLElement>('.geo-story')!
const sections = [...story.querySelectorAll<HTMLElement>('[data-step]')]
const mobile = matchMedia('(max-width:950px)')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const s = survey()
const render = createTerrain(layout)
const siteMap = story.querySelector<HTMLElement>('.site-map')!
const sites = [...siteMap.querySelectorAll<HTMLElement>('.site')]
let active = -1

function crossfade(from: number, to: number) {
  return (from === 5 && to === 6) || (from === 6 && to === 5)
}

function description(step: number) {
  return [
    '',
    mapLayers[s.layer].caption,
    'Проектная сеть скважин',
    ['Проектные точки', 'Фактические точки и проект скважины № 5', 'Проектная точка скважины № 5'][
      s.journal
    ],
    'БЛ-' + lines[s.line].id + '  /  Скважина № ' + (s.well + 1) + '  /  Золотоносные пески',
    'Схема расчётных блоков',
    indicators[s.metric].label + ' в процентах от плана',
  ][step]
}
function illustration(host: Element) {
  const figure = document.createElement('figure')
  function createSurface() {
    const element = document.createElement('div')
    element.className = 'terrain'
    const relief = document.createElement('canvas')
    relief.className = 'relief'
    relief.setAttribute('aria-hidden', 'true')
    relief.hidden = true
    const canvas = document.createElement('canvas')
    canvas.onpointermove = event => {
      if (event.pointerType === 'mouse') pointer(event)
    }
    canvas.onclick = event => pointer(event, true)
    element.append(relief, canvas)
    return { element, relief, canvas }
  }
  let surface = createSurface()
  let outgoing: ReturnType<typeof createSurface> | undefined
  const glow = document.createElement('canvas')
  glow.className = 'glow'
  glow.hidden = true
  glow.setAttribute('aria-hidden', 'true')
  const caption = document.createElement('figcaption')
  caption.hidden = true
  figure.append(surface.element, glow, caption)
  host.append(figure)
  let hits: ReturnType<typeof render>['hits'] = []
  let step = -1
  let frame = 0
  let camera = view(0, s)
  let incoming: Animation | undefined
  let fadeOut: Animation | undefined
  let mapFade: Animation | undefined
  function draw(index: number, fast: boolean) {
    // The map and drilling network share one surface throughout the transition.
    const sameMap = (step === 1 && index === 2) || (step === 2 && index === 1)
    if (!reduced.matches && step !== index && step >= 0 && !sameMap) {
      const blend = crossfade(step, index)
      // Start a reversal at the current mix instead of flashing a fully opaque frame.
      const opacity = blend && incoming ? Number(getComputedStyle(surface.element).opacity) : 1
      incoming?.cancel()
      fadeOut?.cancel()
      mapFade?.cancel()
      const fade = surface.element
      fade.className = 'fade'
      // Block labels are drawn into the canvas, so the outgoing map needs a clean frame.
      if (blend && step === 5) {
        render(surface, step, s, view(step, s), { callouts: false })
      }
      const next = outgoing ?? createSurface()
      outgoing = surface
      surface = next
      surface.element.className = 'terrain'
      figure.prepend(surface.element)
      const timing = blend
        ? { duration: 600 * opacity, easing: 'ease-in-out' }
        : { duration: 380, easing: 'ease-out' }
      if (blend) {
        fade.classList.add('blend')
        incoming = surface.element.animate([{ opacity: 1 - opacity }, { opacity: 1 }], timing)
        const entering = index === 6
        mapFade = siteMap.animate(
          [{ opacity: entering ? 1 - opacity : opacity }, { opacity: entering ? 1 : 0 }],
          timing,
        )
      }
      fadeOut = fade.animate([{ opacity }, { opacity: 0 }], { ...timing, fill: 'forwards' })
      fadeOut.onfinish = () => {
        if (fade !== outgoing?.element) return
        fade.remove()
        if (blend && step === 5) draw(step, false)
      }
    }
    step = index
    figure.dataset.frame = String(step)
    surface.element.classList.toggle('moving', fast)
    caption.hidden = step === 0
    glow.hidden = step !== 0 || fast
    const label = description(index)
    if (caption.textContent !== label) caption.textContent = label
    const { canvas, relief } = surface
    const model = render(surface, step, s, camera, {
      fast,
      callouts: step !== 5 || !figure.querySelector('.blend'),
    })
    hits = model.hits
    if (step === 6) {
      model.regions.forEach(({ x, y, points }, i) => {
        const site = sites[i]
        const labelY = y + (i - 1) * (canvas.clientWidth < 500 ? 94 : 55)
        const endX = i === 1 ? width * 0.85 : width * 0.15
        site.style.setProperty('--pin-y', (100 * labelY) / height + '%')
        site.querySelector('polygon')!.setAttribute('points', points)
        site
          .querySelector('polyline')!
          .setAttribute('points', `${x},${y} ${(endX + x) / 2},${labelY} ${endX},${labelY}`)
        const pin = site.querySelector('circle')!
        pin.setAttribute('cx', String(x))
        pin.setAttribute('cy', String(y))
      })
    }
    if (siteMap.parentElement === figure) siteMap.inert = step !== 6
    if (!glow.hidden) {
      glow.width = canvas.width
      glow.height = canvas.height
      const light = glow.getContext('2d')!
      if (!relief.hidden) light.drawImage(relief, 0, 0)
      light.drawImage(canvas, 0, 0)
    }
  }
  function pointer(e: MouseEvent, click = false) {
    const { canvas } = surface
    const box = canvas.getBoundingClientRect()
    const u = (e.clientX - box.left) / box.width,
      v = (e.clientY - box.top) / box.height
    if (step === 0 && !reduced.matches) {
      glow.style.setProperty('--x', (1 - u) * 100 + '%')
      glow.style.setProperty('--y', ((0.9 - v) / 0.8) * 100 + '%')
    }
    const hit = hits.find(
      (p) => Math.abs(p.x - width * u) <= p.w / 2 && Math.abs(p.y - height * v) <= p.h / 2,
    )
    canvas.style.cursor = hit ? 'pointer' : ''
    if (hit && (click || ((step === 3 || step === 4) && hit.id !== s.well))) choose(step, hit.id)
  }
  function show(index: number, animate = true) {
    cancelAnimationFrame(frame)
    const enteringGrid = step === -1 && index === 2 && mobile.matches
    const from = enteringGrid ? view(1, { ...s, layer: 2 }) : camera
    const to = view(index, s)
    const moving =
      animate &&
      !reduced.matches &&
      (step >= 0 || enteringGrid) &&
      index !== 5 &&
      !crossfade(step, index) &&
      (step !== index || from.cut !== to.cut || from.photo !== to.photo || from.geology !== to.geology)
    const duration = index === 2 ? 960 : index === 1 ? 720 : 560
    const start = performance.now()
    function paint(now: number) {
      const t = moving ? Math.min(1, Math.max(0, now - start) / duration) : 1
      camera = t === 1 ? to : interpolate(from, to, t * t * (3 - 2 * t))
      draw(index, t < 1)
      if (t < 1) frame = requestAnimationFrame(paint)
    }
    paint(start)
  }
  return { show, stop: () => cancelAnimationFrame(frame) }
}
const desktop = illustration(story.querySelector('.scene')!)
const figures = sections.map((el) => illustration(el.querySelector('.mobile-model')!))
const visible = new Set<number>()
const dirty = new Set<number>()
function refresh(step: number) {
  if (mobile.matches) {
    dirty.add(step)
    if (visible.has(step)) {
      figures[step].show(step)
      dirty.delete(step)
    }
  } else if (active === step) move(step)
}
const choose = controls(s, refresh)
sections.forEach((section, i) => {
  section.addEventListener('focusin', () => {
    if (!mobile.matches && active !== i)
      section.scrollIntoView({ block: 'center', behavior: 'instant' })
  })
})

function move(step: number) {
  desktop.show(step, active !== -1)
  active = step
  story.dataset.active = String(step)
}
function follow() {
  if (mobile.matches) return
  const i = sections.findIndex((el) => el.getBoundingClientRect().bottom > innerHeight * 0.5)
  const next = i === -1 ? sections.length - 1 : i
  if (active !== next) move(next)
}
const observer = new IntersectionObserver(
  (entries) => {
    if (!mobile.matches) return
    for (const entry of entries) {
      const index = Number(entry.target.parentElement!.dataset.step)
      if (entry.isIntersecting) {
        visible.add(index)
        if (dirty.has(index)) refresh(index)
      } else visible.delete(index)
    }
  },
  { rootMargin: '50px' },
)
function layout() {
  desktop.stop()
  figures.forEach((figure) => figure.stop())
  active = -1
  observer.disconnect()
  visible.clear()
  const mapHost = story.querySelector(mobile.matches ? '#management figure' : '.scene figure')!
  if (siteMap.parentElement !== mapHost) {
    mapHost.append(siteMap)
    siteMap.hidden = false
    siteMap.inert = true
  }
  if (mobile.matches) {
    sections.forEach((el, i) => {
      dirty.add(i)
      observer.observe(el.querySelector('.mobile-model')!)
    })
  } else follow()
}
layout()
window.addEventListener('scroll', follow, { passive: true })
mobile.addEventListener('change', layout)
let resize = 0
let viewportWidth = innerWidth
window.addEventListener('resize', () => {
  if (mobile.matches && viewportWidth === innerWidth) return
  viewportWidth = innerWidth
  clearTimeout(resize)
  resize = window.setTimeout(layout, 180)
})
document.fonts.ready.then(() => {
  if (mobile.matches) visible.forEach(refresh)
  else if (active > 0) refresh(active)
})
