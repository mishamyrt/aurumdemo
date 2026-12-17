// Regenerate the silent clip with pnpm render:vision (requires ffmpeg and Playwright Chromium).
import { chromium } from 'playwright'
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { stripTypeScriptTypes } from 'node:module'
import { equipment, cut, duration } from '../../src/data/shift.ts'

const path = 'public/images/aurumvision'
const dir = await mkdtemp(join(tmpdir(), 'aurum-vision-'))
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  const scene = stripTypeScriptTypes(await readFile('tools/vision/scene.ts', 'utf8'))
  await page.route('http://scene.local/**', async (route) => {
    const file = new URL(route.request().url()).pathname
    if (file === '/')
      return route.fulfill({
        contentType: 'text/html',
        body: `<script type="importmap">{"imports":{"three":"/build/three.module.js","three/addons/":"/examples/jsm/"}}</script>`,
      })
    const body = file === '/model.js' ? scene : await readFile('node_modules/three' + file)
    return route.fulfill({ contentType: 'text/javascript', body })
  })
  await page.goto('http://scene.local/')
  await page.evaluate(async () => {
    const { createPlant } = await import('/model.js')
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 780
    const frame = canvas.cloneNode()
    const ctx = frame.getContext('2d')
    window.plant = (type) => {
      const render = createPlant(canvas, type)
      window.draw = (time, overview) => {
        ctx.fillStyle = 'white'
        ctx.fillRect(0, 0, 1200, 780)
        if (overview === 'icon') {
          render(time, 3)
          const icon = document.createElement('canvas')
          icon.width = 320
          icon.height = 268
          icon.getContext('2d').drawImage(canvas, 0, 0, icon.width, icon.height)
          return icon.toDataURL('image/webp', 0.94).split(',')[1]
        } else if (overview) {
          render(time, 0)
          ctx.save()
          ctx.filter = 'blur(19px)'
          ctx.fillStyle = '#422b133d'
          ctx.beginPath()
          for (const [x, y] of [
            [70, 505],
            [891, 690],
            [1130, 440],
            [315, 280],
          ])
            ctx.lineTo(x, y)
          ctx.fill()
          ctx.restore()
          ctx.drawImage(canvas, 0, 0)
        } else {
          for (const [x, view] of [
            [42, 1],
            [612, 2],
          ]) {
            ctx.save()
            ctx.beginPath()
            ctx.roundRect(x, 88, 546, 456, 26)
            ctx.clip()
            ctx.fillStyle = '#d3cabb'
            ctx.fillRect(x, 88, 546, 456)
            render(time, view)
            ctx.drawImage(canvas, x, 88, 546, 456)
            ctx.restore()
          }
        }
        return frame.toDataURL('image/jpeg', 0.98).split(',')[1]
      }
    }
  })
  const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args])
  const fps = 25
  const preview = process.argv.includes('--preview')
  const deckOnly = process.argv.includes('--deck')
  if (deckOnly || !process.argv.includes('--icons')) {
    const shots = await page.evaluate(async () => {
      const { createDeck } = await import('/model.js')
      const canvas = document.createElement('canvas')
      canvas.width = 1100
      canvas.height = 960
      const render = createDeck(canvas)
      return ['open', 'empty', 'closed'].map(event => {
        render(event)
        return [event, canvas.toDataURL('image/webp', 0.85).split(',')[1]]
      })
    })
    for (const [event, data] of shots)
      await writeFile(join(preview ? dir : path, 'deck-' + event + '.webp'), Buffer.from(data, 'base64'))
  }
  for (const { id } of deckOnly ? [] : equipment) {
    await page.evaluate((id) => window.plant(id), id)
    const capture = async (time, name, overview = time < cut) => {
      const frame = await page.evaluate(([t, wide]) => window.draw(t, wide), [time, overview])
      await writeFile(join(dir, name + '.jpg'), Buffer.from(frame, 'base64'))
    }
    const output = preview ? dir : path
    const icon = await page.evaluate(() => window.draw(3.6, 'icon'))
    await writeFile(join(output, id + '.webp'), Buffer.from(icon, 'base64'))
    if (process.argv.includes('--icons')) continue
    await capture(3.95, 'overview', true)
    await capture(4.2, 'cameras')
    for (const shot of ['overview', 'cameras'])
      ffmpeg('-i', join(dir, shot + '.jpg'), '-q:v', '3', join(output, id + '-' + shot + '.jpg'))
    if (preview) continue
    for (let i = 0; i < duration * fps; i++) {
      await capture(i / fps, i)
      if (i % fps === 0) console.log(id, i / fps)
    }
    ffmpeg(
      '-framerate',
      String(fps),
      '-i',
      join(dir, '%d.jpg'),
      '-c:v',
      'libx264',
      '-preset',
      'veryslow',
      '-refs',
      '5',
      '-crf',
      '21',
      '-pix_fmt',
      'yuv420p',
      '-force_key_frames',
      String(cut),
      '-movflags',
      '+faststart',
      '-an',
      join(path, id + '.mp4'),
    )
  }
} finally {
  await browser.close()
  if (process.argv.includes('--preview')) console.log(dir)
  else await rm(dir, { recursive: true, force: true })
}
