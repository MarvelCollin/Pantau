import type { CustomLayerInterface, CustomRenderMethodInput, Map as MapLibre } from 'maplibre-gl'
import { buildPlane, buildStem, type Build } from './planeMesh'

export interface PlaneModel {
  lon: number
  lat: number
  height: number
  floor: number
  course: number
  climb: number
  build: Build
  color: [number, number, number]
  pixels: number
  opacity: number
}

let made = 0
const EARTH_M = 40_075_016.7
const STRIDE = 7 * 4
const builds: Build[] = ['jet', 'heavy', 'prop', 'light', 'heli']

const vertexBody = `
in vec3 a_at;
in vec3 a_normal;
in float a_tint;
uniform vec2 u_centre;
uniform float u_merc;
uniform float u_base;
uniform float u_height_unit;
uniform vec3 u_size;
uniform mat3 u_turn;
out vec3 v_normal;
out float v_tint;
void main() {
  vec3 local = u_turn * (a_at * u_size);
  v_normal = u_turn * a_normal;
  v_tint = a_tint;
  vec2 at = u_centre + vec2(local.x, -local.y) * u_merc;
  gl_Position = projectTileFor3D(at, (u_base + local.z) * u_height_unit);
}`

const fragment = `#version 300 es
precision highp float;
in vec3 v_normal;
in float v_tint;
uniform vec3 u_body;
uniform vec3 u_color;
uniform float u_flat;
uniform float u_alpha;
out vec4 fragColor;
void main() {
  if (u_flat > 0.5) {
    fragColor = vec4(u_color * 0.7, 0.7) * u_alpha;
    return;
  }
  vec3 n = normalize(v_normal);
  float sun = max(dot(n, normalize(vec3(-0.45, 0.5, 0.75))), 0.0);
  float sky = 0.5 + 0.5 * n.z;
  vec3 base = mix(u_body, u_color, v_tint);
  fragColor = vec4(base * (0.34 + 0.3 * sky + 0.46 * sun), 1.0) * u_alpha;
}`

function multiply(a: number[], b: number[]): number[] {
  const out = Array.from({ length: 9 }, () => 0)
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) out[c * 3 + r] += a[k * 3 + r] * b[c * 3 + k]
  return out
}

function turn(course: number, climb: number): number[] {
  const a = (-course * Math.PI) / 180
  const yaw = [Math.cos(a), Math.sin(a), 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 1]
  const nose = [1, 0, 0, 0, Math.cos(climb), Math.sin(climb), 0, -Math.sin(climb), Math.cos(climb)]
  return multiply(yaw, nose)
}

const still = [1, 0, 0, 0, 1, 0, 0, 0, 1]

interface Program {
  handle: WebGLProgram
  at: (name: string) => WebGLUniformLocation | null
}

export const MODELS_FROM_ZOOM = 7

const FADE_MS = 300

export class PlaneModels implements CustomLayerInterface {
  readonly id = `flights-models-${made++}`
  readonly type = 'custom' as const
  readonly renderingMode = '3d' as const
  private map: MapLibre | null = null
  private programs = new Map<string, Program>()
  private meshes = new Map<Build | 'stem', { vao: WebGLVertexArrayObject; buffer: WebGLBuffer; count: number; belly: number }>()
  private models: PlaneModel[] = []
  private fadeFrom = performance.now()
  private leaving = false
  body: [number, number, number] = [1, 1, 1]

  set(models: PlaneModel[]) {
    if (models.length === 0 && this.models.length === 0) return
    this.models = models
    this.map?.triggerRepaint()
  }

  leave() {
    this.leaving = true
    this.fadeFrom = performance.now()
    this.map?.triggerRepaint()
  }

  private get fade(): number {
    const share = Math.min(1, (performance.now() - this.fadeFrom) / FADE_MS)
    return this.leaving ? 1 - share : share
  }

  onAdd(map: MapLibre, gl: WebGL2RenderingContext) {
    this.map = map
    this.programs.clear()
    this.meshes.clear()
    const load = (name: Build | 'stem', data: Float32Array) => {
      const vao = gl.createVertexArray()
      const buffer = gl.createBuffer()
      gl.bindVertexArray(vao)
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
      for (const [slot, size, offset] of [[0, 3, 0], [1, 3, 12], [2, 1, 24]]) {
        gl.enableVertexAttribArray(slot)
        gl.vertexAttribPointer(slot, size, gl.FLOAT, false, STRIDE, offset)
      }
      gl.bindVertexArray(null)
      let belly = 0
      for (let i = 2; i < data.length; i += 7) belly = Math.max(belly, -data[i])
      this.meshes.set(name, { vao, buffer, count: data.length / 7, belly })
    }
    for (const build of builds) load(build, buildPlane(build))
    load('stem', buildStem())
  }

  onRemove(_map: MapLibre, gl: WebGL2RenderingContext) {
    for (const { handle } of this.programs.values()) gl.deleteProgram(handle)
    for (const { vao, buffer } of this.meshes.values()) {
      gl.deleteVertexArray(vao)
      gl.deleteBuffer(buffer)
    }
    this.programs.clear()
    this.meshes.clear()
    this.map = null
  }

  private program(gl: WebGL2RenderingContext, { variantName, vertexShaderPrelude, define }: CustomRenderMethodInput['shaderData']): Program | null {
    const known = this.programs.get(variantName)
    if (known) return known
    const handle = gl.createProgram()
    const sources: [number, string][] = [
      [gl.VERTEX_SHADER, `#version 300 es\n${vertexShaderPrelude}\n${define}\n${vertexBody}`],
      [gl.FRAGMENT_SHADER, fragment],
    ]
    for (const [kind, source] of sources) {
      const shader = gl.createShader(kind)
      if (!shader) return null
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(handle, shader)
      gl.deleteShader(shader)
    }
    ;['a_at', 'a_normal', 'a_tint'].forEach((name, slot) => gl.bindAttribLocation(handle, slot, name))
    gl.linkProgram(handle)
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
      console.warn('Plane models are off', gl.getProgramInfoLog(handle))
      this.models = []
      return null
    }
    const spots = new Map<string, WebGLUniformLocation | null>()
    const ready: Program = {
      handle,
      at: (name) => {
        if (!spots.has(name)) spots.set(name, gl.getUniformLocation(handle, name))
        return spots.get(name)!
      },
    }
    this.programs.set(variantName, ready)
    return ready
  }

  render(gl: WebGL2RenderingContext, input: CustomRenderMethodInput) {
    if (this.models.length === 0 || !this.map || this.map.getZoom() < MODELS_FROM_ZOOM) return
    const fade = this.fade
    if (fade < 1) this.map.triggerRepaint()
    if (fade <= 0) return
    const program = this.program(gl, input.shaderData)
    if (!program) return
    const { at } = program
    const p = input.defaultProjectionData
    gl.useProgram(program.handle)
    gl.uniformMatrix4fv(at('u_projection_matrix'), false, p.mainMatrix)
    gl.uniformMatrix4fv(at('u_projection_fallback_matrix'), false, p.fallbackMatrix)
    gl.uniform4f(at('u_projection_tile_mercator_coords'), ...p.tileMercatorCoords)
    gl.uniform4f(at('u_projection_clipping_plane'), ...p.clippingPlane)
    gl.uniform1f(at('u_projection_transition'), p.projectionTransition)
    gl.uniform3f(at('u_body'), ...this.body)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
    gl.depthMask(true)
    gl.disable(gl.CULL_FACE)
    const zoom = this.map.getZoom()
    const metres = input.shaderData.define.includes('GLOBE')
    const flat = Float32Array.from(p.fallbackMatrix)
    const rise = flat.slice(8, 12)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    for (const model of this.models) {
      const cos = Math.cos((model.lat * Math.PI) / 180)
      const merc = 1 / (EARTH_M * cos)
      const pixel = (EARTH_M * cos) / (512 * 2 ** zoom)
      const size = Math.max(45, model.pixels * pixel)
      gl.uniform2f(at('u_centre'), model.lon / 360 + 0.5, 0.5 - Math.log(Math.tan(Math.PI / 4 + (model.lat * Math.PI) / 360)) / (2 * Math.PI))
      gl.uniform1f(at('u_merc'), merc)
      gl.uniform1f(at('u_height_unit'), metres ? 1 : merc)
      if (metres) {
        for (let i = 0; i < 4; i++) flat[8 + i] = rise[i] * merc
        gl.uniformMatrix4fv(at('u_projection_fallback_matrix'), false, flat)
      }
      const alpha = model.opacity * fade
      gl.uniform1f(at('u_alpha'), alpha)
      gl.uniform3f(at('u_color'), ...model.color)
      const plane = this.meshes.get(model.build)!
      const height = Math.max(model.height, model.floor + plane.belly * size)
      gl.disable(gl.BLEND)
      gl.uniform1f(at('u_flat'), 0)
      gl.uniform1f(at('u_base'), height)
      gl.uniform3f(at('u_size'), size, size, size)
      gl.uniformMatrix3fv(at('u_turn'), false, turn(model.course, model.climb))
      gl.bindVertexArray(plane.vao)
      if (alpha < 1) {
        gl.colorMask(false, false, false, false)
        gl.drawArrays(gl.TRIANGLES, 0, plane.count)
        gl.colorMask(true, true, true, true)
        gl.enable(gl.BLEND)
      }
      gl.drawArrays(gl.TRIANGLES, 0, plane.count)
      if (height - model.floor < size) continue
      const stem = this.meshes.get('stem')!
      gl.enable(gl.BLEND)
      gl.uniform1f(at('u_flat'), 1)
      gl.uniform1f(at('u_base'), model.floor)
      gl.uniform3f(at('u_size'), pixel, pixel, height - model.floor - size * 0.06)
      gl.uniformMatrix3fv(at('u_turn'), false, still)
      gl.bindVertexArray(stem.vao)
      gl.drawArrays(gl.TRIANGLES, 0, stem.count)
    }
    gl.bindVertexArray(null)
  }
}
