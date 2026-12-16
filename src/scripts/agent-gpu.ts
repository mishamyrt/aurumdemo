import shader from './agent-stream.wgsl?raw'
import { type makeStream, samples } from './agent-stream'

type Frame = {
  width: number
  height: number
  originX: number
  originY: number
  radius: number
  scale: number
  time: number
} & ({
  marginX: number
  marginY: number
  pulse: number
} | {
  inputWidth: number
  inputHeight: number
  pointerX: number
  pointerY: number
  reveal: number
  transfer: number
  panelHeight: number
  start: number[]
  end: number[]
})

export type StreamGPU = { draw(frame: Frame): void }

export async function createStreamGPU(
  canvas: HTMLCanvasElement,
  stream: ReturnType<typeof makeStream>,
  fallback: () => void,
): Promise<StreamGPU | undefined> {
  const adapter = await navigator.gpu.requestAdapter()
  if (!adapter || adapter.info?.isFallbackAdapter) return
  const context = canvas.getContext('webgpu')
  if (!context) return
  const device = await adapter.requestDevice()
  const format = navigator.gpu.getPreferredCanvasFormat()
  const module = device.createShaderModule({ code: shader })
  const additive: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one' }
  const pipeline = await device.createRenderPipelineAsync({
    layout: 'auto',
    vertex: { module, entryPoint: 'vertex', constants: { samples } },
    fragment: {
      module, entryPoint: 'fragment',
      targets: [{ format, blend: { color: additive, alpha: additive } }],
    },
    primitive: { topology: 'triangle-strip' },
  })

  const perStrand = stream[0].grains.length
  const count = stream.length * perStrand
  const particles = device.createBuffer({
    size: count * 32, usage: GPUBufferUsage.STORAGE, mappedAtCreation: true,
  })
  const data = new Float32Array(particles.getMappedRange())
  let index = 0
  for (const strand of stream) {
    for (const grain of strand.grains) {
      data.set([
        grain.phase, grain.dust, grain.size, strand.speed,
        grain.x, grain.y, strand.group, strand.offset,
      ], index)
      index += 8
    }
  }
  particles.unmap()
  const params = new Float32Array(24)
  const uniform = device.createBuffer({
    size: params.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  const group = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: uniform } },
      { binding: 1, resource: { buffer: particles } },
    ],
  })
  context.configure({ device, format, alphaMode: 'premultiplied' })
  device.lost.then(fallback)
  device.onuncapturederror = event => {
    console.warn(event.error.message)
    device.destroy()
  }

  const draw = (frame: Frame) => {
    const { width, height, originX, originY, radius, scale, time } = frame
    params.set([width, height, originX, originY, radius, scale, time, width / canvas.width])
    const chat = 'pulse' in frame
    if (chat) {
      params.set([frame.marginX, frame.marginY, 0, 0, frame.pulse, 0, 0, 0], 8)
    } else {
      params.set([
        frame.inputWidth, frame.inputHeight, frame.pointerX, frame.pointerY,
        0, frame.reveal, frame.transfer, frame.panelHeight,
      ], 8)
      params.set(frame.start, 16)
      params.set(frame.end, 20)
    }
    params[19] = chat ? 1 : 0
    params[23] = perStrand
    device.queue.writeBuffer(uniform, 0, params)
    const encoder = device.createCommandEncoder()
    const pass = encoder.beginRenderPass({
      colorAttachments: [{
        view: context.getCurrentTexture().createView(),
        loadOp: 'clear', storeOp: 'store',
      }],
    })
    pass.setPipeline(pipeline)
    pass.setBindGroup(0, group)
    if (chat || frame.reveal < 1 / 3) pass.draw((samples + 1) * 2, stream.length, 0, 1)
    if (chat || frame.reveal < 1 || frame.transfer < 1) pass.draw(4, count, 0, 1 + stream.length)
    if (chat || frame.reveal < 1) pass.draw(4)
    pass.end()
    device.queue.submit([encoder.finish()])
  }

  return { draw }
}
