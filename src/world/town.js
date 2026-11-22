import * as THREE from 'three'
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js'
import { terrainHeight, mulberry } from './planet.js'
import { createTownMesh, TOWN_KINDS } from './buildings.js'

/**
 * The town round the office: a ring street with a dashed centre line, telegraph poles along
 * it with their sagging wires — the most Japanese thing in any anime street — and a ring of
 * machiya, pagodas, shrines and shops beyond, facing in.
 *
 * Laid out from how far the office actually reaches, so a colony with one department has a
 * cosy street round it and one with ten has a bigger town. Three draw calls in all: the
 * street, the poles and wires, and the houses.
 */

const ROAD_WIDTH = 4.2
const POLE_STEP = 11
const HOUSE_STEP = 10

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

/** A flat ring following the ground, lifted just clear of it. */
function groundRing(planet, r0, r1, segments, hex, lift = 0.07, dash = null) {
  const pos = []
  const step = (Math.PI * 2) / segments
  const y = (x, z) => terrainHeight(x, z, planet) + lift
  for (let i = 0; i < segments; i++) {
    if (dash && i % dash[1] >= dash[0]) continue
    const a0 = i * step
    const a1 = (i + 1) * step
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
  const curve = new THREE.CatmullRomCurve3(pts)
  return painted(new THREE.TubeGeometry(curve, 10, 0.022, 3, false), 0x2a2a30)
}

/**
 * Build the town for a colony reaching `extent` metres from the middle. Returns the group
 * and the circles the scatter must keep clear of (street and houses).
 */
export function buildTown(planet, extent, avoid = []) {
  const group = new THREE.Group()
  group.name = 'town'
  const clear = []
  const rand = mulberry(9001)

  const r0 = extent + 1.5
  const r1 = r0 + ROAD_WIDTH
  const mid = (r0 + r1) / 2
  const segs = Math.max(96, Math.round((Math.PI * 2 * r1) / 1.2))

  // The street: asphalt, a pale kerb on each side, a dashed white centre line.
  const street = [
    groundRing(planet, r0, r1, segs, 0x55555e),
    groundRing(planet, r0 - 0.35, r0, segs, 0xc8c2b6, 0.09),
    groundRing(planet, r1, r1 + 0.35, segs, 0xc8c2b6, 0.09),
    groundRing(planet, mid - 0.07, mid + 0.07, segs, 0xf4f2ea, 0.085, [2, 4]),
  ]
  const streetGeo = BufferGeometryUtils.mergeGeometries(street, false)
  street.forEach((g) => g.dispose())
  const streetMesh = new THREE.Mesh(streetGeo, new THREE.MeshLambertMaterial({ vertexColors: true }))
  streetMesh.receiveShadow = true
  group.add(streetMesh)
  for (let a = 0; a < Math.PI * 2; a += 3.2 / mid) clear.push({ x: Math.cos(a) * mid, z: Math.sin(a) * mid, r: ROAD_WIDTH * 0.85 })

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
    const facing = -a // crossarm across the street, wires running along it
    poleParts.push(pole(x, z, y, facing, rand))
    const along = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a))
    tops.push([-0.75, 0, 0.75].map((o) => new THREE.Vector3(x, y + 6.2 - 0.32, z).addScaledVector(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), o)))
    void along
  }
  for (let i = 0; i < count; i++) {
    const a = tops[i]
    const b = tops[(i + 1) % count]
    for (let k = 0; k < 3; k++) poleParts.push(wire(a[k], b[k], 0.45 + k * 0.12))
  }
  const poleGeo = BufferGeometryUtils.mergeGeometries(poleParts, false)
  poleParts.forEach((g) => g.dispose())
  const poleMesh = new THREE.Mesh(poleGeo, new THREE.MeshLambertMaterial({ vertexColors: true }))
  poleMesh.castShadow = true
  group.add(poleMesh)

  // Houses on the far side of the street, fronts to the office.
  const houseR = r1 + 6.5
  const kinds = Object.keys(TOWN_KINDS)
  const n = Math.max(10, Math.round((Math.PI * 2 * houseR) / HOUSE_STEP))
  const items = []
  for (let i = 0; i < n; i++) {
    if (rand() < 0.14) continue // a gap now and then: a lane, a garden, a view
    const a = (i / n) * Math.PI * 2 + (rand() - 0.5) * 0.04
    const r = houseR + (rand() - 0.5) * 1.6
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    if (avoid.some((p) => Math.hypot(x - p.x, z - p.z) < p.r)) continue
    const y = Math.min(
      terrainHeight(x, z, planet),
      terrainHeight(x + 1.5, z, planet),
      terrainHeight(x - 1.5, z, planet),
      terrainHeight(x, z + 1.5, planet),
      terrainHeight(x, z - 1.5, planet)
    ) - 0.15
    const seed = Math.floor(rand() * 1e9)
    items.push({ kind: kinds[seed % kinds.length], x, y, z, ry: Math.atan2(-x, -z), s: 2.9 + rand() * 0.5, seed })
    clear.push({ x, z, r: 5 })
  }
  const houses = createTownMesh(items)
  if (houses) group.add(houses)

  return { group, clear, outer: houseR + 5, street: mid, streetHalf: ROAD_WIDTH / 2 + 0.5 }
}
