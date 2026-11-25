import * as THREE from 'three'
import { withCurve } from '../core/curve.js'
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js'
import { buildingUniforms } from './buildings.js'

/**
 * Maxa World: a pagoda beside every department, standing on the meadow just outside it.
 *
 * It is a reading of the department, not decoration: **one storey per session** (up to
 * MAX_TIERS), so the skyline says at a glance which departments are big, and **a storey's
 * windows light up while a session in that department is working**, so it also says where
 * the work is happening. The roof tiles carry the department's colour, like its eaves.
 *
 * Nothing it adds may hide the crew. The pagoda stands outside its room, never over it, and
 * whenever it is between the camera and its room it turns to glass — the same per-fragment
 * test the rooms' near walls use. Pulled right out (the far zoom band) it is solid again,
 * because from there the skyline is the point and the crew is a few pixels anyway.
 *
 * One mesh and one draw per department; no shadow pass.
 */

export const MAX_TIERS = 6
const TIER_H = 1.55
const PLINTH_H = 0.4
const BASE_W = 2.6
/** How far past the room's outer edge the pagoda stands, centre to edge. */
const STAND_OFF = 2.5
/** Footprint radius, for the navigation grid and the meadow scatter. */
export const PAGODA_RADIUS = 2.1

const PLASTER = 0xf2ead8
const WOOD = 0x5a3626
const WINDOW = 0x4a3426
const STONE = 0x9d968c
const GOLD = 0xd9b44a

function painted(geo, hex, tier = -1, win = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k)
  if (!g.attributes.normal) g.computeVertexNormals()
  const n = g.attributes.position.count
  const c = new THREE.Color(hex)
  const col = new Float32Array(n * 3)
  for (let i = 0; i < col.length; i += 3) c.toArray(col, i)
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setAttribute('aTier', new THREE.BufferAttribute(new Float32Array(n).fill(tier), 1))
  g.setAttribute('aWin', new THREE.BufferAttribute(new Float32Array(n).fill(win), 1))
  return g
}

/** A square pagoda of `tiers` storeys, base at y = 0, facing +z. */
export function pagodaGeometry(tiers, accent) {
  const roof = new THREE.Color(0x3f3b3a).lerp(new THREE.Color(accent), 0.32).getHex()
  const parts = [painted(new THREE.BoxGeometry(BASE_W + 0.9, PLINTH_H, BASE_W + 0.9).translate(0, PLINTH_H / 2, 0), STONE)]
  // Three steps up to the door, on the +z side.
  for (let s = 0; s < 3; s++) {
    parts.push(painted(new THREE.BoxGeometry(1.0, PLINTH_H * (s + 1) / 3, 0.22).translate(0, (PLINTH_H * (s + 1)) / 6, (BASE_W + 0.9) / 2 + 0.11 + (2 - s) * 0.22), STONE))
  }
  let y = PLINTH_H
  for (let i = 0; i < tiers; i++) {
    const w = BASE_W - i * 0.22
    const body = TIER_H * 0.62
    parts.push(painted(new THREE.BoxGeometry(w, body, w).translate(0, y + body / 2, 0), PLASTER))
    // The window band: dark lattice by day, lit from inside when this storey is at work.
    parts.push(painted(new THREE.BoxGeometry(w * 1.02, body * 0.36, w * 1.02).translate(0, y + body * 0.55, 0), WINDOW, i, 1))
    // Corner posts.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        parts.push(painted(new THREE.BoxGeometry(0.12, body, 0.12).translate((sx * w) / 2, y + body / 2, (sz * w) / 2), WOOD))
      }
    }
    // The roof: a thin eave board and a low, wide, four-sided pyramid over it.
    const top = y + body
    const span = w * 1.55
    parts.push(painted(new THREE.BoxGeometry(span, 0.07, span).translate(0, top + 0.035, 0), WOOD))
    const cap = new THREE.ConeGeometry(span * 0.72, TIER_H * 0.36, 4, 1)
    cap.rotateY(Math.PI / 4)
    parts.push(painted(cap.translate(0, top + 0.07 + TIER_H * 0.18, 0), roof))
    // Little gold tips at the eave corners.
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        parts.push(painted(new THREE.SphereGeometry(0.07, 6, 4).translate((sx * span) / 2, top + 0.09, (sz * span) / 2), GOLD))
      }
    }
    y += TIER_H
  }
  // The sōrin: a gold spire with nine rings, the way a real pagoda ends.
  parts.push(painted(new THREE.CylinderGeometry(0.05, 0.07, 1.5, 8).translate(0, y + 0.75, 0), GOLD))
  for (let r = 0; r < 6; r++) {
    parts.push(painted(new THREE.TorusGeometry(0.17 - r * 0.012, 0.025, 4, 12).rotateX(Math.PI / 2).translate(0, y + 0.3 + r * 0.16, 0), GOLD))
  }
  parts.push(painted(new THREE.SphereGeometry(0.11, 10, 8).translate(0, y + 1.55, 0), GOLD))

  const g = BufferGeometryUtils.mergeGeometries(parts, false)
  parts.forEach((p) => p.dispose())
  g.computeBoundingSphere()
  return g
}

/**
 * Where a department's pagoda stands: straight out from the middle of the house, just past
 * the room's outer edge — or swung a little either way if that spot is on another room, the
 * gate's apron or its avenue. Null when nowhere near works; the department simply has none.
 */
export function pagodaSpot(plot, plots, ship) {
  const mx = plot.middle?.x ?? plot.center.x
  const mz = plot.middle?.z ?? plot.center.z
  const len = Math.hypot(mx, mz)
  if (len < 1) return null
  const shipLen = Math.hypot(ship.x, ship.z) || 1
  const sx = ship.x / shipLen
  const sz = ship.z / shipLen
  for (const turn of [0, 0.3, -0.3, 0.6, -0.6]) {
    const a = Math.atan2(mz, mx) + turn
    const dx = Math.cos(a)
    const dz = Math.sin(a)
    // Walk outward from the middle until clear of the room.
    let t = 0
    while (t < 40 && plot.containsWorld(mx + dx * t, mz + dz * t, 0)) t += 0.25
    const x = mx + dx * (t + STAND_OFF)
    const z = mz + dz * (t + STAND_OFF)
    if (plots.some((p) => p.containsWorld(x, z, -PAGODA_RADIUS))) continue
    if (Math.hypot(x - ship.x, z - ship.z) < 8) continue
    // The avenue of torii runs from the gate straight out to the street.
    const along = x * sx + z * sz
    const across = Math.abs(-x * sz + z * sx)
    if (along > shipLen - 2 && across < 4.5) continue
    return { x, z }
  }
  return null
}

function pagodaMaterial(mid, shared) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true })
  const uniforms = { uMidW: { value: mid }, uLit: { value: 0 }, uNight: buildingUniforms.uNight, uSolid: shared.uSolid }
  material.userData.uniforms = uniforms
  material.onBeforeCompile = (shader) => {
    withCurve(shader)
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aTier;
        attribute float aWin;
        varying float vTier;
        varying float vWin;
        varying vec3 vFadeW;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTier = aTier;
        vWin = aWin;
        vFadeW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uMidW;
        uniform float uLit;
        uniform float uNight;
        uniform float uSolid;
        varying float vTier;
        varying float vWin;
        varying vec3 vFadeW;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          // A storey's windows glow warm while one of the department's sessions works in it.
          float lit = vWin * step( vTier + 0.5, uLit );
          totalEmissiveRadiance += vec3( 1.0, 0.72, 0.36 ) * lit * ( 0.9 + uNight * 1.8 );
          // Unlit windows still show a little lamplight at night.
          totalEmissiveRadiance += vec3( 0.5, 0.36, 0.2 ) * vWin * ( 1.0 - lit ) * uNight * 0.25;
        }`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        {
          // Between the camera and its room, the pagoda turns to glass.
          vec2 outward = vFadeW.xz - uMidW.xz;
          vec2 toCam = cameraPosition.xz - uMidW.xz;
          float facing = dot( outward, toCam ) / max( 1e-3, length( outward ) * length( toCam ) );
          float tilt = clamp( length( toCam ) / max( 1.0, cameraPosition.y - uMidW.y ), 0.0, 1.0 );
          float ghost = 0.75 * smoothstep( 0.2, 0.6, facing ) * tilt * ( 1.0 - uSolid );
          gl_FragColor.a *= 1.0 - ghost;
        }`)
  }
  material.customProgramCacheKey = () => 'maxa-pagoda'
  return material
}

export class Pagodas {
  constructor(parent) {
    this.group = new THREE.Group()
    this.group.name = 'pagodas'
    parent.add(this.group)
    this.shared = { uSolid: { value: 0 } }
    /** plot name → { mesh, key, lit } */
    this.byPlot = new Map()
  }

  /**
   * Build, rebuild or drop each department's pagoda to match the plots. Cheap when nothing
   * changed: a pagoda is only rebuilt when its spot, storey count or colour moved.
   */
  sync(plots, groundAt) {
    const seen = new Set()
    for (const plot of plots) {
      const spot = plot.pagodaSpot
      if (!spot) continue
      seen.add(plot.name)
      const tiers = Math.max(1, Math.min(MAX_TIERS, plot.total || 1))
      const key = `${spot.x.toFixed(2)},${spot.z.toFixed(2)}|${tiers}|${plot.accent}`
      let entry = this.byPlot.get(plot.name)
      if (!entry || entry.key !== key) {
        if (entry) this._drop(entry)
        const mid = new THREE.Vector3(plot.middle?.x ?? plot.center.x, 0, plot.middle?.z ?? plot.center.z)
        const mesh = new THREE.Mesh(pagodaGeometry(tiers, plot.accent), pagodaMaterial(mid, this.shared))
        mesh.position.set(spot.x, groundAt(spot.x, spot.z), spot.z)
        // Door toward the house.
        mesh.rotation.y = Math.atan2(mid.x - spot.x, mid.z - spot.z)
        mesh.castShadow = false
        mesh.receiveShadow = true
        mesh.name = `pagoda:${plot.name}`
        this.group.add(mesh)
        entry = { mesh, key, lit: 0, tiers }
        this.byPlot.set(plot.name, entry)
      }
      // Lit storeys, in proportion to how much of the department is at work right now.
      const total = plot.total || 0
      const working = plot.counts?.working || 0
      entry.target = total ? Math.min(entry.tiers, working ? Math.max(1, Math.round((working / total) * entry.tiers)) : 0) : 0
    }
    for (const [name, entry] of this.byPlot) {
      if (!seen.has(name)) {
        this._drop(entry)
        this.byPlot.delete(name)
      }
    }
  }

  /** Where the pagodas stand, for the navigation grid. */
  obstacles() {
    return [...this.byPlot.values()].map((e) => ({ x: e.mesh.position.x, z: e.mesh.position.z, r: PAGODA_RADIUS }))
  }

  /** Lifted with its department while that is being dragged. */
  lift(name, dy, groundAt) {
    const entry = this.byPlot.get(name)
    if (!entry) return
    const p = entry.mesh.position
    p.y = groundAt(p.x, p.z) + dy
  }

  update(dt, far) {
    this.shared.uSolid.value = far
    for (const entry of this.byPlot.values()) {
      // Storeys light one after another rather than all snapping on at once.
      entry.lit = THREE.MathUtils.damp(entry.lit, entry.target ?? 0, 2.5, dt)
      entry.mesh.material.userData.uniforms.uLit.value = entry.lit
    }
  }

  _drop(entry) {
    this.group.remove(entry.mesh)
    entry.mesh.geometry.dispose()
    entry.mesh.material.dispose()
  }

  dispose() {
    for (const entry of this.byPlot.values()) this._drop(entry)
    this.byPlot.clear()
    this.group.removeFromParent()
  }
}
