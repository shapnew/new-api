/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
/**
 * Minimal raw-WebGL renderer for the hero's light motes: one point-sprite draw
 * call, all motion in the vertex shader. No WebGL library is bundled.
 */

const VERTEX_SHADER = `
precision highp float;
attribute vec4 aSeed;
attribute vec2 aFrom;
attribute vec2 aTo;
uniform float uTime, uMorph, uGather, uSpiral, uDpr, uBurst, uMouseOn, uSweep, uDark;
uniform vec2 uRes, uMouse, uBurstAt;
varying float vAlpha;
varying vec3 vColor;

vec3 lightPalette(float k) {
  if (k < 0.34) return vec3(0.72, 0.35, 0.21);
  if (k < 0.62) return vec3(0.80, 0.50, 0.22);
  if (k < 0.86) return vec3(0.76, 0.58, 0.28);
  return vec3(0.56, 0.33, 0.18);
}
vec3 darkPalette(float k) {
  if (k < 0.34) return vec3(0.92, 0.50, 0.33);
  if (k < 0.62) return vec3(0.98, 0.68, 0.43);
  if (k < 0.86) return vec3(1.00, 0.84, 0.60);
  return vec3(1.00, 0.95, 0.86);
}

void main() {
  float t = uTime;
  float dust = step(aSeed.w, 0.1);
  float gather = uGather * (1.0 - dust);

  float delay = aSeed.x * 0.35;
  float m = smoothstep(delay, delay + 0.65, uMorph);
  vec2 target = mix(aFrom, aTo, m);
  float mid = sin(m * 3.14159);

  vec2 drift = (aSeed.yz - 0.5) * uRes * vec2(1.1, 1.15);
  drift += vec2(sin(t * 0.11 + aSeed.w * 31.0), cos(t * 0.09 + aSeed.x * 17.0)) * (36.0 + 50.0 * aSeed.z);

  vec2 pos = mix(drift, target, gather);
  pos += vec2(sin(t * 1.6 + aSeed.y * 20.0), cos(t * 1.25 + aSeed.z * 20.0)) * (0.8 + 4.0 * mid) * (0.4 + gather);
  vec2 dir = normalize(aSeed.yz - 0.5 + 0.0001);
  pos += dir * mid * (60.0 + 150.0 * aSeed.w) * gather;

  float rr = sqrt(aSeed.x);
  float ang = rr * 44.0 + t * 0.85 + aSeed.y * 0.25;
  float R = min(uRes.x, uRes.y) * 0.36;
  vec2 groove = vec2(cos(ang), sin(ang)) * (0.3 + 0.7 * rr) * R;
  groove.y -= uRes.y * 0.08 * uSpiral;
  pos = mix(pos, groove, smoothstep(0.0, 0.65, uSpiral));

  vec2 d = pos - uMouse;
  float push = uMouseOn * smoothstep(140.0, 0.0, length(d)) * (1.0 - uSpiral);
  pos += normalize(d + 0.0001) * push * 58.0;

  vec2 bd = pos - uBurstAt;
  float ring = exp(-pow((length(bd) - uBurst * 1100.0) / 90.0, 2.0)) * (1.0 - uBurst);
  pos += normalize(bd + 0.0001) * ring * 64.0;

  float glint = exp(-pow((pos.x - uSweep) / 70.0, 2.0)) * gather * (1.0 - uSpiral);
  gl_Position = vec4(pos / (uRes * 0.5), 0.0, 1.0);

  float twinkle = 0.55 + 0.45 * sin(t * (1.4 + aSeed.x * 3.2) + aSeed.y * 40.0);
  float core = 1.5 + aSeed.w * 1.9;
  float halo = mix(2.0, 3.0, uDark);
  gl_PointSize = core * halo * uDpr * (0.9 + 0.3 * twinkle + push * 0.6 + glint * 0.8 + ring * 1.1);

  float a = (0.5 + 0.5 * twinkle) * mix(0.45, 1.0, gather) + glint * 0.7 + ring * 0.5;
  a *= mix(1.0, 0.45, dust);
  a *= 1.0 - smoothstep(0.7, 1.0, uSpiral);
  vAlpha = clamp(a, 0.0, 1.0);
  vec3 base = mix(lightPalette(aSeed.z), darkPalette(aSeed.z), uDark);
  vec3 hot = mix(vec3(0.85, 0.55, 0.2), vec3(1.0, 0.97, 0.9), uDark);
  vColor = mix(base, hot, glint * 0.6);
}
`

const FRAGMENT_SHADER = `
precision highp float;
uniform float uDark;
varying float vAlpha;
varying vec3 vColor;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float core = smoothstep(mix(0.5, 0.32, uDark), 0.0, d);
  float halo = 1.0 - smoothstep(0.0, 1.0, d);
  float a = (core * 0.95 + halo * halo * mix(0.12, 0.2, uDark)) * vAlpha;
  gl_FragColor = vec4(vColor * a, a);
}
`

const FLOAT_UNIFORMS = [
  'uTime',
  'uMorph',
  'uGather',
  'uSpiral',
  'uDpr',
  'uBurst',
  'uMouseOn',
  'uSweep',
  'uDark',
] as const
const VEC2_UNIFORMS = ['uRes', 'uMouse', 'uBurstAt'] as const

export type FloatUniform = (typeof FLOAT_UNIFORMS)[number]
export type Vec2Uniform = (typeof VEC2_UNIFORMS)[number]

export interface LightFieldRenderer {
  canvas: HTMLCanvasElement
  setFloat: (name: FloatUniform, value: number) => void
  setVec2: (name: Vec2Uniform, x: number, y: number) => void
  setFrom: (data: Float32Array) => void
  setTo: (data: Float32Array) => void
  setAdditive: (additive: boolean) => void
  resize: (width: number, height: number) => void
  render: () => void
  dispose: () => void
}

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}

function createBuffer(
  gl: WebGLRenderingContext,
  program: WebGLProgram,
  name: string,
  size: number,
  data: Float32Array,
  usage: number
) {
  const buffer = gl.createBuffer()
  const location = gl.getAttribLocation(program, name)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, data, usage)
  if (location >= 0) {
    gl.enableVertexAttribArray(location)
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, 0, 0)
  }
  return buffer
}

/**
 * Create the renderer, or return null when WebGL is unavailable (old devices,
 * disabled GPU). Callers then simply show the static sunlight backdrop.
 */
export function createLightFieldRenderer(
  seeds: Float32Array,
  initialTargets: Float32Array,
  dpr: number
): LightFieldRenderer | null {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl', {
    alpha: true,
    premultipliedAlpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
  })
  if (!gl) return null

  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER)
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER)
  const program = gl.createProgram()
  if (!vertex || !fragment || !program) return null
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  gl.useProgram(program)

  const count = seeds.length / 4
  const buffers = [createBuffer(gl, program, 'aSeed', 4, seeds, gl.STATIC_DRAW)]
  const fromBuffer = createBuffer(
    gl,
    program,
    'aFrom',
    2,
    new Float32Array(initialTargets),
    gl.DYNAMIC_DRAW
  )
  const toBuffer = createBuffer(
    gl,
    program,
    'aTo',
    2,
    new Float32Array(initialTargets),
    gl.DYNAMIC_DRAW
  )
  buffers.push(fromBuffer, toBuffer)

  const locations = new Map<string, WebGLUniformLocation | null>()
  for (const name of [...FLOAT_UNIFORMS, ...VEC2_UNIFORMS]) {
    locations.set(name, gl.getUniformLocation(program, name))
  }

  gl.disable(gl.DEPTH_TEST)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  gl.clearColor(0, 0, 0, 0)

  const upload = (buffer: WebGLBuffer | null, data: Float32Array) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data)
  }

  return {
    canvas,
    setFloat: (name, value) => gl.uniform1f(locations.get(name) ?? null, value),
    setVec2: (name, x, y) => gl.uniform2f(locations.get(name) ?? null, x, y),
    setFrom: (data) => upload(fromBuffer, data),
    setTo: (data) => upload(toBuffer, data),
    setAdditive: (additive) => {
      if (additive) {
        gl.blendFunc(gl.ONE, gl.ONE)
      } else {
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
      }
    },
    resize: (width, height) => {
      canvas.width = Math.max(1, Math.round(width * dpr))
      canvas.height = Math.max(1, Math.round(height * dpr))
      gl.viewport(0, 0, canvas.width, canvas.height)
    },
    render: () => {
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.drawArrays(gl.POINTS, 0, count)
    },
    dispose: () => {
      for (const buffer of buffers) gl.deleteBuffer(buffer)
      gl.deleteProgram(program)
      gl.deleteShader(vertex)
      gl.deleteShader(fragment)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}

/** Deterministic pseudo-random numbers (mulberry32), so the field looks the
 * same on every visit. */
export function seededRandom(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

export const LIGHT_FIELD_FONT = (pixels: number) =>
  `900 ${pixels}px "Public Sans Variable", "Fox Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif`

/**
 * Sample a word into `count` target points, centred and lifted slightly above
 * the middle of the hero so the headline sits underneath it.
 */
export function sampleWord(
  word: string,
  width: number,
  height: number,
  count: number,
  random: () => number
) {
  const narrow = width < 640
  const bandWidth = Math.max(240, Math.min(width * (narrow ? 0.9 : 0.72), 1150))
  const bandHeight = Math.max(
    100,
    Math.min(height * (narrow ? 0.2 : 0.25), 270)
  )
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(bandWidth)
  canvas.height = Math.ceil(bandHeight)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  const out = new Float32Array(count * 2)
  const lift = height * 0.11
  if (!context) return out

  let size = bandHeight * 0.9
  context.font = LIGHT_FIELD_FONT(size)
  const measured = context.measureText(word).width
  if (measured > bandWidth * 0.94) {
    size *= (bandWidth * 0.94) / measured
    context.font = LIGHT_FIELD_FONT(size)
  }
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillStyle = '#fff'
  context.fillText(word, bandWidth / 2, bandHeight / 2 + size * 0.04)

  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
  const step = Math.max(2, Math.round(size / 80))
  const points: number[] = []
  for (let y = 0; y < canvas.height; y += step) {
    for (let x = 0; x < canvas.width; x += step) {
      if (pixels[(y * canvas.width + x) * 4 + 3] > 128) points.push(x, y)
    }
  }

  const available = points.length / 2
  for (let i = 0; i < count; i++) {
    if (available === 0) {
      const angle = random() * Math.PI * 2
      const radius = Math.min(width, height) * 0.18
      out[i * 2] = Math.cos(angle) * radius
      out[i * 2 + 1] = Math.sin(angle) * radius + lift
      continue
    }
    const k = Math.floor(random() * available)
    out[i * 2] = points[k * 2] + (random() - 0.5) * step * 0.6 - bandWidth / 2
    out[i * 2 + 1] =
      -(points[k * 2 + 1] + (random() - 0.5) * step * 0.6 - bandHeight / 2) +
      lift
  }
  return out
}
