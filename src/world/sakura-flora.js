import * as THREE from 'three'
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js'

/**
 * Maxa World's flora — cherry trees and stone lanterns, built in code.
 *
 * The kit trees are boxy little lollipops; the look Maxa World is after is the painted
 * cherry tree of an anime film: a dark, crooked trunk and a heavy, cloud-like canopy. So the
 * canopy is a cluster of soft blobs whose normals all point *away from the canopy's own
 * centre*, not away from each blob. Lit like that, a dozen spheres shade as one fluffy mass
 * with a bright crown and a deep-pink belly — the trick toon-tree artists use — while still
 * costing a single instanced draw call per variant.
 *
 * Every geometry is non-indexed with `position`, `normal`, `uv` and `color`, the shape the
 * vertex-coloured scatter material expects. Sizes are in world units: a crew member is about
 * 1.1 tall, so a grown tree stands four to six.
 */

/** Small seeded RNG (mulberry32), local so this module does not import planet.js back. */
function mulberry(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const BARK = new THREE.Color(0x4a3030)
const BARK_LIT = new THREE.Color(0x6e4a40)
/**
 * Canopy colours per season: underside, body and sunlit crown. Spring is the sakura; summer
 * deep green; autumn's momiji red and ginkgo gold; winter a snow-laden white.
 */
const CANOPY = {
  spring: [0xc8507e, 0xf07fae, 0xffc4dc],
  summer: [0x2f7a3c, 0x4fa64a, 0xa8e070],
  momiji: [0x9c2420, 0xd8432a, 0xffa060],
  ginkgo: [0xc08a18, 0xf0bf2a, 0xffe68a],
  winter: [0xb8c6dc, 0xe4ecf6, 0xffffff],
}
const STONE = new THREE.Color(0x9a978f)
const STONE_DARK = new THREE.Color(0x6d6a64)
const MOSS = new THREE.Color(0x6f8f4a)

/** Paint every vertex of `geo` with `fn(position, normal) → Color`. */
function paint(geo, fn) {
  const pos = geo.attributes.position
  const nor = geo.attributes.normal
  const col = new Float32Array(pos.count * 3)
  const p = new THREE.Vector3()
  const n = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i)
    n.fromBufferAttribute(nor, i)
    const c = fn(p, n)
    col[i * 3] = c.r
    col[i * 3 + 1] = c.g
    col[i * 3 + 2] = c.b
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return geo
}

/** Strip to the four channels the scatter merges on, non-indexed. */
function clean(geo) {
  let g = geo.index ? geo.toNonIndexed() : geo
  for (const name of Object.keys(g.attributes)) {
    if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name)
  }
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2))
  return g
}

/** A tapered, slightly bent limb from `a` to `b`. */
function limb(a, b, r0, r1, rand) {
  const dir = new THREE.Vector3().subVectors(b, a)
  const len = dir.length()
  // Five sides, two rings, no caps: a branch is seen from metres away and mostly hidden in
  // blossom, and every triangle here is paid for hundreds of times over, twice with shadows.
  const geo = new THREE.CylinderGeometry(r1, r0, len, 5, 2, true)
  // Bend the middle ring a little so no branch is ruler-straight.
  const pos = geo.attributes.position
  const kink = new THREE.Vector3((rand() - 0.5) * 0.3, 0, (rand() - 0.5) * 0.3).multiplyScalar(len)
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / len + 0.5 // 0 at the base, 1 at the tip
    const bend = Math.sin(y * Math.PI)
    pos.setX(i, pos.getX(i) + kink.x * bend * 0.5)
    pos.setZ(i, pos.getZ(i) + kink.z * bend * 0.5)
  }
  geo.translate(0, len / 2, 0)
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
  geo.applyQuaternion(q)
  geo.translate(a.x, a.y, a.z)
  geo.computeVertexNormals()
  return paint(clean(geo), (p, n) => BARK.clone().lerp(BARK_LIT, Math.max(0, n.x * 0.5 + n.y * 0.3 + 0.2)))
}

/**
 * One cherry tree. `variant` changes the silhouette — tall and upright, wide and spreading,
 * or a weeping one whose canopy hangs low — and `seed` the details within it.
 */
export function sakuraTree(variant = 0, seed = 1, season = 'spring') {
  const [cDeep, cMid, cLight] = (CANOPY[season] || CANOPY.spring).map((h) => new THREE.Color(h))
  const PINK_DEEP = cDeep
  const PINK = cMid
  const PINK_LIGHT = cLight
  // A winter tree carries less on its branches: smaller, sparser drifts of snow.
  const thin = season === 'winter' ? 0.72 : 1
  const rand = mulberry(seed * 7919 + variant * 104729)
  const shapes = [
    // Fewer, fuller blobs: the same silhouette with far less overdraw — the canopies are the
    // biggest thing the meadow draws, twice over with the shadow pass.
    { height: 2.6, spread: 2.3, crown: 1.7, blobs: 8, droop: 0.15 }, // classic rounded
    { height: 2.2, spread: 3.0, crown: 1.35, blobs: 8, droop: 0.25 }, // wide and spreading
    { height: 3.0, spread: 1.8, crown: 1.9, blobs: 7, droop: 0.05 }, // tall and upright
    { height: 2.4, spread: 2.6, crown: 1.5, blobs: 8, droop: 0.55 }, // low and drooping
  ]
  const s = shapes[variant % shapes.length]
  const parts = []

  // Trunk: two segments with a lean, then three to four main branches out to the canopy.
  const base = new THREE.Vector3(0, -0.2, 0)
  const fork = new THREE.Vector3((rand() - 0.5) * 0.5, s.height * 0.62, (rand() - 0.5) * 0.5)
  parts.push(limb(base, fork, 0.32, 0.22, rand))
  const centre = new THREE.Vector3(fork.x * 1.3, s.height + s.crown * 0.35, fork.z * 1.3)
  const branches = 3 + Math.floor(rand() * 2)
  const blobCentres = []
  for (let i = 0; i < branches; i++) {
    const a = (i / branches) * Math.PI * 2 + rand() * 0.8
    const tip = new THREE.Vector3(
      centre.x + Math.cos(a) * s.spread * 0.6,
      s.height + 0.3 + rand() * s.crown * 0.5,
      centre.z + Math.sin(a) * s.spread * 0.6
    )
    parts.push(limb(fork, tip, 0.18, 0.07, rand))
    blobCentres.push(tip)
  }

  // Canopy: blobs over an ellipsoid shell, bunched round the branch tips so it reads as
  // grown on them, a little denser at the top.
  const blobs = []
  for (let i = 0; i < s.blobs; i++) {
    const near = blobCentres[i % blobCentres.length]
    const a = rand() * Math.PI * 2
    const r = s.spread * (0.15 + rand() * 0.55)
    const p = new THREE.Vector3(
      THREE.MathUtils.lerp(centre.x + Math.cos(a) * r, near.x, 0.4),
      centre.y + (rand() - 0.35) * s.crown * 0.9 - s.droop * (r / s.spread) * s.crown,
      THREE.MathUtils.lerp(centre.z + Math.sin(a) * r, near.z, 0.4)
    )
    const radius = (0.86 + rand() * 0.55) * (s.crown * 0.66) * thin
    // Detail 0 (20 faces) is enough: the one-mass normals below hide the facets, and only
    // the silhouette stays low-poly. Detail 1 was four times the triangles for the same look.
    const geo = new THREE.IcosahedronGeometry(radius, 0)
    // Squash a touch so the canopy is wider than tall, and lumpy rather than spherical.
    geo.scale(1.1, 0.82, 1.1)
    const pos = geo.attributes.position
    for (let k = 0; k < pos.count; k++) {
      const wob = 1 + (Math.sin(pos.getX(k) * 5.1 + seed) * Math.cos(pos.getZ(k) * 4.3 + i)) * 0.08
      pos.setXYZ(k, pos.getX(k) * wob, pos.getY(k) * wob, pos.getZ(k) * wob)
    }
    geo.translate(p.x, p.y, p.z)
    blobs.push(clean(geo))
  }
  const canopy = BufferGeometryUtils.mergeGeometries(blobs, false)
  blobs.forEach((g) => g.dispose())

  // The one-mass normals, and colour from height and facing: deep pink underneath, pale
  // where the sun lands on the crown, with a little speckle so it reads as blossom.
  const pos = canopy.attributes.position
  const nor = canopy.attributes.normal
  const box = new THREE.Box3().setFromBufferAttribute(pos)
  const mid = box.getCenter(new THREE.Vector3())
  mid.y -= (box.max.y - box.min.y) * 0.15
  const v = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).sub(mid).multiply(new THREE.Vector3(1, 1.25, 1)).normalize()
    nor.setXYZ(i, v.x, v.y, v.z)
  }
  paint(canopy, (p, n) => {
    const h = (p.y - box.min.y) / Math.max(0.001, box.max.y - box.min.y)
    const up = THREE.MathUtils.clamp(n.y * 0.6 + h * 0.6, 0, 1)
    const c = PINK_DEEP.clone().lerp(PINK, THREE.MathUtils.smoothstep(up, 0.1, 0.55))
    c.lerp(PINK_LIGHT, THREE.MathUtils.smoothstep(up, 0.62, 0.95))
    const speck = Math.sin(p.x * 13.1 + p.z * 7.7) * Math.sin(p.y * 11.3 + p.x * 3.1)
    if (speck > 0.82) c.lerp(PINK_LIGHT, 0.6)
    else if (speck < -0.86) c.lerp(PINK_DEEP, 0.5)
    return c
  })
  parts.push(canopy)

  const tree = BufferGeometryUtils.mergeGeometries(parts, false)
  parts.forEach((g) => g.dispose())
  tree.computeBoundingBox()
  return tree
}

/** A stone lantern (tōrō): plinth, post, fire box with a warm window, hat and finial. */
export function stoneLantern() {
  const parts = []
  const add = (geo, y, color) => {
    geo.translate(0, y, 0)
    parts.push(paint(clean(geo), (p, n) => color.clone().lerp(STONE_DARK, Math.max(0, -n.y) * 0.6)))
  }
  add(new THREE.CylinderGeometry(0.42, 0.5, 0.2, 6), 0.1, STONE)
  add(new THREE.CylinderGeometry(0.12, 0.16, 0.8, 6), 0.6, STONE)
  add(new THREE.CylinderGeometry(0.32, 0.26, 0.12, 6), 1.06, STONE)
  // The fire box: four stone corners round a warm, glowing core.
  add(new THREE.BoxGeometry(0.34, 0.34, 0.34), 1.29, new THREE.Color(0xffd08a))
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const g = new THREE.BoxGeometry(0.09, 0.38, 0.09)
    g.translate(x * 0.17, 0, z * 0.17)
    add(g, 1.29, STONE)
  }
  add(new THREE.ConeGeometry(0.52, 0.32, 6), 1.62, STONE)
  add(new THREE.SphereGeometry(0.09, 6, 4), 1.84, MOSS)
  const g = BufferGeometryUtils.mergeGeometries(parts, false)
  parts.forEach((p) => p.dispose())
  g.computeBoundingBox()
  return g
}

/** Named generators the scatter recipe can ask for with `proc`. */
export const FLORA = {
  'sakura-0': () => sakuraTree(0, 11),
  'sakura-1': () => sakuraTree(1, 23),
  'sakura-2': () => sakuraTree(2, 37),
  'sakura-3': () => sakuraTree(3, 41),
  'summer-0': () => sakuraTree(0, 11, 'summer'),
  'summer-1': () => sakuraTree(1, 23, 'summer'),
  'summer-2': () => sakuraTree(2, 37, 'summer'),
  'summer-3': () => sakuraTree(3, 41, 'summer'),
  'momiji-0': () => sakuraTree(0, 11, 'momiji'),
  'momiji-1': () => sakuraTree(1, 23, 'momiji'),
  'ginkgo-2': () => sakuraTree(2, 37, 'ginkgo'),
  'momiji-3': () => sakuraTree(3, 41, 'momiji'),
  'winter-0': () => sakuraTree(0, 11, 'winter'),
  'winter-1': () => sakuraTree(1, 23, 'winter'),
  'winter-2': () => sakuraTree(2, 37, 'winter'),
  'winter-3': () => sakuraTree(3, 41, 'winter'),
  lantern: () => stoneLantern(),
}
