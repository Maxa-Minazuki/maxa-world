import * as THREE from 'three'
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js'
import { stoneLantern } from './sakura-flora.js'

/**
 * The courtyard at the heart of the ryokan: the middle cell, which no department may claim
 * (see COURT_CELL), paved at floor height, with a koi pond round an island and, floating
 * over the island, the AI core — a glowing sphere in two slowly turning holographic rings.
 * The core breathes faster and brighter the more of the house is at work.
 *
 * Built round the world origin; `update(dt, elapsed, busy)` takes the share of agents
 * working right now, 0..1. Three draw calls of scenery, plus the koi and the core.
 */

const FLOOR_Y = 0.45 // the departments' deck top, so the courtyard reads as part of the house
const POND_IN = 1.7
const POND_OUT = 3.3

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
const merge = (parts) => {
  const g = BufferGeometryUtils.mergeGeometries(parts, false)
  parts.forEach((p) => p.dispose())
  return g
}
const strip = (g) => {
  const out = g.index ? g.toNonIndexed() : g
  for (const k of Object.keys(out.attributes)) if (!['position', 'normal', 'color'].includes(k)) out.deleteAttribute(k)
  return out
}

/** "AI" in glowing letters, for the core's face. */
function letters() {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 256
  const g = c.getContext('2d')
  g.font = 'bold 130px ui-sans-serif, system-ui, "Segoe UI", sans-serif'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineJoin = 'round'
  g.lineWidth = 16
  g.strokeStyle = 'rgba(10, 30, 70, 0.9)'
  g.strokeText('AI', 128, 136)
  g.shadowColor = 'rgba(120, 220, 255, 0.95)'
  g.shadowBlur = 22
  g.fillStyle = '#eaf8ff'
  g.fillText('AI', 128, 136)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export function buildCourtyard({ radius, season = 'spring' }) {
  const group = new THREE.Group()
  group.name = 'courtyard'

  // ── paving, pond, island, bridges, trees and lanterns: one matte mesh ───────────────
  const parts = []
  const hex = new THREE.CylinderGeometry(radius * 0.99, radius * 0.99, FLOOR_Y, 6)
  hex.rotateY(Math.PI / 6)
  hex.translate(0, FLOOR_Y / 2, 0)
  parts.push(painted(hex, 0xd9d2c3))
  // Raked gravel rings round the pond, in the manner of a temple garden.
  for (let r = POND_OUT + 0.5; r < radius * 0.8; r += 0.45) {
    parts.push(painted(new THREE.RingGeometry(r, r + 0.06, 48).rotateX(-Math.PI / 2).translate(0, FLOOR_Y + 0.006, 0), 0xbdb5a4))
  }
  // The pond's stone rim and the island's.
  parts.push(painted(new THREE.TorusGeometry(POND_OUT, 0.16, 6, 48).rotateX(Math.PI / 2).translate(0, FLOOR_Y + 0.05, 0), 0x8e887c))
  parts.push(painted(new THREE.CylinderGeometry(POND_IN, POND_IN + 0.15, 0.4, 32).translate(0, FLOOR_Y + 0.1, 0), 0xa39c8e))
  parts.push(painted(new THREE.CylinderGeometry(0.55, 0.75, 0.6, 8).translate(0, FLOOR_Y + 0.5, 0), 0x3b3a40))
  // Two little red bridges, from the paving to the island.
  for (const a of [Math.PI / 6, Math.PI / 6 + Math.PI]) {
    const len = POND_OUT - POND_IN + 0.8
    const bridge = []
    for (let i = 0; i < 8; i++) {
      const t0 = i / 8
      const t1 = (i + 1) / 8
      const y0 = Math.sin(t0 * Math.PI) * 0.35
      const y1 = Math.sin(t1 * Math.PI) * 0.35
      const seg = new THREE.BoxGeometry(Math.hypot(len / 8, y1 - y0) + 0.02, 0.08, 0.9)
      seg.rotateZ(Math.atan2(y1 - y0, len / 8))
      seg.translate(-len / 2 + ((t0 + t1) / 2) * len, (y0 + y1) / 2, 0)
      bridge.push(painted(seg, 0x8a5a3a))
      for (const s of [-1, 1]) {
        const rail = new THREE.BoxGeometry(len / 8 + 0.02, 0.06, 0.06)
        rail.rotateZ(Math.atan2(y1 - y0, len / 8))
        rail.translate(-len / 2 + ((t0 + t1) / 2) * len, (y0 + y1) / 2 + 0.5, s * 0.45)
        bridge.push(painted(rail, 0xc0392b))
        if (i % 2 === 0) bridge.push(painted(new THREE.BoxGeometry(0.06, 0.5, 0.06).translate(-len / 2 + t0 * len, y0 + 0.25, s * 0.45), 0xc0392b))
      }
    }
    const g = merge(bridge)
    g.rotateY(-a)
    const mid = (POND_IN + POND_OUT) / 2
    g.translate(Math.cos(a) * mid, FLOOR_Y + 0.12, Math.sin(a) * mid)
    parts.push(g)
  }
  // Stone lanterns at the corners. Maxa World had three cherry trees here as well, but from
  // the usual camera their canopies sat right over the pond and the AI core — the one view
  // the courtyard exists for — so the trees stand outside the house instead.
  const lantern = stoneLantern()
  for (let i = 1; i < 6; i += 2) {
    const a = (i / 6) * Math.PI * 2
    const r = radius * 0.72
    const g = lantern.clone()
    const s = 1.1
    g.scale(s, s, s)
    g.rotateY(a)
    g.translate(Math.cos(a) * r, FLOOR_Y, Math.sin(a) * r)
    parts.push(strip(g))
  }
  lantern.dispose()
  const scenery = new THREE.Mesh(merge(parts), new THREE.MeshLambertMaterial({ vertexColors: true }))
  scenery.receiveShadow = true
  scenery.castShadow = true
  group.add(scenery)

  // ── the water ───────────────────────────────────────────────────────────────────────
  const water = new THREE.Mesh(
    new THREE.RingGeometry(POND_IN + 0.1, POND_OUT, 48).rotateX(-Math.PI / 2).translate(0, FLOOR_Y + 0.02, 0),
    new THREE.MeshStandardMaterial({ color: 0x2f7f96, roughness: 0.1, metalness: 0.25 })
  )
  water.receiveShadow = true
  group.add(water)

  // ── koi, circling ───────────────────────────────────────────────────────────────────
  const koiParts = []
  const KOI = 7
  for (let i = 0; i < KOI; i++) {
    const a = (i / KOI) * Math.PI * 2
    const r = POND_IN + 0.45 + (i % 3) * 0.35
    const body = new THREE.SphereGeometry(0.16, 8, 6)
    body.scale(1, 0.5, 2.2)
    const tail = new THREE.ConeGeometry(0.1, 0.22, 4).rotateX(-Math.PI / 2).translate(0, 0, -0.42)
    const fish = merge([painted(body, i % 3 === 0 ? 0xffffff : 0xff7a2a), painted(tail, i % 2 ? 0xffffff : 0xff7a2a)])
    // Facing along the circle so they swim round it.
    fish.rotateY(-a)
    fish.translate(Math.cos(a) * r, FLOOR_Y - 0.02, Math.sin(a) * r)
    koiParts.push(fish)
  }
  const koi = new THREE.Mesh(merge(koiParts), new THREE.MeshLambertMaterial({ vertexColors: true }))
  group.add(koi)

  // ── the AI core ─────────────────────────────────────────────────────────────────────
  const core = new THREE.Group()
  core.position.set(0, FLOOR_Y + 2.4, 0)
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.8, 1.6), toneMapped: true, transparent: true, opacity: 0.6, depthWrite: false })
  const sphere = new THREE.Mesh(new THREE.IcosahedronGeometry(0.85, 3), glow)
  core.add(sphere)
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.6, 2.4), toneMapped: true, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.035, 6, 64), ringMat)
  const ringB = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.025, 6, 64), ringMat)
  ringA.rotation.x = Math.PI / 2.4
  ringB.rotation.z = Math.PI / 3
  core.add(ringA, ringB)
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: letters(), transparent: true, depthTest: false, toneMapped: false }))
  label.scale.set(1.3, 1.3, 1)
  label.renderOrder = 6
  core.add(label)
  group.add(core)

  return {
    group,
    /** The island and pond, for the navigation grid: nobody walks into the water. */
    obstacle: { x: 0, z: 0, r: POND_OUT + 0.3 },
    update(dt, elapsed, busy = 0.3) {
      koi.rotation.y = -elapsed * 0.18
      // Faster and brighter breathing the more of the house is at work.
      const rate = 1.2 + busy * 2.2
      const k = 0.75 + 0.25 * Math.sin(elapsed * rate) + busy * 0.35
      glow.color.setRGB(0.22 * k, 0.75 * k, 1.55 * k)
      sphere.scale.setScalar(1 + Math.sin(elapsed * rate) * 0.04)
      core.position.y = FLOOR_Y + 2.4 + Math.sin(elapsed * 0.9) * 0.12
      ringA.rotation.z = elapsed * 0.6
      ringB.rotation.x = elapsed * -0.45
    },
    dispose() {
      group.traverse((o) => {
        if (o.isMesh || o.isSprite) {
          o.geometry?.dispose()
          o.material.map?.dispose()
          o.material.dispose()
        }
      })
    },
  }
}
