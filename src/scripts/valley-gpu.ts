import shader from './valley.wgsl?raw'
import type { Ridge, ValleyFrame } from './valley'

type Layer = { x: number; y: number; sunX: number; depth: number }
type Pointer = { x: number; y: number; power: number }
type Wave = { x: number; y: number; at: number }

function drawContours(
  pass: GPURenderPassEncoder, columns: number, stride: number, firstRow: number,
  rows: number, center: number, reach: number, width: number,
) {
  const step = width * stride / (columns - 1)
  const start = Math.max(0, Math.floor((center - reach) / step))
  const end = Math.min(Math.floor((columns - 1) / stride), Math.ceil((center + reach) / step))
  if (end > start) pass.draw((end - start + 1) * 2, rows, start * 2, firstRow)
}

export async function createValleyGPU(canvas: OffscreenCanvas) {
  const adapter = await navigator.gpu?.requestAdapter().catch(() => null)
  if (!adapter || adapter.info?.isFallbackAdapter) return
  const device = await adapter.requestDevice().catch(() => null)
  if (!device) return
  const context = canvas.getContext('webgpu')
  if (!context) {
    device.destroy()
    return
  }
  return createRenderer(device, context)
}

async function createRenderer(device: GPUDevice, context: GPUCanvasContext) {
  device.lost.then(() => self.postMessage('fallback'))
  device.onuncapturederror = event => {
    console.error(event.error.message)
    self.postMessage('fallback')
  }
  const format = navigator.gpu.getPreferredCanvasFormat()
  context.configure({ device, format, alphaMode: 'opaque' })
  const module = device.createShaderModule({ code: shader })
  const blend: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }
  const pipeline = await device.createRenderPipelineAsync({
    layout: 'auto',
    vertex: { module, entryPoint: 'vertex' },
    fragment: { module, entryPoint: 'fragment', targets: [{ format, blend: { color: blend, alpha: blend } }] },
    primitive: { topology: 'triangle-strip' },
  })
  const sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' })
  const maxWaves = 16
  const params = new Float32Array(16 + maxWaves * 4)

  function upload(image: OffscreenCanvas, ridge?: Ridge) {
    const size = [image.width, image.height]
    const texture = device.createTexture({
      size, format: 'rgba8unorm',
      usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT,
    })
    device.queue.copyExternalImageToTexture({ source: image }, { texture, premultipliedAlpha: true }, size)
    image.width = 0
    const columns = ridge?.top.length ?? 1
    const rows = ridge?.lines.length ?? 0
    const heights = device.createBuffer({
      size: columns * (rows + 1) * 4, usage: GPUBufferUsage.STORAGE, mappedAtCreation: true,
    })
    if (ridge) {
      const values = new Float32Array(heights.getMappedRange())
      values.set(ridge.top)
      ridge.lines.forEach((line, index) => values.set(line, (index + 1) * columns))
    }
    heights.unmap()
    const uniform = device.createBuffer({
      size: params.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    const group = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(0),
      entries: [
        { binding: 0, resource: { buffer: uniform } },
        { binding: 1, resource: texture.createView() },
        { binding: 2, resource: sampler },
        { binding: 3, resource: { buffer: heights } },
      ],
    })
    return { texture, heights, uniform, group, columns, rows }
  }

  let planes: ReturnType<typeof upload>[] = []
  function resize(sky: OffscreenCanvas, ridges: Ridge[]) {
    for (const plane of planes) {
      plane.texture.destroy()
      plane.heights.destroy()
      plane.uniform.destroy()
    }
    planes = [upload(sky), ...ridges.map(ridge => upload(ridge.image, ridge))]
  }

  function draw(
    { w, h, scroll }: ValleyFrame, width: number, layers: Layer[], pointer: Pointer,
    waves: Wave[], now: number, time: number,
  ) {
    const encoder = device.createCommandEncoder()
    const pass = encoder.beginRenderPass({
      colorAttachments: [{
        view: context.getCurrentTexture().createView(),
        loadOp: 'clear', storeOp: 'store',
      }],
    })
    pass.setPipeline(pipeline)
    const count = Math.min(maxWaves, waves.length)
    for (let index = 0; index < count; index++) {
      const wave = waves[waves.length - 1 - index]
      const age = (now - wave.at) / 1600
      params.set([wave.x, wave.y, age * Math.max(w, h) * 0.82, (1 - age) ** 2], 16 + index * 4)
    }
    for (const [index, plane] of planes.entries()) {
      const { columns, rows, group, uniform } = plane
      const layer = layers[index - 1]
      const band = layer ? layer.depth * rows : 0
      params.set([w, h, layer ? width : w, h])
      if (layer) {
        params.set([
          layer.x, layer.y, layer.sunX, band, pointer.x - layer.x, pointer.y - layer.y,
          pointer.power, time, columns, rows, index - 1, count,
        ], 4)
      } else {
        params.fill(0, 4, 16)
      }
      device.queue.writeBuffer(uniform, 0, params, 0, 16 + count * 4)
      pass.setBindGroup(0, group)
      pass.draw(4)
      if (!layer || scroll > h * 0.87) continue
      pass.draw(4, Math.ceil((columns - 1) / 2), 0, 1)
      const firstRow = columns + 1
      if (pointer.power < 0.99) {
        const start = Math.max(0, Math.floor(band) - 13)
        const end = Math.min(rows, Math.ceil(band) + 14)
        drawContours(pass, columns, 1, firstRow + start, end - start, layer.sunX, width * 0.3, width)
      }
      if (pointer.power > 0.005) {
        drawContours(pass, columns, 2, firstRow + rows, Math.ceil(rows / 2),
          pointer.x - layer.x, Math.min(w * 0.24, 235), width)
      }
      if (count) pass.draw(Math.ceil(columns / 4) * 2, Math.ceil(rows / 4), 0, firstRow + 2 * rows)
    }
    pass.end()
    device.queue.submit([encoder.finish()])
    return device.queue.onSubmittedWorkDone()
  }

  return { resize, draw }
}
