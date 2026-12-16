import shader from './terrain.wgsl?raw'
import type { HeightField, View } from './terrain'

export async function createTerrainGPU(field: HeightField, onLoss: () => void) {
  const adapter = await navigator.gpu.requestAdapter()
  if (!adapter || adapter.info?.isFallbackAdapter) return
  const device = await adapter.requestDevice()
  const format = navigator.gpu.getPreferredCanvasFormat()
  const module = device.createShaderModule({ code: shader })
  const pipeline = await device.createRenderPipelineAsync({
    layout: 'auto',
    vertex: { module, entryPoint: 'vertex' },
    fragment: { module, entryPoint: 'fragment', targets: [{ format }] },
    primitive: { topology: 'triangle-strip' },
  })

  const { cols, rows, pitch, elevation } = field
  const heights = device.createBuffer({
    size: elevation.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  })
  device.queue.writeBuffer(heights, 0, elevation)
  const palettes = device.createTexture({
    size: [pitch, rows + 1, 4], format: 'rgba8unorm',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  })
  const colors = [field.dark, field.relief, field.photo, field.geology]
  colors.forEach((pixels, layer) => {
    device.queue.writeTexture(
      { texture: palettes, origin: [0, 0, layer] }, pixels,
      { bytesPerRow: pitch * 4 }, [pitch, rows + 1],
    )
  })
  const sampler = device.createSampler({ minFilter: 'linear', magFilter: 'linear' })
  const params = new Float32Array(16)
  const uniform = device.createBuffer({
    size: params.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  const group = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: uniform } },
      { binding: 1, resource: { buffer: heights } },
      { binding: 2, resource: palettes.createView() },
      { binding: 3, resource: sampler },
    ],
  })
  device.lost.then(onLoss)
  device.onuncapturederror = event => {
    console.warn(event.error.message)
    device.destroy()
  }

  const cached = new WeakMap<HTMLCanvasElement, { context: GPUCanvasContext; key: string }>()
  return function draw(
    canvas: HTMLCanvasElement, step: number, camera: View, key: string,
    project: (u: number, v: number, height: number) => [number, number],
  ) {
    let surface = cached.get(canvas)
    if (!surface) {
      const context = canvas.getContext('webgpu')
      if (!context) return false
      context.configure({ device, format, alphaMode: 'premultiplied' })
      surface = { context, key: '' }
      cached.set(canvas, surface)
    }
    if (step !== 0 && surface.key === key) return true
    const [left, top] = project(0, 0, 0)
    const [right, bottom] = project(1, 0, 0)
    const [backX, backY] = project(0, 1, 0)
    params.set([
      left, top, right - left, bottom - top, backX - left, backY - top,
      camera.rise, camera.cut, camera.photo, camera.geology, step === 0 ? 0 : 1,
      cols, rows,
    ])
    device.queue.writeBuffer(uniform, 0, params)
    const encoder = device.createCommandEncoder()
    const pass = encoder.beginRenderPass({
      colorAttachments: [{
        view: surface.context.getCurrentTexture().createView(),
        loadOp: 'clear', storeOp: 'store',
      }],
    })
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, group)
    pass.draw(2 * (cols / 3 + 1), Math.ceil((1 - camera.cut) * rows / 3))
    pass.end()
    device.queue.submit([encoder.finish()])
    surface.key = key
    return true
  }
}
