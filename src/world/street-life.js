import * as THREE from 'three'
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js'
import { terrainHeight, mulberry } from './planet.js'

/**
 * What moves in the town: little kei cars and taxis going round the ring street in two
 * lanes, and townsfolk — chibi passers-by and a few cyclists — on the pavement and under
 * the shōtengai's arches.
 *
 * All of it is ONE BatchedMesh: every car, every passer-by, every leg and every bicycle is an
 * instance of a small baked-colour geometry, so the whole street is a single draw call — on
 * an integrated GPU the number of draws matters more than the triangles in them. Each frame
 * only writes matrices. Nobody here is an agent: they are scenery that walks.
 */

const CAR_COLOURS = [0xf4f1ea, 0xf2c94c, 0x6fb0e0, 0xe86a5a, 0x9ad08a, 0x2f2f36, 0xf08ab0, 0xfafafa]
const OUTFITS = [0xe8738f, 0x5f8fd8, 0x4fa37a, 0xf0b84a, 0x8a6fd1, 0xf08a5d, 0x3fa8b8, 0x2f3f66, 0xf4f1ea, 0xc9524f]
const SKIN = [0xffe3d0, 0xf8d5bd, 0xf1c6a5, 0xe6b28c]
const HAIR = [0x1d1a22, 0x2f2018, 0x5a3420, 0xd8b26a, 0xe8a0b8, 0x3a2a4a]
/** How many distinct-looking townsfolk there are; the crowd is dealt from these. */
const FOLK_LOOKS = 14
/** Samples round a ring for the ground-height tables — about one every 30 cm. */
const RING_STEPS = 1024

function painted(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k)
  const c = new THREE.Color(hex)
  const col = new Float32Array(g.attributes.position.count * 3)
  for (let i = 0; i < col.length; i += 3) c.toArray(col, i)
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g
}
const merge = (parts) => {
  const g = BufferGeometryUtils.mergeGeometries(parts, false)
  parts.forEach((p) => p.dispose())
  return g
}

/** A kei car of the given colour pointing along +x. */
function carGeometry(hex) {
  const parts = [
    painted(new THREE.BoxGeometry(2.1, 0.62, 1.15).translate(0, 0.55, 0), hex),
    painted(new THREE.BoxGeometry(1.25, 0.6, 1.08).translate(-0.18, 1.15, 0), hex),
    painted(new THREE.BoxGeometry(1.29, 0.42, 1.1).translate(-0.18, 1.17, 0), 0x2c3a4c),
    painted(new THREE.BoxGeometry(0.04, 0.12, 0.26).translate(1.06, 0.62, 0.36), 0xfff6d8),
    painted(new THREE.BoxGeometry(0.04, 0.12, 0.26).translate(1.06, 0.62, -0.36), 0xfff6d8),
    painted(new THREE.BoxGeometry(0.04, 0.12, 0.22).translate(-1.06, 0.62, 0.38), 0xd8403a),
    painted(new THREE.BoxGeometry(0.04, 0.12, 0.22).translate(-1.06, 0.62, -0.38), 0xd8403a),
  ]
  for (const x of [-0.68, 0.68]) for (const z of [-0.56, 0.56]) parts.push(painted(new THREE.CylinderGeometry(0.26, 0.26, 0.18, 12).rotateX(Math.PI / 2).translate(x, 0.26, z), 0x1e1e24))
  return merge(parts)
}

/** A chibi passer-by facing −z (turned to face the way they walk at draw time), without legs. */
function folkGeometry(outfit, skin, hair) {
  return merge([
    painted(new THREE.CapsuleGeometry(0.22, 0.3, 4, 8).translate(0, 0.62, 0), outfit),
    painted(new THREE.SphereGeometry(0.27, 16, 12).translate(0, 1.08, 0), skin),
    painted(new THREE.SphereGeometry(0.29, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55).translate(0, 1.1, 0.02), hair),
    painted(new THREE.SphereGeometry(0.035, 6, 4).scale(1, 1.4, 0.6).translate(-0.09, 1.07, -0.255), 0x241c26),
    painted(new THREE.SphereGeometry(0.035, 6, 4).scale(1, 1.4, 0.6).translate(0.09, 1.07, -0.255), 0x241c26),
    painted(new THREE.SphereGeometry(0.045, 6, 4).scale(1, 0.5, 0.4).translate(-0.15, 1.0, -0.235), 0xff9aa8),
    painted(new THREE.SphereGeometry(0.045, 6, 4).scale(1, 0.5, 0.4).translate(0.15, 1.0, -0.235), 0xff9aa8),
  ])
}

/** A bicycle along +x, wheels on the ground. */
function bikeGeometry() {
  const parts = []
  for (const x of [-0.5, 0.5]) parts.push(painted(new THREE.TorusGeometry(0.3, 0.035, 5, 14).translate(x, 0.32, 0), 0x2a2a30))
  parts.push(painted(new THREE.BoxGeometry(1.0, 0.05, 0.05).translate(0, 0.55, 0), 0xc0392b))
  parts.push(painted(new THREE.BoxGeometry(0.05, 0.45, 0.05).rotateZ(0.3).translate(-0.12, 0.55, 0), 0xc0392b))
  parts.push(painted(new THREE.BoxGeometry(0.22, 0.05, 0.12).translate(-0.18, 0.8, 0), 0x2a2a30))
  parts.push(painted(new THREE.BoxGeometry(0.05, 0.05, 0.5).translate(0.42, 0.88, 0), 0x2a2a30))
  parts.push(painted(new THREE.BoxGeometry(0.3, 0.2, 0.3).translate(0.62, 0.7, 0), 0xb8b0a0))
  return merge(parts)
}

const _m = new THREE.Matrix4()
const _m2 = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _e = new THREE.Euler()
const _v = new THREE.Vector3()
const _s = new THREE.Vector3(1, 1, 1)

export class StreetLife {
  constructor(planet, { r0, r1, mid, arcFrom, arcTo }) {
    this.planet = planet
    this.group = new THREE.Group()
    this.group.name = 'street-life'
    const rand = mulberry(4242)

    // Ground height round each ring, sampled once: the terrain is a noise field, and asking it
    // for forty heights every frame was the costliest thing the street did.
    this._rings = new Map()

    // Cars: two lanes, opposite ways, evenly spaced so nobody drives through anybody.
    this.cars = []
    const lanes = [
      { r: mid - 1.05, dir: 1, speed: 6.5, n: 5 },
      { r: mid + 1.05, dir: -1, speed: 7, n: 5 },
    ]
    for (const lane of lanes) {
      for (let i = 0; i < lane.n; i++) this.cars.push({ r: lane.r, dir: lane.dir, w: lane.speed / lane.r, a: (i / lane.n) * Math.PI * 2 + rand() * 0.2 })
    }

    // Townsfolk: on the outer pavement, and strolling under the shōtengai's arches.
    this.folk = []
    for (let i = 0; i < 30; i++) {
      const underArcade = i < 10
      const bike = !underArcade && i % 4 === 0
      const r = r1 + 0.6 + rand() * 0.8 // the pavement, under the arcade too
      const span = underArcade ? [arcFrom, arcTo] : [0, Math.PI * 2]
      const speed = bike ? 3.2 + rand() : 0.9 + rand() * 0.5
      this.folk.push({
        r,
        span,
        underArcade,
        bike,
        look: Math.floor(rand() * FOLK_LOOKS),
        a: span[0] + rand() * (span[1] - span[0]),
        dir: rand() < 0.5 ? -1 : 1,
        w: speed / r,
        phase: rand() * 6.28,
        cadence: bike ? 5 : 7 + rand() * 2,
      })
    }

    // One batch for the lot.
    const geos = []
    const carGeo = CAR_COLOURS.map((hex) => geos.push(carGeometry(hex)) - 1)
    const folkGeo = []
    for (let k = 0; k < FOLK_LOOKS; k++) {
      folkGeo.push(geos.push(folkGeometry(OUTFITS[Math.floor(rand() * OUTFITS.length)], SKIN[Math.floor(rand() * SKIN.length)], HAIR[Math.floor(rand() * HAIR.length)])) - 1)
    }
    const legGeo = geos.push(painted(new THREE.BoxGeometry(0.11, 0.36, 0.12).translate(0, -0.18, 0), 0x2a2a34)) - 1
    const bikeGeo = geos.push(bikeGeometry()) - 1
    const bikesNeeded = this.folk.filter((f) => f.bike).length
    const instances = this.cars.length + this.folk.length * 3 + bikesNeeded
    const verts = geos.reduce((n, g) => n + g.attributes.position.count, 0)
    this.batch = new THREE.BatchedMesh(instances, verts, 0, new THREE.MeshLambertMaterial({ vertexColors: true }))
    this.batch.name = 'street-life-batch'
    this.batch.frustumCulled = false
    this.batch.sortObjects = false
    this.batch.castShadow = false
    const ids = geos.map((g) => this.batch.addGeometry(g))
    geos.forEach((g) => g.dispose())
    this.cars.forEach((car, i) => (car.id = this.batch.addInstance(ids[carGeo[i % carGeo.length]])))
    for (const f of this.folk) {
      f.id = this.batch.addInstance(ids[folkGeo[f.look]])
      f.legs = [this.batch.addInstance(ids[legGeo]), this.batch.addInstance(ids[legGeo])]
      if (f.bike) f.bikeId = this.batch.addInstance(ids[bikeGeo])
    }
    this.group.add(this.batch)
  }

  /** Ground height at angle `a` on the ring of radius `r`, from a table built once per ring. */
  _ground(a, r) {
    const key = Math.round(r * 2) / 2
    let t = this._rings.get(key)
    if (!t) {
      t = new Float32Array(RING_STEPS)
      for (let i = 0; i < RING_STEPS; i++) {
        const b = (i / RING_STEPS) * Math.PI * 2
        t[i] = terrainHeight(Math.cos(b) * key, Math.sin(b) * key, this.planet)
      }
      this._rings.set(key, t)
    }
    const k = ((Math.round((a / (Math.PI * 2)) * RING_STEPS) % RING_STEPS) + RING_STEPS) % RING_STEPS
    return t[k]
  }

  /** A frame at angle `a` on radius `r`, facing along the ring in direction `dir` (+x forward). */
  _frame(a, r, dir, lift, out) {
    const fx = -Math.sin(a) * dir
    const fz = Math.cos(a) * dir
    _q.setFromEuler(_e.set(0, Math.atan2(-fz, fx), 0))
    _v.set(Math.cos(a) * r, this._ground(a, r) + lift, Math.sin(a) * r)
    return out.compose(_v, _q, _s)
  }

  update(dt, elapsed) {
    dt = Math.min(dt, 0.1)
    const batch = this.batch
    for (const car of this.cars) {
      car.a += car.w * car.dir * dt
      batch.setMatrixAt(car.id, this._frame(car.a, car.r, car.dir, 0.02, _m))
    }
    for (const f of this.folk) {
      f.a += f.w * f.dir * dt
      if (f.underArcade && (f.a > f.span[1] || f.a < f.span[0])) {
        // Turn round at the end of the arcade.
        f.dir *= -1
        f.a = THREE.MathUtils.clamp(f.a, f.span[0], f.span[1])
      }
      const t = elapsed * f.cadence + f.phase
      const lift = f.bike ? 0.42 : Math.abs(Math.sin(t)) * 0.05
      // The local frame faces +x; a quarter turn puts the face toward the way they walk.
      this._frame(f.a, f.r, f.dir, lift, _m)
      _m2.makeRotationY(-Math.PI / 2)
      _m.multiply(_m2)
      batch.setMatrixAt(f.id, _m)
      const swing = f.bike ? 0.6 : 0.55
      for (let s = 0; s < 2; s++) {
        _m2.compose(_v.set(s ? 0.1 : -0.1, 0.4, 0), _q.setFromEuler(_e.set(Math.sin(t + (s ? 0 : Math.PI)) * swing, 0, 0)), _s)
        batch.setMatrixAt(f.legs[s], _m2.premultiply(_m))
      }
      if (f.bike) batch.setMatrixAt(f.bikeId, this._frame(f.a, f.r, f.dir, 0, _m))
    }
  }

  dispose() {
    this.batch.dispose()
    this.batch.material.dispose()
  }
}
