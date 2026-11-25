import * as THREE from 'three'
import { withCurve } from '../core/curve.js'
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
/** Maxa World: the heart floats over the rooftops, so it is the first thing you see. */
const CORE_Y = FLOOR_Y + 5.6
const CORE_R = 1.45
/** The six walks from the pond to the six sides of the courtyard, one toward each neighbour. */
const PATH_FROM = POND_OUT + 0.3
const PATH_ANGLES = [0, 1, 2, 3, 4, 5].map((i) => Math.PI / 6 + (i * Math.PI) / 3)

/** A soft round glow, white in the middle, for the halo sprite. */
function haloTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, 'rgba(255,255,255,1)')
  grad.addColorStop(0.25, 'rgba(200,240,255,0.55)')
  grad.addColorStop(0.6, 'rgba(120,200,255,0.15)')
  grad.addColorStop(1, 'rgba(120,200,255,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** A heartbeat, 0..1: a strong beat and a softer one just after it, then rest. */
function heartbeat(phase) {
  const lub = Math.exp(-(((phase - 0.06) / 0.045) ** 2))
  const dub = 0.6 * Math.exp(-(((phase - 0.24) / 0.055) ** 2))
  return lub + dub
}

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
  // Maxa World: six stone walks from the pond out to the six sides of the courtyard — the
  // heart's paths to every department — each flanked by a pair of small lanterns.
  const walkTo = radius * 0.86
  const small = stoneLantern()
  for (const a of PATH_ANGLES) {
    const len = walkTo - PATH_FROM
    const walk = new THREE.BoxGeometry(len, 0.04, 1.0)
    walk.rotateY(-a)
    walk.translate(Math.cos(a) * (PATH_FROM + len / 2), FLOOR_Y + 0.02, Math.sin(a) * (PATH_FROM + len / 2))
    parts.push(painted(walk, 0xcfc6b2))
    for (const side of [-1, 1]) {
      const g = small.clone()
      g.scale(0.55, 0.55, 0.55)
      const r = PATH_FROM + len * 0.72
      g.translate(Math.cos(a) * r - Math.sin(a) * side * 0.85, FLOOR_Y, Math.sin(a) * r + Math.cos(a) * side * 0.85)
      parts.push(strip(g))
    }
  }
  small.dispose()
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

  // ── the AI core: the heart of the world ─────────────────────────────────────────────
  const core = new THREE.Group()
  core.position.set(0, CORE_Y, 0)
  // An outer shell of light and a brighter nucleus inside it.
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.8, 1.6), toneMapped: true, transparent: true, opacity: 0.5, depthWrite: false })
  const sphere = new THREE.Mesh(new THREE.IcosahedronGeometry(CORE_R, 4), glow)
  core.add(sphere)
  const nucleusMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.8, 1.6, 2.4), toneMapped: true, transparent: true, opacity: 0.9, depthWrite: false })
  const nucleus = new THREE.Mesh(new THREE.IcosahedronGeometry(CORE_R * 0.45, 3), nucleusMat)
  core.add(nucleus)
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.6, 2.4), toneMapped: true, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
  // Three rings at three tilts, merged into one mesh (one draw) that turns as a whole.
  const ringGeo = BufferGeometryUtils.mergeGeometries([
    new THREE.TorusGeometry(CORE_R * 1.6, 0.05, 6, 96).rotateX(Math.PI / 2.4),
    new THREE.TorusGeometry(CORE_R * 1.95, 0.035, 6, 96).rotateZ(Math.PI / 3),
    new THREE.TorusGeometry(CORE_R * 2.3, 0.025, 6, 96).rotateX(Math.PI / 2),
  ], false)
  const rings = new THREE.Mesh(ringGeo, ringMat)
  core.add(rings)
  // A halo round it, which the bloom turns into the glow you see from across town.
  const haloMat = new THREE.SpriteMaterial({ map: haloTexture(), color: new THREE.Color(0.55, 0.85, 1.2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
  const halo = new THREE.Sprite(haloMat)
  halo.scale.set(CORE_R * 4.2, CORE_R * 4.2, 1)
  halo.renderOrder = 5
  core.add(halo)
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: letters(), transparent: true, depthTest: false, toneMapped: false }))
  label.scale.set(CORE_R * 1.7, CORE_R * 1.7, 1)
  label.renderOrder = 6
  core.add(label)
  group.add(core)

  // A thread of light from the island up to the heart, which it hangs from.
  const threadMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 1.2, 2.0), transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
  const threadLen = CORE_Y - CORE_R - (FLOOR_Y + 0.8)
  const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.12, threadLen, 10, 1, true).translate(0, FLOOR_Y + 0.8 + threadLen / 2, 0), threadMat)
  group.add(thread)

  // A ripple of light across the pond on every beat.
  const rippleMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.4, 2.2), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
  const ripple = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 72).rotateX(-Math.PI / 2), rippleMat)
  ripple.position.y = FLOOR_Y + 0.05
  group.add(ripple)

  // Veins of light down the middle of the six walks; each beat sends a pulse out along them.
  const veinParts = []
  for (const a of PATH_ANGLES) {
    const len = radius * 0.86 - PATH_FROM
    const v = new THREE.PlaneGeometry(len, 0.12).rotateX(-Math.PI / 2)
    v.rotateY(-a)
    v.translate(Math.cos(a) * (PATH_FROM + len / 2), FLOOR_Y + 0.05, Math.sin(a) * (PATH_FROM + len / 2))
    veinParts.push(v)
  }
  const veinUniforms = { uPulse: { value: 0 }, uGlow: { value: 0.3 } }
  const veinMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.45, 1.3, 2.1), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
  veinMat.onBeforeCompile = (shader) => {
    withCurve(shader)
    Object.assign(shader.uniforms, veinUniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vR;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = length( position.xz );')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uPulse;\nuniform float uGlow;\nvarying float vR;')
      .replace(
        '#include <opaque_fragment>',
        `#include <opaque_fragment>
        float d = ( vR - uPulse ) / 0.7;
        gl_FragColor.rgb *= uGlow + 1.6 * exp( -d * d );`
      )
  }
  veinMat.customProgramCacheKey = () => 'maxa-veins'
  const veins = new THREE.Mesh(BufferGeometryUtils.mergeGeometries(veinParts, false), veinMat)
  veinParts.forEach((g) => g.dispose())
  group.add(veins)
  const veinFrom = PATH_FROM
  const veinTo = radius * 0.86

  return {
    group,
    /** The island and pond, for the navigation grid: nobody walks into the water. */
    obstacle: { x: 0, z: 0, r: POND_OUT + 0.3 },
    update(dt, elapsed, busy = 0.3) {
      koi.rotation.y = -elapsed * 0.18
      // A heartbeat, quicker the more of the house is at work: from ~50 a minute when it is
      // quiet to ~90 when everybody is busy.
      const period = 1.2 - busy * 0.55
      this._phase = ((this._phase ?? 0) + dt / period) % 1
      const beat = heartbeat(this._phase)
      const k = 0.8 + busy * 0.35 + beat * 0.45
      glow.color.setRGB(0.22 * k, 0.75 * k, 1.55 * k)
      nucleusMat.color.setRGB(0.7 * k, 1.4 * k, 2.2 * k)
      sphere.scale.setScalar(1 + beat * 0.07)
      nucleus.scale.setScalar(1 + beat * 0.16)
      const hs = CORE_R * (4.2 + beat * 0.9)
      halo.scale.set(hs, hs, 1)
      haloMat.opacity = 0.55 + busy * 0.25 + beat * 0.2
      threadMat.opacity = 0.3 + beat * 0.35
      core.position.y = CORE_Y + Math.sin(elapsed * 0.9) * 0.15
      rings.rotation.set(Math.sin(elapsed * 0.3) * 0.35, elapsed * 0.5, Math.cos(elapsed * 0.23) * 0.25)
      // The ripple leaves the island on the beat and fades out at the rim.
      const r = POND_IN + (POND_OUT - POND_IN) * this._phase
      ripple.scale.set(r, 1, r)
      rippleMat.opacity = (1 - this._phase) * 0.55
      // And the pulse runs out along the six walks toward the departments.
      veinUniforms.uPulse.value = veinFrom - 0.8 + (veinTo - veinFrom + 1.6) * Math.min(1, this._phase * 1.6)
      veinUniforms.uGlow.value = 0.25 + busy * 0.35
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
