// Keep the current picture and its caption together until the next one can be painted.
export function imageSwitcher(host: HTMLElement, slides: HTMLElement[], display: (index: number) => void) {
  const images = slides.map((slide) => slide.querySelector('img')!)
  let request = 0
  let current = 0
  let target = 0

  async function show(index: number) {
    const id = ++request
    target = (index + images.length) % images.length
    const image = images[target]
    host.setAttribute('aria-busy', 'true')
    if (target !== current) image.loading = 'eager'
    try {
      await image.decode()
    } catch {
      if (id !== request) return
      target = current
      host.removeAttribute('aria-busy')
      return
    }
    if (id !== request) return
    host.removeAttribute('aria-busy')
    current = target
    display(current)
  }

  return { show, move: (step: number) => show(target + step) }
}

export function videoLoader(host: HTMLElement, video: HTMLVideoElement) {
  const posters = [...host.querySelectorAll<HTMLImageElement>('.poster, .still')]
  let buffering = false
  function update() {
    const pending = posters.some((image) => !image.complete && !image.closest('[hidden]'))
    if (buffering || pending) host.setAttribute('aria-busy', 'true')
    else host.removeAttribute('aria-busy')
  }
  const ready = () => {
    buffering = false
    update()
  }
  const waiting = () => {
    buffering = !video.paused && !video.error
    update()
  }
  for (const poster of posters) poster.onload = poster.onerror = update
  update()
  for (const event of ['waiting', 'seeking', 'play']) video.addEventListener(event, waiting)
  for (const event of ['playing', 'pause', 'ended', 'error']) video.addEventListener(event, ready)
  return ready
}
