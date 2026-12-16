struct Plane {
  viewport: vec2f,
  size: vec2f,
  offset: vec2f,
  sun: f32,
  band: f32,
  pointer: vec2f,
  power: f32,
  time: f32,
  columns: f32,
  rows: f32,
  layer: f32,
  waveCount: f32,
  waves: array<vec4f, 16>,
}

@group(0) @binding(0) var<uniform> plane: Plane;
@group(0) @binding(1) var image: texture_2d<f32>;
@group(0) @binding(2) var linearSampler: sampler;
@group(0) @binding(3) var<storage, read> heights: array<f32>;

struct Vertex {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
  @location(1) color: vec4f,
}

fn project(point: vec2f) -> vec4f {
  let uv = (point + plane.offset) / plane.viewport;
  return vec4f(uv * vec2f(2, -2) + vec2f(-1, 1), 0, 1);
}

fn peak(value: f32) -> f32 {
  return exp(-value * value);
}

fn highlight(distance: f32) -> vec3f {
  let center = vec3f(1, 0.875, 0.56);
  let edge = vec3f(1, 0.71, 0.26) * 0.4;
  return mix(center, edge, saturate(distance / 0.46)) * saturate((1 - distance) / 0.54);
}

fn spark(column: u32, corner: vec2f, step: f32) -> Vertex {
  let point = vec2f(f32(column) * step, heights[column]);
  let distance = (point - plane.pointer) / vec2f(125, 140);
  let glow = exp(-dot(distance, distance)) * plane.power;
  let sparkle = (1 - plane.power) * peak((point.x - plane.sun) / (plane.size.x * 0.14));
  let flicker = pow(abs(sin(f32(column) * 38.42 + plane.time * 2.15 + plane.layer)), 16);
  let strength = flicker * (0.35 + 0.55 * glow + 0.6 * sparkle);
  let lift = 5 + (7 + 7 * sparkle) * sin(f32(column) * 77 + plane.time * 0.8);
  let position = point - vec2f(0, lift) + corner * (1.25 + 0.8 * sparkle);
  return Vertex(project(position), vec2f(0), vec4f(vec3f(1, 0.9, 0.62) * strength, 0));
}

fn pulse(point: vec2f, step: f32) -> vec3f {
  var light = vec3f(0);
  for (var index = 0u; index < u32(plane.waveCount); index++) {
    let wave = plane.waves[index];
    var center = wave.xy - plane.offset;
    let column = clamp(round(center.x / step), 0, plane.columns - 1);
    center.y = max(center.y, heights[u32(column)]);
    let start = max(0, wave.z - 62);
    let progress = (distance(point, center) - start) / (wave.z + 24 - start);
    let rim = vec3f(1, 0.75, 0.28) * 0.4;
    let color = mix(rim, vec3f(1, 0.965, 0.73), saturate((progress - 0.59) / 0.15));
    light += color * wave.w * saturate(progress / 0.59) * saturate((1 - progress) / 0.26);
  }
  return light;
}

@vertex
fn vertex(@builtin(vertex_index) index: u32, @builtin(instance_index) instance: u32) -> Vertex {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u));
  if (instance == 0u) {
    return Vertex(project(corner * plane.size), corner, vec4f(0, 0, 0, 1));
  }
  let columns = u32(plane.columns);
  let step = plane.size.x / (plane.columns - 1);
  if (instance <= columns) {
    return spark((instance - 1u) * 2u, corner, step);
  }

  let contour = instance - columns - 1u;
  let mode = contour / u32(plane.rows);
  let row = (contour % u32(plane.rows)) << mode;
  let base = (row + 1u) * columns;
  let column = (index / 2u) << mode;
  let point = vec2f(f32(column) * step, heights[base + column]);
  var color = vec3f(0);
  var width = 1.8;
  if (mode == 0u) {
    let depth = f32(row) - plane.band;
    let core = peak(depth / 1.7);
    let intensity = (1 - plane.power) * select(0.83, 0.44, plane.layer < 2);
    let light = intensity * (0.32 * peak(depth / 7) + 0.68 * core);
    color = highlight(abs(point.x - plane.sun) / (plane.size.x * 0.3)) * light;
    width = 0.8 + core * 0.8;
  } else if (mode == 1u) {
    let focus = clamp(plane.pointer.x / step, 0, plane.columns - 1);
    let left = min(u32(focus), columns - 2u);
    let local = mix(heights[base + left], heights[base + left + 1u], focus - f32(left));
    let height = plane.size.y;
    let top = max(heights[left], plane.pointer.y);
    let offset = (local - top) / (height * 0.089);
    let light = plane.power * exp((plane.pointer.y - top) / (height * 0.13)) * peak(offset);
    let beam = peak((offset - sin(plane.time * 2.7) * 1.32) * 7);
    let reach = min(plane.viewport.x * 0.24, 235);
    color = highlight(abs(point.x - plane.pointer.x) / reach) * light * (0.59 + 0.41 * beam);
    width = 1.1 + 1.65 * beam;
  } else {
    color = pulse(point, step);
  }
  let slope = (heights[base + min(column + 1u, columns - 1u)] -
    heights[base + max(column, 1u) - 1u]) / (2 * step);
  let edge = corner.x * 2 - 1;
  let extent = (width * 0.5 + 0.45) * length(vec2f(1, slope));
  let position = point + vec2f(0, edge * extent);
  return Vertex(project(position), vec2f(edge, 0), vec4f(color, 0));
}

@fragment
fn fragment(input: Vertex) -> @location(0) vec4f {
  if (input.color.a > 0.5) {
    return textureSampleLevel(image, linearSampler, input.uv, 0);
  }
  return input.color * saturate((1 - abs(input.uv.x)) * 1.8);
}
