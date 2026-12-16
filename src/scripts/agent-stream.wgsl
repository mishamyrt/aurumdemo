struct Scene {
  viewport: vec2f,
  origin: vec2f,
  radius: f32,
  scale: f32,
  time: f32,
  pixel: f32,
  extent: vec2f,
  pointer: vec2f,
  pulse: f32,
  reveal: f32,
  transfer: f32,
  panelHeight: f32,
  start: vec3f,
  chat: f32,
  end: vec3f,
  perStrand: f32,
}

struct Grain {
  phase: f32,
  dust: f32,
  size: f32,
  speed: f32,
  scatter: vec2f,
  group: f32,
  offset: f32,
}

@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var<storage, read> grains: array<Grain>;

const pi = 3.14159265;
override samples: f32;

struct Vertex {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
  @location(1) halfSize: vec2f,
  @location(2) color: vec4f,
}

fn project(point: vec2f) -> vec4f {
  let uv = point / scene.viewport;
  return vec4f(uv * vec2f(2, -2) + vec2f(-1, 1), 0, 1);
}

fn wave(grain: Grain, progress: f32, phase: f32, time: f32) -> f32 {
  if (grain.group == 0) {
    return 0.245 * sin(7.5 * progress - 0.1 + phase) + grain.offset * 0.23 * cos(5 * progress + time);
  }
  if (grain.group == 1) {
    return 0.21 * sin(6.3 * progress + 2.45 + phase) - grain.offset * 0.24 * sin(6 * progress - time);
  }
  return 0.32 * sin(5.5 * progress + 3.75 + phase) + grain.offset * 0.15;
}

fn strandPoint(grain: Grain, progress: f32, side: f32, depth: f32) -> vec2f {
  let width = scene.viewport.x;
  let height = scene.viewport.y;
  let origin = scene.origin;
  if (scene.chat > 0) {
    let time = scene.time;
    let phase = 0.38 * sin(time * 0.74 + grain.group) + grain.offset * 1.65 + side * 0.55;
    let spread = scene.extent.x * 0.38 * sin(phase + grain.group + time);
    let bend = height / (height + width * 2);
    let angle = min(1, progress / bend) * pi * 0.5;
    let across = 1 - cos(progress * pi * 0.5);
    let rise = height * 0.5 - scene.extent.y * (0.64 - wave(grain, progress, phase, time) * 1.1);
    return origin + vec2f(
      across * (width + 8 - origin.x) + spread * sin(2 * pi * progress) * (1 - progress),
      (height * 0.5 - origin.y + side * rise) * sin(angle),
    );
  }
  let time = scene.time * 0.6;
  let phase = 0.32 * sin(time * 0.74 + grain.group) + grain.offset * 1.42;
  let horizontal = origin.x + (width - origin.x + 8) * progress;
  let distance = horizontal / width - scene.pointer.x;
  let bend = scene.pointer.y * exp(-16 * distance * distance);
  let ripple = 0.045 * sin(progress * 11 + time + 3 * grain.offset + grain.group);
  let curve = wave(grain, progress, phase, time) + ripple + bend * (0.16 + 0.12 * depth);
  let flare = 1 - pow(1 - progress, 3);
  return vec2f(horizontal, origin.y + min(height, width * 1.04) * flare * curve);
}

fn thread(grain: Grain, index: u32, side: f32, depth: f32, glint: f32, light: f32) -> Vertex {
  let progress = f32(index / 2u) / samples;
  let center = strandPoint(grain, progress, side, depth);
  let before = strandPoint(grain, max(0, progress - 0.004), side, depth);
  let after = strandPoint(grain, min(1, progress + 0.004), side, depth);
  let normal = normalize(vec2f(before.y - after.y, after.x - before.x));
  let chat = scene.chat > 0;
  let width = select(max(0.52, scene.scale * 0.78), scene.scale * 0.85, chat);
  let halfWidth = width / (2 * scene.pixel);
  let edge = (halfWidth + 0.5) * select(-1.0, 1.0, index % 2u == 1u);
  let point = center + normal * edge * scene.pixel;
  let alpha = select((0.16 + glint * 0.35) * light * saturate(1 - scene.reveal * 3), 0.21 + glint * 0.32, chat);
  return Vertex(project(point), vec2f(edge, 0), vec2f(halfWidth, 1), vec4f(1, 0.682, 0.282, 1) * alpha);
}

fn square(point: vec2f, corner: vec2f, size: f32, color: vec4f) -> Vertex {
  let halfSize = vec2f(size / (2 * scene.pixel));
  let local = corner * (halfSize + 0.5);
  return Vertex(project(point + size * 0.5 + local * scene.pixel), local, halfSize, color);
}

fn transfer(grain: Grain, side: f32, corner: vec2f) -> Vertex {
  let progress = saturate(scene.transfer * 1.6 - grain.phase * 0.6);
  if (progress <= 0 || progress >= 1) {
    return Vertex(vec4f(2, 2, 0, 1), vec2f(0), vec2f(0), vec4f(0));
  }
  let bend = max(0, sin(progress * pi));
  let arc = (0.25 + 0.95 * grain.offset) * side;
  let level = mix(scene.start[u32(grain.group)], scene.end[u32(grain.group)], progress);
  let point = scene.viewport * 0.5 + vec2f(
    scene.viewport.x * (arc * bend + grain.scatter.x * 0.14),
    scene.panelHeight * (level + grain.scatter.y * 0.18 + bend * grain.offset * 0.6),
  );
  let color = vec4f(1, 0.796, 0.412, 1) * (0.42 * sin(scene.transfer * pi));
  return square(point, corner, grain.size * bend, color);
}

@vertex
fn vertex(@builtin(vertex_index) index: u32, @builtin(instance_index) instance: u32) -> Vertex {
  let corner = vec2f(f32(index & 1u), f32(index >> 1u)) * 2 - 1;
  let gather = smoothstep(0, 1, scene.reveal);
  if (instance == 0u) {
    let point = scene.origin + corner * scene.radius;
    return Vertex(project(point), corner, vec2f(-1), vec4f(1 - gather));
  }
  let perStrand = u32(scene.perStrand);
  let strands = arrayLength(&grains) / perStrand;
  let line = instance <= strands;
  let grainIndex = select(instance - strands - 1u, (instance - 1u) * perStrand, line);
  let grain = grains[grainIndex];
  let strand = grainIndex / perStrand;
  let side = select(-1.0, 1.0, strand % 2u == 1u);
  if (scene.reveal == 1) {
    return transfer(grain, side, corner);
  }

  let chat = scene.chat > 0;
  let time = scene.time * select(0.6, 1.0, chat);
  let depth = 0.5 + 0.5 * cos(grain.offset * 7 - time + grain.group);
  let angle = f32(strand) * 0.41 + time * 1.9;
  let glint = pow(0.5 + 0.5 * select(sin(angle), cos(angle), chat), 4);
  let light = (0.55 + depth * 0.45) * select(0.8, 1.0, grain.group == 0);
  if (line) {
    return thread(grain, index, side, depth, glint, light);
  }

  let progress = fract(grain.phase - scene.time * grain.speed);
  var point = strandPoint(grain, progress, side, depth);
  var size = grain.size * scene.scale;
  var alpha = 0.58 + glint * 0.32;
  if (chat) {
    point += scene.extent * vec2f(0.65, 1) * min(1, progress * 5) * grain.dust;
    size *= 0.86 + scene.pulse * 0.32 + 0.24 * cos(time * 3 + grain.phase * 63);
  } else {
    let amplitude = min(scene.viewport.y, scene.viewport.x * 1.04);
    point.y += grain.dust * amplitude * 0.28 * sqrt(progress);
    let destination = scene.viewport * 0.5 + scene.extent * (grain.scatter + vec2f(0, 0.2));
    let burst = sin(pi * scene.reveal) * min(scene.viewport.x, scene.viewport.y) * 0.34;
    point = mix(point, destination, gather) + grain.scatter.yx * burst;
    let pulse = pow(0.5 + 0.5 * cos(progress * 9 + scene.time * 1.7 + grain.group + grain.offset), 6);
    size *= 0.8 + pulse * 0.52 + 0.24 * cos(scene.time * 2 + grain.phase * 63);
    alpha = (0.68 + glint * 0.32) * light * (1 - gather);
  }
  if (abs(grain.dust) > 0.025) {
    alpha *= select(0.56, 0.54, chat);
  }
  return square(point, corner, size, vec4f(1, 0.812, 0.467, 1) * alpha);
}

@fragment
fn fragment(input: Vertex) -> @location(0) vec4f {
  if (input.halfSize.x < 0) {
    let distance = length(input.local);
    let center = vec4f(1, 0.96, 0.78, 1);
    let gold = vec4f(1, 0.85, 0.46, 1) * 0.66;
    let amber = vec4f(0.96, 0.60, 0.2, 1) * 0.25;
    var glow = mix(center, gold, saturate(distance / 0.055));
    glow = mix(glow, amber, saturate((distance - 0.055) / 0.165));
    return glow * saturate((1 - distance) / 0.78) * input.color;
  }
  let coverage = min(2 * input.halfSize, saturate(input.halfSize + 0.5 - abs(input.local)));
  return input.color * coverage.x * coverage.y;
}
