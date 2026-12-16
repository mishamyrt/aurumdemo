import { equipment, cut, estimate } from '../data/shift'
import { videoLoader } from './media'

const clamp = (x: number) => Math.min(1, Math.max(0, x))
const formatter = new Intl.NumberFormat('ru-RU', { useGrouping: 'always' })

export function mountShift(root: HTMLElement) {
  const video = root.querySelector('video')!
  const ready = videoLoader(root.querySelector('.scene')!, video)
  const posters = root.querySelectorAll<HTMLImageElement>('.poster')
  const screens = [...root.querySelectorAll('canvas')].map((canvas) => canvas.getContext('2d')!)
  const play = root.querySelector<HTMLButtonElement>('.play')!
  const message = root.querySelector<HTMLElement>('.video-error')!
  const canPlay =
    typeof video.requestVideoFrameCallback === 'function' &&
    typeof video.cancelVideoFrameCallback === 'function'
  const next = root.querySelector<HTMLButtonElement>('.next')!
  const captions = root.querySelectorAll('.note, .next > span')
  const buttons = root.querySelectorAll<HTMLButtonElement>('.stages button')
  const panels = root.querySelectorAll<HTMLElement>('.overview,.pair,.report')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let index = 0
  let stage = 0
  let visible = false
  let playing = false
  let frame = 0
  let startAt: number | null = 0

  function setStage(value: number) {
    stage = value
    root.dataset.stage = String(stage)
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === stage)))
    panels.forEach((panel, i) => {
      panel.inert = i !== stage
      panel.hidden = i !== stage
    })
    play.hidden = !canPlay || stage === 2
    captions.forEach((caption) => {
      Array.from(caption.children).forEach((label, i) => {
        label.setAttribute('aria-hidden', String(i !== stage))
      })
    })
  }

  // Keep the tracking box and merge animation on the same clock as the footage.
  function paint(time: number) {
    if (stage === 0) {
      const p = clamp(time / 1.68)
      const travel = index === 2 ? 0 : 1 - p * p * (3 - 2 * p)
      const lift = clamp((time - 2.1) / 2.17)
      const top = index === 0 ? 22 - 15 * lift : index === 1 ? 26 : 19
      const right = index === 0 ? 54 + 13 * travel : 47 + 11 * travel
      const left = index === 0 ? 11 : 7
      panels[0].style.setProperty(
        '--box',
        `${top - travel * 3}% ${right}% ${33 + travel * 4}% ${Math.max(5, left - 13 * travel)}%`,
      )
    } else {
      panels[1].style.setProperty('--merge', String(clamp((time - cut - 0.3) / 1.1)))
      panels[1].style.setProperty('--done', String(clamp((time - cut - 1.3) / 0.32)))
    }
  }

  // Each camera layout keeps its last frame while the next one fades in.
  // Use the decoded frame timestamp so the cut in the MP4 never flashes through.
  function tick(_now: number, { mediaTime }: VideoFrameCallbackMetadata) {
    frame = video.requestVideoFrameCallback(tick)
    if (video.seeking || startAt !== null || stage === 2) return
    const layout = mediaTime < cut ? 0 : 1
    if (layout < stage) return
    if (layout !== stage) setStage(layout)
    screens[layout].drawImage(video, 0, 0)
    if (!posters[layout].hidden) {
      posters[layout].hidden = true
      ready()
    }
    paint(mediaTime)
  }

  function failed() {
    if (stage === 2) return
    select(stage, index, false)
    message.hidden = false
    play.setAttribute('aria-label', 'Повторить загрузку')
  }
  function sync() {
    if (!canPlay) return
    video.cancelVideoFrameCallback(frame)
    root.classList.toggle('playing', playing)
    if (message.hidden) play.setAttribute('aria-label', playing ? 'Приостановить' : 'Воспроизвести')
    if (!playing || !visible || document.hidden) {
      ready()
      video.pause()
      return
    }
    const src = `${import.meta.env.BASE_URL}/images/aurumvision/${equipment[index].id}.mp4`
    if (video.error || video.getAttribute('src') !== src) video.src = src
    if (startAt !== null && video.readyState >= 1) position()
    video.play().catch((e) => {
      if (e.name === 'AbortError' || video.getAttribute('src') !== src || !playing) return
      if (e.name === 'NotAllowedError') select(stage, index, false)
      else failed()
    })
    frame = video.requestVideoFrameCallback(tick)
  }
  function position() {
    if (startAt === null) return
    video.currentTime = startAt
    startAt = null
  }

  function showReport() {
    message.hidden = true
    playing = false
    setStage(2)
    sync()
    ready()
  }

  function select(step: number, machine = index, autoplay = canPlay && !reduced.matches) {
    if (step === 2) return showReport()
    message.hidden = true
    index = machine
    const item = equipment[index]
    setStage(step)
    root.querySelector('.name')!.textContent = item.label
    root.querySelector('.event b')!.textContent =
      '≈ ' + formatter.format(Math.round(estimate(1, item.capacity) * 10) / 10) + ' м³'
    const screen = screens[step]
    screen.clearRect(0, 0, screen.canvas.width, screen.canvas.height)
    posters[step].src = `${import.meta.env.BASE_URL}/images/aurumvision/${item.id}-${step === 0 ? 'overview' : 'cameras'}.jpg`
    posters[step].hidden = false
    ready()
    startAt = step === 0 ? 0 : cut
    paint(autoplay ? startAt : step === 0 ? 3.95 : 5)
    playing = autoplay
    sync()
  }
  video.onloadedmetadata = position
  video.onerror = failed
  video.onended = showReport
  play.onclick = () => {
    message.hidden = true
    playing = !playing
    sync()
  }
  next.onclick = () => select((stage + 1) % 3)
  buttons.forEach((b, i) => (b.onclick = () => select(i)))
  root.querySelectorAll<HTMLButtonElement>('.row').forEach((b, i) => (b.onclick = () => select(0, i)))
  reduced.onchange = () => {
    if (reduced.matches) select(stage)
  }
  document.addEventListener('visibilitychange', () => {
    if (stage !== 2) sync()
  })
  new IntersectionObserver(
    ([entry]) => {
      visible = entry.isIntersecting && (entry.intersectionRatio >= 0.35 || visible)
      if (stage !== 2) sync()
    },
    { threshold: [0, 0.35] },
  ).observe(root)
  select(0)
}
