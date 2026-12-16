// Bake the home page relief at Retina resolution. Requires cwebp.
import { execFileSync } from 'node:child_process'
import { quarry, rasterize } from '../../src/scripts/geoportal/quarry.ts'

const { width, height, data } = await rasterize(2, quarry())
const header = `P7\nWIDTH ${width}\nHEIGHT ${height}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n`
execFileSync('cwebp', ['-quiet', '-q', '90', '-o', 'public/images/geoportal/quarry.webp', '--', '-'], {
  input: Buffer.concat([Buffer.from(header), Buffer.from(data.buffer)]),
})
