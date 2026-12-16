struct Camera {
  origin: vec2f,
  across: vec2f,
  back: vec2f,
  rise: f32,
  cut: f32,
  photo: f32,
  geology: f32,
  palette: f32,
  columns: f32,
  rows: f32,
}

@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var<storage, read> elevation: array<f32>;
@group(0) @binding(2) var colors: texture_2d_array<f32>;
@group(0) @binding(3) var linearSampler: sampler;

struct Vertex {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
}

@vertex
fn vertex(@builtin(vertex_index) index: u32, @builtin(instance_index) strip: u32) -> Vertex {
  let grid = vec2f(camera.columns, camera.rows);
  let column = (index / 2u) * 3u;
  let row = max(camera.cut * grid.y, grid.y - f32(strip + index % 2u) * 3);
  let cell = vec2f(f32(column), row);
  let uv = cell / grid;
  let height = elevation[u32(round(row)) * (u32(camera.columns) + 1u) + column];
  let point = camera.origin + uv.x * camera.across + uv.y * camera.back - vec2f(0, height * camera.rise);
  let clip = point / vec2f(450, -340) + vec2f(-1, 1);
  return Vertex(vec4f(clip, 0, 1), (cell + 0.5) / (grid + 1));
}

@fragment
fn fragment(input: Vertex) -> @location(0) vec4f {
  var color = textureSample(colors, linearSampler, input.uv, i32(camera.palette));
  if (camera.photo > 0) {
    color = mix(color, textureSample(colors, linearSampler, input.uv, 2), camera.photo);
  }
  if (camera.geology > 0) {
    color = mix(color, textureSample(colors, linearSampler, input.uv, 3), camera.geology);
  }
  return color;
}
