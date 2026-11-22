import * as THREE from 'three'
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js'
import { terrainHeight, mulberry } from './planet.js'
import { createTownMesh } from './buildings.js'
import { sakuraTree, stoneLantern } from './sakura-flora.js'
import { StreetLife } from './street-life.js'

/**
 * The town round the office.
 *
 * Laid out from how far the office reaches, outward: the ring street (with telegraph poles
 * and their sagging wires), then two rows of houses — low machiya close in, taller ones
 * behind — and, round the compass:
 *
 *   right of the usual view   a river with stone embankments, red footbridges, willows, lanterns
 *   left                      a covered shōtengai over the street: arches, lantern strings, shops
 *   ahead, before the peak    a shrine hill climbed by a tunnel of red torii
 *   behind                    Tokyo's towers and a red-and-white TV tower on the horizon
 *
 * plus passers-by, cyclists and little cars on the street (street-life.js). Everything static
 * is merged by material, so the whole town is a handful of draw calls.
 *
 * Angles here are the usual atan2(z, x); the default camera looks toward −x, −z.
 */

const ROAD_WIDTH = 4.2
const POLE_STEP = 11
const RIVER_WIDTH = 5
const RIVER_ANGLE = -Math.PI / 4 // to the right of the default view
const ARCADE_ANGLE = (3 * Math.PI) / 4 // to the left
const ARCADE_SPAN = 0.85
/** Where the arcade's arches spring from: low enough to walk under and still see. */
const ARCADE_HEIGHT = 3.3
const HILL_ANGLE = (-3 * Math.PI) / 4 // straight ahead, under the peak
const SKYLINE_ANGLE = Math.PI / 4 // behind the default camera

/** Vertex-coloured geometry helper: paint, then strip to the channels the merge needs. */
function painted(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k)
  if (!g.attributes.normal) g.computeVertexNormals()
  const c = new THREE.Color(hex)
  const col = new Float32Array(g.attributes.position.count * 3)
  for (let i = 0; i < col.length; i += 3) c.toArray(col, i)
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g
}

const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b))

/** A flat ring following the ground, lifted just clear of it. `arc` limits it to [from, to]. */
function groundRing(planet, r0, r1, segments, hex, lift = 0.07, dash = null, arc = null) {
  const pos = []
  const from = arc ? arc[0] : 0
  const span = arc ? arc[1] - arc[0] : Math.PI * 2
  const step = span / segments
  const y = (x, z) => terrainHeight(x, z, planet) + lift
  for (let i = 0; i < segments; i++) {
    if (dash && i % dash[1] >= dash[0]) continue
    const a0 = from + i * step
    const a1 = from + (i + 1) * step
    const p = [
      [Math.cos(a0) * r0, Math.sin(a0) * r0],
      [Math.cos(a0) * r1, Math.sin(a0) * r1],
      [Math.cos(a1) * r1, Math.sin(a1) * r1],
      [Math.cos(a1) * r0, Math.sin(a1) * r0],
    ].map(([x, z]) => [x, y(x, z), z])
    pos.push(...p[0], ...p[2], ...p[1], ...p[0], ...p[3], ...p[2])
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return painted(g, hex)
}

/** A strip along a straight line: `along` is the line's direction, `off` its distance from 0. */
function strip(planet, along, normal, off, halfLen, w0, w1, hex, lift, segs = 90) {
  const pos = []
  const at = (t, w) => {
    const x = along.x * t + normal.x * (off + w)
    const z = along.z * t + normal.z * (off + w)
    return [x, terrainHeight(x, z, planet) + lift, z]
  }
  for (let i = 0; i < segs; i++) {
    const t0 = -halfLen + (2 * halfLen * i) / segs
    const t1 = -halfLen + (2 * halfLen * (i + 1)) / segs
    const a = at(t0, w0)
    const b = at(t0, w1)
    const c = at(t1, w1)
    const d = at(t1, w0)
    pos.push(...a, ...c, ...b, ...a, ...d, ...c)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return painted(g, hex)
}

/** A vertical wall along the same line, from `bottom` to `top` relative to the ground. */
function bankWall(planet, along, normal, off, halfLen, bottom, top, hex, segs = 90) {
  const pos = []
  const at = (t, lift) => {
    const x = along.x * t + normal.x * off
    const z = along.z * t + normal.z * off
    return [x, terrainHeight(x, z, planet) + lift, z]
  }
  for (let i = 0; i < segs; i++) {
    const t0 = -halfLen + (2 * halfLen * i) / segs
    const t1 = -halfLen + (2 * halfLen * (i + 1)) / segs
    const a = at(t0, bottom)
    const b = at(t0, top)
    const c = at(t1, top)
    const d = at(t1, bottom)
    pos.push(...a, ...b, ...c, ...a, ...c, ...d, ...a, ...c, ...b, ...a, ...d, ...c)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return painted(g, hex)
}

/** Concrete pole, crossarm, insulators, and sometimes a transformer drum. */
function pole(x, z, y, facing, rand) {
  const h = 6.2
  const parts = []
  parts.push(painted(new THREE.CylinderGeometry(0.11, 0.15, h, 7).translate(0, h / 2, 0), 0x9c9890))
  parts.push(painted(new THREE.BoxGeometry(1.7, 0.1, 0.12).translate(0, h - 0.5, 0), 0x6d6a64))
  for (const ox of [-0.75, 0, 0.75]) parts.push(painted(new THREE.CylinderGeometry(0.05, 0.05, 0.14, 5).translate(ox, h - 0.38, 0), 0xe8e4dc))
  if (rand() < 0.35) parts.push(painted(new THREE.CylinderGeometry(0.26, 0.26, 0.6, 9).translate(0.32, h - 1.6, 0), 0x8a8f96))
  if (rand() < 0.3) parts.push(painted(new THREE.BoxGeometry(0.3, 0.9, 0.05).translate(0, 2.4, 0.13), 0xf2e6b0))
  const g = BufferGeometryUtils.mergeGeometries(parts, false)
  parts.forEach((p) => p.dispose())
  g.rotateY(facing)
  g.translate(x, y, z)
  return g
}

/** A wire hanging between two points, sagging in the middle like a real one. */
function wire(a, b, sag) {
  const pts = []
  for (let i = 0; i <= 10; i++) {
    const t = i / 10
    const p = new THREE.Vector3().lerpVectors(a, b, t)
    p.y -= Math.sin(t * Math.PI) * sag
    pts.push(p)
  }
  return painted(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.022, 3, false), 0x2a2a30)
}

/** A red arched footbridge of length `len` along +x, centred on the origin. */
function footBridge(len, width = 1.6) {
  const parts = []
  const n = 12
  const rise = 0.75
  const y = (t) => Math.sin(t * Math.PI) * rise
  for (let i = 0; i < n; i++) {
    const t0 = i / n
    const t1 = (i + 1) / n
    const x0 = -len / 2 + t0 * len
    const x1 = -len / 2 + t1 * len
    const y0 = y(t0)
    const y1 = y(t1)
    const seg = new THREE.BoxGeometry(Math.hypot(x1 - x0, y1 - y0) + 0.02, 0.12, width)
    seg.rotateZ(Math.atan2(y1 - y0, x1 - x0))
    seg.translate((x0 + x1) / 2, (y0 + y1) / 2 + 0.25, 0)
    parts.push(painted(seg, 0x8a5a3a))
    for (const s of [-1, 1]) {
      const rail = new THREE.BoxGeometry(Math.hypot(x1 - x0, y1 - y0) + 0.02, 0.08, 0.08)
      rail.rotateZ(Math.atan2(y1 - y0, x1 - x0))
      rail.translate((x0 + x1) / 2, (y0 + y1) / 2 + 0.95, (s * width) / 2)
      parts.push(painted(rail, 0xc0392b))
      if (i % 2 === 0) parts.push(painted(new THREE.BoxGeometry(0.09, 0.75, 0.09).translate(x0, y0 + 0.62, (s * width) / 2), 0xc0392b))
    }
  }
  for (const s of [-1, 1]) for (const e of [-1, 1]) parts.push(painted(new THREE.BoxGeometry(0.14, 1.1, 0.14).translate((e * len) / 2, 0.55, (s * width) / 2), 0xc0392b))
  const g = BufferGeometryUtils.mergeGeometries(parts, false)
  parts.forEach((p) => p.dispose())
  return g
}

/** One red torii, its posts `w` apart, standing on y = 0, facing ±z. */
function torii(w = 1.6, h = 2.3) {
  const parts = []
  for (const s of [-1, 1]) parts.push(painted(new THREE.CylinderGeometry(0.09, 0.1, h, 8).translate((s * w) / 2, h / 2, 0), 0xd83a24))
  parts.push(painted(new THREE.BoxGeometry(w + 0.35, 0.12, 0.16).translate(0, h * 0.8, 0), 0xd83a24))
  parts.push(painted(new THREE.BoxGeometry(w + 0.8, 0.16, 0.24).translate(0, h, 0), 0x1c1a1e))
  return BufferGeometryUtils.mergeGeometries(parts, false)
}

/**
 * Build the town for a colony reaching `extent` metres from the middle. Returns the group,
 * the circles the scatter must keep clear of, `blocks(x, z)` for the meadow grass, the street
 * radius for the stroll, and `update(dt, elapsed, night)` for what moves.
 */
export function buildTown(planet, extent, avoid = []) {
  // The first thing to avoid is the house's gate; the avenue runs up to it from the street.
  const gate = avoid[0] || null
  const group = new THREE.Group()
  group.name = 'town'
  const clear = []
  const rand = mulberry(9001)
  const lambert = () => new THREE.MeshLambertMaterial({ vertexColors: true })

  const r0 = extent + 1.5
  const r1 = r0 + ROAD_WIDTH
  const mid = (r0 + r1) / 2
  const segs = Math.max(96, Math.round((Math.PI * 2 * r1) / 1.2))

  // ── the street ──────────────────────────────────────────────────────────────────────
  const street = [
    groundRing(planet, r0, r1, segs, 0x55555e),
    groundRing(planet, r0 - 0.35, r0, segs, 0xc8c2b6, 0.09),
    groundRing(planet, r1, r1 + 0.35, segs, 0xc8c2b6, 0.09),
    groundRing(planet, r1 + 0.35, r1 + 1.6, segs, 0xb8b0a2, 0.075), // the pavement
    groundRing(planet, mid - 0.07, mid + 0.07, segs, 0xf4f2ea, 0.085, [2, 4]),
  ]
  for (let a = 0; a < Math.PI * 2; a += 3.2 / mid) clear.push({ x: Math.cos(a) * mid, z: Math.sin(a) * mid, r: ROAD_WIDTH * 0.95 })

  // Telegraph poles on the inside kerb, wires strung from crossarm to crossarm.
  const poleParts = []
  const poleR = r0 - 0.8
  const count = Math.max(8, Math.round((Math.PI * 2 * poleR) / POLE_STEP))
  const tops = []
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2
    const x = Math.cos(a) * poleR
    const z = Math.sin(a) * poleR
    const y = terrainHeight(x, z, planet)
    poleParts.push(pole(x, z, y, -a, rand))
    tops.push([-0.75, 0, 0.75].map((o) => new THREE.Vector3(x, y + 6.2 - 0.32, z).addScaledVector(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), o)))
  }
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) poleParts.push(wire(tops[i][k], tops[(i + 1) % count][k], 0.45 + k * 0.12))
  }

  // ── the river ───────────────────────────────────────────────────────────────────────
  const normal = new THREE.Vector3(Math.cos(RIVER_ANGLE), 0, Math.sin(RIVER_ANGLE))
  const along = new THREE.Vector3(-normal.z, 0, normal.x)
  const riverOff = r1 + 1.6 + 2.5 + RIVER_WIDTH / 2
  const riverHalf = 170
  const inRiver = (x, z, pad = 0) => Math.abs(x * normal.x + z * normal.z - riverOff) < RIVER_WIDTH / 2 + pad
  const riverParts = [
    // The water sits just over the meadow (the ground is not carved), between raised banks.
    strip(planet, along, normal, riverOff, riverHalf, -RIVER_WIDTH / 2, RIVER_WIDTH / 2, 0x3f8aa3, 0.06),
  ]
  const bank = []
  for (const s of [-1, 1]) {
    const edge = riverOff + (s * RIVER_WIDTH) / 2
    bank.push(bankWall(planet, along, normal, edge, riverHalf, -0.05, 0.32, 0x958f84))
    bank.push(strip(planet, along, normal, edge, riverHalf, s < 0 ? -0.5 : 0, s < 0 ? 0 : 0.5, 0xb9b2a4, 0.33))
  }
  for (let t = -riverHalf; t <= riverHalf; t += 4) {
    clear.push({ x: along.x * t + normal.x * riverOff, z: along.z * t + normal.z * riverOff, r: RIVER_WIDTH / 2 + 2.2 })
  }
  // Red footbridges, willows on both banks, stone lanterns on the far one.
  const bridges = []
  for (const t of [-38, -6, 30]) {
    const g = footBridge(RIVER_WIDTH + 1.6)
    g.rotateY(-Math.atan2(normal.z, normal.x))
    const x = along.x * t + normal.x * riverOff
    const z = along.z * t + normal.z * riverOff
    g.translate(x, terrainHeight(x, z, planet) + 0.3, z)
    bridges.push(g)
  }
  const willowBase = sakuraTree(3, 77, 'summer')
  const lanternBase = stoneLantern()
  const flora = []
  for (let t = -120; t <= 120; t += 9) {
    for (const s of [-1, 1]) {
      const off = riverOff + s * (RIVER_WIDTH / 2 + 1.4)
      const x = along.x * (t + s * 3) + normal.x * off
      const z = along.z * (t + s * 3) + normal.z * off
      if (Math.hypot(x, z) < r1 + 2) continue
      const tree = (s > 0 ? willowBase : lanternBase).clone()
      const sc = s > 0 ? 0.9 + rand() * 0.2 : 1
      tree.scale(sc, sc, sc)
      tree.rotateY(rand() * 6.28)
      tree.translate(x, terrainHeight(x, z, planet) - 0.05, z)
      flora.push(tree)
    }
  }

  // ── houses: two rows, low in front, taller behind ───────────────────────────────────
  const items = []
  const rowA = r1 + 7
  const rowB = rowA + 11
  const low = ['machiya', 'kura', 'shop', 'teahouse', 'yatai', 'machiya', 'shop']
  const tall = ['pagoda', 'machiya', 'school', 'office', 'shrine', 'kura', 'machiya']
  const placeRow = (radius, step, kinds, scale, jitter) => {
    const n = Math.max(10, Math.round((Math.PI * 2 * radius) / step))
    for (let i = 0; i < n; i++) {
      if (rand() < 0.12) continue // a lane now and then
      const a = (i / n) * Math.PI * 2 + (radius === rowB ? Math.PI / n : 0)
      if (Math.abs(angleDiff(a, ARCADE_ANGLE)) < ARCADE_SPAN / 2 + 0.04 && radius === rowA) continue
      if (Math.abs(angleDiff(a, HILL_ANGLE)) < 0.22 && radius === rowB) continue
      const r = radius + (rand() - 0.5) * jitter
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      if (inRiver(x, z, 4.5)) continue
      if (avoid.some((p) => Math.hypot(x - p.x, z - p.z) < p.r)) continue
      const y = Math.min(...[[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].map(([dx, dz]) => terrainHeight(x + dx, z + dz, planet))) - 0.15
      const seed = Math.floor(rand() * 1e9)
      items.push({ kind: kinds[seed % kinds.length], x, y, z, ry: Math.atan2(-x, -z), s: scale[0] + rand() * scale[1], seed })
      clear.push({ x, z, r: 5.5 })
    }
  }
  placeRow(rowA, 9.5, low, [2.7, 0.4], 1.2)
  placeRow(rowB, 10.5, tall, [3.3, 0.6], 2.4)

  // ── the shōtengai: a covered shopping street over one stretch of the ring ───────────
  const arcFrom = ARCADE_ANGLE - ARCADE_SPAN / 2
  const arcTo = ARCADE_ANGLE + ARCADE_SPAN / 2
  const arcade = []
  const lanterns = []
  for (let a = arcFrom; a <= arcTo + 1e-6; a += 3.2 / mid) {
    // An arch over the street every few metres: two posts and a curved rib.
    const pts = []
    for (let k = 0; k <= 8; k++) {
      const t = k / 8
      const r = r0 - 1.3 + t * (r1 + 1.6 - r0 + 1.3)
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      pts.push(new THREE.Vector3(x, terrainHeight(x, z, planet) + ARCADE_HEIGHT + Math.sin(t * Math.PI) * 0.9, z))
    }
    arcade.push(painted(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.08, 4, false), 0xe8e4dc))
    for (const r of [r0 - 1.3, r1 + 1.6]) {
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      arcade.push(painted(new THREE.CylinderGeometry(0.09, 0.09, ARCADE_HEIGHT, 6).translate(x, terrainHeight(x, z, planet) + ARCADE_HEIGHT / 2, z), 0xd8d4cc))
    }
  }
  // The translucent roof between the arches, and lantern strings down both sides.
  const roofGeo = groundRing(planet, r0 - 1.3, r1 + 1.6, Math.round((arcTo - arcFrom) * mid), 0xffffff, ARCADE_HEIGHT + 1.0, null, [arcFrom, arcTo])
  for (const r of [r0 + 0.8, r1 - 0.8]) {
    for (let a = arcFrom; a <= arcTo; a += 1.6 / mid) {
      const x = Math.cos(a) * r
      const z = Math.sin(a) * r
      const g = new THREE.SphereGeometry(0.22, 8, 6)
      g.scale(1, 1.3, 1)
      g.translate(x, terrainHeight(x, z, planet) + ARCADE_HEIGHT - 0.45 + Math.sin(a * 37) * 0.1, z)
      lanterns.push(painted(g, Math.floor(a * 97) % 3 === 0 ? 0xffffff : 0xff5a4a))
    }
  }
  // Shops close against the outer pavement, fronts to the street, all the way along.
  const arcN = Math.round(((arcTo - arcFrom) * (r1 + 5)) / 5.5)
  for (let i = 0; i <= arcN; i++) {
    const a = arcFrom + (i / arcN) * (arcTo - arcFrom)
    const r = r1 + 5
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    if (inRiver(x, z, 4)) continue
    const seed = Math.floor(rand() * 1e9)
    items.push({ kind: ['shop', 'yatai', 'shop', 'machiya'][seed % 4], x, y: terrainHeight(x, z, planet) - 0.1, z, ry: Math.atan2(-x, -z), s: 2.4, seed })
    clear.push({ x, z, r: 3.5 })
  }

  // ── the shrine hill, climbed by a tunnel of torii ───────────────────────────────────
  const hill = []
  const hillR = 15
  const hillD = rowB + 20
  const hx = Math.cos(HILL_ANGLE) * hillD
  const hz = Math.sin(HILL_ANGLE) * hillD
  const hillH = 6.5
  const hillGeo = new THREE.CircleGeometry(hillR, 40, 0, Math.PI * 2)
  hillGeo.rotateX(-Math.PI / 2)
  {
    const p = hillGeo.attributes.position
    for (let i = 0; i < p.count; i++) {
      const d = Math.hypot(p.getX(i), p.getZ(i)) / hillR
      p.setY(i, hillH * (0.5 + 0.5 * Math.cos(Math.min(1, d) * Math.PI)) - 0.4)
    }
  }
  hillGeo.translate(hx, terrainHeight(hx, hz, planet), hz)
  {
    // Shaded by height — darker woodland at the foot, lighter at the crown — so the hill
    // stands out from the meadow instead of dissolving into it.
    const low = new THREE.Color(planet.ground?.low ?? 0x4f9a4e).multiplyScalar(0.72)
    const high = new THREE.Color(planet.ground?.high ?? 0x9fd46a)
    const p = hillGeo.attributes.position
    const g = hillGeo.index ? hillGeo.toNonIndexed() : hillGeo
    g.computeVertexNormals()
    const col = new Float32Array(g.attributes.position.count * 3)
    const c = new THREE.Color()
    for (let i = 0; i < g.attributes.position.count; i++) {
      const t = THREE.MathUtils.clamp((g.attributes.position.getY(i) - terrainHeight(hx, hz, planet) + 0.4) / hillH, 0, 1)
      c.copy(low).lerp(high, t * 0.85).toArray(col, i * 3)
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k)
    hill.push(g)
    void p
  }
  const toCentre = new THREE.Vector3(-hx, 0, -hz).normalize()
  const baseY = terrainHeight(hx, hz, planet)
  const heightAt = (d) => hillH * (0.5 + 0.5 * Math.cos(Math.min(1, d / hillR) * Math.PI)) - 0.4
  for (let d = hillR - 0.5; d > 2.2; d -= 0.9) {
    // Stone steps, and a red torii over every other one.
    const x = hx + toCentre.x * d
    const z = hz + toCentre.z * d
    const y = baseY + heightAt(d)
    const step = new THREE.BoxGeometry(2.2, 0.25, 1.0)
    step.rotateY(-Math.atan2(toCentre.z, toCentre.x) + Math.PI / 2)
    step.translate(x, y - 0.05, z)
    hill.push(painted(step, 0xb0a896))
    {
      // A torii over every step: the tunnel of Fushimi Inari.
      const t = torii(1.9, 2.4)
      t.rotateY(-Math.atan2(toCentre.z, toCentre.x) + Math.PI / 2)
      t.translate(x, y, z)
      hill.push(t)
    }
  }
  items.push({ kind: 'shrine', x: hx, y: baseY + hillH - 0.5, z: hz, ry: Math.atan2(toCentre.x, toCentre.z), s: 3.2, seed: 7 })
  items.push({ kind: 'pagoda', x: hx - toCentre.z * 6, y: baseY + heightAt(6) - 0.3, z: hz + toCentre.x * 6, ry: Math.atan2(toCentre.x, toCentre.z), s: 3.6, seed: 8 })
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2
    const x = hx + Math.cos(a) * 9
    const z = hz + Math.sin(a) * 9
    if (Math.hypot(x - (hx + toCentre.x * 9), z - (hz + toCentre.z * 9)) < 3) continue
    const t = sakuraTree(k % 4, 300 + k, planet.id === 'aki' ? 'momiji' : planet.id === 'natsu' ? 'summer' : planet.id === 'fuyu' ? 'winter' : 'spring')
    t.translate(x, baseY + heightAt(9) - 0.1, z)
    flora.push(t)
  }
  clear.push({ x: hx, z: hz, r: hillR + 1 })

  // A waterfall down the hill's side, into a little pool at its foot.
  {
    const side = new THREE.Vector3(-toCentre.z, 0, toCentre.x)
    const fx = hx + side.x * 8.5
    const fz = hz + side.z * 8.5
    const top = baseY + heightAt(5.5)
    const foot = terrainHeight(fx, fz, planet)
    const fall = new THREE.PlaneGeometry(1.4, top - foot + 0.4)
    fall.rotateY(-Math.atan2(side.z, side.x) + Math.PI / 2)
    fall.translate(hx + side.x * 6.2, (top + foot) / 2, hz + side.z * 6.2)
    riverParts.push(painted(fall, 0x8fd0e8))
    const pool = new THREE.CircleGeometry(2.2, 24)
    pool.rotateX(-Math.PI / 2)
    pool.translate(fx, foot + 0.08, fz)
    riverParts.push(painted(pool, 0x3f8aa3))
    const foam = new THREE.TorusGeometry(1.0, 0.18, 5, 16)
    foam.rotateX(Math.PI / 2)
    foam.translate(hx + side.x * 6.9, foot + 0.12, hz + side.z * 6.9)
    hill.push(painted(foam, 0xf4fbff))
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2
      hill.push(painted(new THREE.DodecahedronGeometry(0.45 + (k % 2) * 0.2, 0).translate(fx + Math.cos(a) * 2.4, foot + 0.15, fz + Math.sin(a) * 2.4), 0x8a857c))
    }
    clear.push({ x: fx, z: fz, r: 3.5 })
  }

  // ── the avenue: a path of torii from the street to the house's gate, ponds either side ─
  if (gate) {
    const dir = new THREE.Vector3(gate.x, 0, gate.z).normalize()
    const side = new THREE.Vector3(-dir.z, 0, dir.x)
    const from = Math.hypot(gate.x, gate.z) + 4.6
    const to = r0 - 0.6
    if (to - from > 3) {
      for (let d = from; d < to; d += 0.9) {
        const x = dir.x * d
        const z = dir.z * d
        const slab = new THREE.BoxGeometry(2.2, 0.08, 0.86)
        slab.rotateY(-Math.atan2(dir.z, dir.x) + Math.PI / 2)
        slab.translate(x, terrainHeight(x, z, planet) + 0.05, z)
        hill.push(painted(slab, 0xcfc6b5))
      }
      for (let d = from + 0.8; d < to - 0.5; d += 2.2) {
        const x = dir.x * d
        const z = dir.z * d
        const t = torii(2.0, 2.5)
        t.rotateY(-Math.atan2(dir.z, dir.x) + Math.PI / 2)
        t.translate(x, terrainHeight(x, z, planet), z)
        hill.push(t)
      }
      // Ponds either side, each with a little red bridge and lanterns at the path's edge.
      const midD = (from + to) / 2
      for (const s of [-1, 1]) {
        const px = dir.x * midD + side.x * s * 3.6
        const pz = dir.z * midD + side.z * s * 3.6
        const pond = new THREE.CircleGeometry(2.0, 28)
        pond.rotateX(-Math.PI / 2)
        pond.scale(1, 1, 1.5)
        pond.rotateY(-Math.atan2(dir.z, dir.x))
        pond.translate(px, terrainHeight(px, pz, planet) + 0.07, pz)
        riverParts.push(painted(pond, 0x3f8aa3))
        const rim = new THREE.TorusGeometry(2.0, 0.12, 5, 28)
        rim.rotateX(Math.PI / 2)
        rim.scale(1, 1, 1.5)
        rim.rotateY(-Math.atan2(dir.z, dir.x))
        rim.translate(px, terrainHeight(px, pz, planet) + 0.1, pz)
        hill.push(painted(rim, 0x8e887c))
        const lx = dir.x * (midD - 2.5) + side.x * s * 1.6
        const lz = dir.z * (midD - 2.5) + side.z * s * 1.6
        const l = lanternBase.clone()
        l.translate(lx, terrainHeight(lx, lz, planet), lz)
        flora.push(l)
        clear.push({ x: px, z: pz, r: 3.2 })
      }
      for (let d = from; d < to; d += 3) clear.push({ x: dir.x * d, z: dir.z * d, r: 2.2 })
    }
  }

  // ── the skyline: Tokyo's towers on the horizon behind the usual view ────────────────
  for (let i = 0; i < 26; i++) {
    const a = SKYLINE_ANGLE + (rand() - 0.5) * 2.4
    const r = rowB + 45 + rand() * 40
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    if (inRiver(x, z, 6)) continue
    items.push({ kind: 'tower', x, y: terrainHeight(x, z, planet) - 0.3, z, ry: rand() * 6.28, s: 4.5 + rand() * 2.5, seed: Math.floor(rand() * 1e9) })
    clear.push({ x, z, r: 9 })
  }
  {
    const r = rowB + 70
    const x = Math.cos(SKYLINE_ANGLE + 0.25) * r
    const z = Math.sin(SKYLINE_ANGLE + 0.25) * r
    items.push({ kind: 'tvTower', x, y: terrainHeight(x, z, planet), z, ry: 0, s: 5.2, seed: 1 })
    clear.push({ x, z, r: 10 })
  }

  // ── assemble, one mesh per material ─────────────────────────────────────────────────
  const merge = (list) => {
    const g = BufferGeometryUtils.mergeGeometries(list.map((x) => (x.index ? x.toNonIndexed() : x)), false)
    list.forEach((x) => x.dispose())
    return g
  }
  // The town is drawn without casting shadows: the shadow camera only covers the few dozen
  // metres round what you are looking at — the office — so the town's own shadows almost
  // never land in frame, while every one of its triangles still went through the shadow pass.
  const add = (geo, material, { receive = true } = {}) => {
    const m = new THREE.Mesh(geo, material)
    m.castShadow = false
    m.receiveShadow = receive
    group.add(m)
    return m
  }
  // Street, poles and wires, banks, bridges, arcade, hill and riverside trees: all matte and
  // vertex-coloured, so all ONE draw — the town costs a handful of draws, not a dozen.
  add(merge([...street, ...poleParts, ...bank, ...bridges, ...arcade, ...hill, ...flora.map((g) => painted2(g))]), lambert())
  add(merge(riverParts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.2 }), { cast: false })
  const lanternMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: true })
  add(merge(lanterns), lanternMat, { cast: false, receive: false })
  const roof = add(roofGeo, new THREE.MeshStandardMaterial({ color: 0xfff6ec, transparent: true, opacity: 0.35, roughness: 0.4, side: THREE.DoubleSide, depthWrite: false }), { cast: false, receive: false })
  roof.renderOrder = 2
  const houses = createTownMesh(items)
  if (houses) {
    houses.castShadow = false
    group.add(houses)
  }
  willowBase.dispose()
  lanternBase.dispose()

  // ── what moves ──────────────────────────────────────────────────────────────────────
  const life = new StreetLife(planet, { r0, r1, mid, arcFrom, arcTo })
  group.add(life.group)

  const streetHalf = ROAD_WIDTH / 2 + 1.7
  return {
    group,
    clear,
    outer: rowB + 6,
    street: mid,
    streetHalf,
    /** Ground the meadow grass must leave bare: the street, its pavement and the river. */
    blocks: (x, z) => Math.abs(Math.hypot(x, z) - (mid + 0.6)) < streetHalf || inRiver(x, z, 0.8) || Math.hypot(x - hx, z - hz) < hillR,
    update(dt, elapsed, night) {
      life.update(dt, elapsed)
      // The shōtengai's lanterns glow brighter as it gets dark.
      const k = 0.8 + night * 1.6
      lanternMat.color.setRGB(k, k, k)
    },
    dispose() {
      life.dispose()
    },
  }
}

/** Flora geometry carries uv as well; the town's lambert merge wants position/normal/color. */
function painted2(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k)
  return g
}
