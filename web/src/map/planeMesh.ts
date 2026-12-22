type Winged = 'jet' | 'heavy' | 'prop' | 'light'
export type Build = Winged | 'heli'

type V = [number, number, number]

interface Plan {
  length: number
  radius: number
  span: number
  sweep: number
  chord: number
  tip: number
  wingAt: number
  wingZ: number
  engines: number[]
  spinner: boolean
}

const plans: Record<Winged, Plan> = {
  jet: { length: 1, radius: 0.055, span: 0.95, sweep: 0.24, chord: 0.2, tip: 0.07, wingAt: 0.12, wingZ: -0.025, engines: [0.17], spinner: false },
  heavy: { length: 1.08, radius: 0.066, span: 1.06, sweep: 0.3, chord: 0.25, tip: 0.07, wingAt: 0.15, wingZ: -0.03, engines: [0.19], spinner: false },
  prop: { length: 0.92, radius: 0.055, span: 0.98, sweep: 0.03, chord: 0.13, tip: 0.08, wingAt: 0.08, wingZ: 0.05, engines: [0.17], spinner: true },
  light: { length: 0.74, radius: 0.05, span: 0.96, sweep: 0, chord: 0.14, tip: 0.11, wingAt: 0.12, wingZ: 0.055, engines: [], spinner: true },
}

const SIDES = 10

class Mesh {
  readonly data: number[] = []
  mirrored = false

  triangle(a: V, second: V, third: V, tint: number) {
    const [b, c] = this.mirrored ? [third, second] : [second, third]
    const u: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const v: V = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const n: V = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const size = Math.hypot(...n)
    if (size === 0) return
    for (const p of [a, b, c]) this.data.push(...p, n[0] / size, n[1] / size, n[2] / size, tint)
  }

  quad(a: V, b: V, c: V, d: V, tint: number) {
    this.triangle(a, b, c, tint)
    this.triangle(a, c, d, tint)
  }

  tube(x: number, z: number, rings: [y: number, radius: number, lift: number][], tint: number) {
    const at = ([y, radius, lift]: [number, number, number], i: number): V => {
      const angle = (i / SIDES) * Math.PI * 2
      return [x + Math.cos(angle) * radius, y, z + lift + Math.sin(angle) * radius]
    }
    for (let r = 0; r + 1 < rings.length; r++)
      for (let i = 0; i < SIDES; i++) this.quad(at(rings[r], i), at(rings[r], i + 1), at(rings[r + 1], i + 1), at(rings[r + 1], i), tint)
  }

  blade(root: [V, V], tip: [V, V], thick: V, tint: number) {
    const up = (p: V): V => [p[0] + thick[0], p[1] + thick[1], p[2] + thick[2]]
    const down = (p: V): V => [p[0] - thick[0], p[1] - thick[1], p[2] - thick[2]]
    const [a, b] = root
    const [d, c] = tip
    this.quad(up(a), up(b), up(c), up(d), tint)
    this.quad(down(d), down(c), down(b), down(a), tint)
    this.quad(up(a), up(d), down(d), down(a), tint)
    this.quad(up(c), up(b), down(b), down(c), tint)
    this.quad(up(d), up(c), down(c), down(d), tint)
  }
}

function buildHelicopter(): Float32Array {
  const mesh = new Mesh()
  mesh.tube(0, 0, [
    [0.3, 0.004, -0.03],
    [0.27, 0.05, -0.025],
    [0.2, 0.088, -0.01],
    [0.08, 0.102, 0],
    [-0.06, 0.09, 0.012],
    [-0.16, 0.045, 0.04],
    [-0.24, 0.024, 0.05],
    [-0.52, 0.014, 0.06],
  ], 0)
  mesh.tube(0, 0, [[0.05, 0.001, 0.105], [0.04, 0.03, 0.105], [-0.08, 0.03, 0.105], [-0.09, 0.001, 0.105]], 1)
  mesh.mirrored = true
  mesh.blade([[0, -0.42, 0.06], [0, -0.52, 0.06]], [[0, -0.52, 0.2], [0, -0.57, 0.2]], [0.006, 0, 0], 1)
  mesh.mirrored = false
  for (const side of [-1, 1]) {
    mesh.mirrored = side < 0
    mesh.blade([[0, -0.42, 0.06], [0, -0.48, 0.06]], [[0.12 * side, -0.43, 0.06], [0.12 * side, -0.47, 0.06]], [0, 0, 0.005], 0.6)
    mesh.mirrored = false
    mesh.tube(0.085 * side, -0.135, [[0.22, 0.002, 0.01], [0.2, 0.01, 0], [-0.14, 0.01, 0], [-0.15, 0.002, 0]], 1)
  }
  const hub: V = [0, -0.015, 0.15]
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI / 5 + (i * Math.PI) / 2
    const along = [Math.cos(angle), Math.sin(angle)]
    const across = [-along[1] * 0.022, along[0] * 0.022]
    const at = (out: number, side: number): V => [hub[0] + along[0] * out + across[0] * side, hub[1] + along[1] * out + across[1] * side, hub[2]]
    mesh.blade([at(0, 1), at(0, -1)], [at(0.5, 1), at(0.5, -1)], [0, 0, 0.004], 1)
  }
  return new Float32Array(mesh.data)
}

export function buildPlane(kind: Build): Float32Array {
  if (kind === 'heli') return buildHelicopter()
  const p = plans[kind]
  const mesh = new Mesh()
  const nose = p.length / 2
  const r = p.radius
  mesh.tube(0, 0, [
    [nose, 0.002, -r * 0.25],
    [nose - 0.03, r * 0.5, -r * 0.16],
    [nose - 0.09, r * 0.88, -r * 0.04],
    [nose - 0.17, r, 0],
    [-nose * 0.42, r, 0],
    [-nose * 0.78, r * 0.55, r * 0.35],
    [-nose, r * 0.12, r * 0.6],
  ], 0)
  for (const side of [-1, 1]) {
    const x = (v: number) => v * side
    const front = p.wingAt
    mesh.mirrored = side < 0
    mesh.blade(
      [[x(0), front, p.wingZ], [x(0), front - p.chord, p.wingZ]],
      [[x(p.span / 2), front - p.sweep, p.wingZ + 0.035], [x(p.span / 2), front - p.sweep - p.tip, p.wingZ + 0.035]],
      [0, 0, 0.006],
      0.35,
    )
    mesh.blade(
      [[x(0), -nose + 0.15, r * 0.5], [x(0), -nose + 0.04, r * 0.5]],
      [[x(p.span * 0.19), -nose + 0.15 - p.sweep * 0.4, r * 0.7], [x(p.span * 0.19), -nose + 0.09 - p.sweep * 0.4, r * 0.7]],
      [0, 0, 0.005],
      0.35,
    )
    mesh.mirrored = false
    for (const out of p.engines) {
      const y = front - p.sweep * (out / (p.span / 2)) + 0.05
      const z = p.wingZ - (p.spinner ? 0 : r * 0.62)
      mesh.tube(x(out), z, [[y + 0.02, r * 0.1, 0], [y + 0.015, r * 0.5, 0], [y - 0.09, r * 0.46, 0], [y - 0.13, r * 0.12, 0]], 0.7)
    }
  }
  mesh.mirrored = true
  mesh.blade(
    [[0, -nose + 0.2, r * 0.6], [0, -nose + 0.03, r * 0.6]],
    [[0, -nose + 0.05, r + 0.15], [0, -nose - 0.03, r + 0.15]],
    [0.006, 0, 0],
    1,
  )
  return new Float32Array(mesh.data)
}

export function buildStem(): Float32Array {
  const mesh = new Mesh()
  const corner = (i: number, z: number): V => [Math.cos((i / 3) * Math.PI * 2), Math.sin((i / 3) * Math.PI * 2), z]
  for (let i = 0; i < 3; i++) mesh.quad(corner(i, 0), corner(i + 1, 0), corner(i + 1, 1), corner(i, 1), 1)
  return new Float32Array(mesh.data)
}
