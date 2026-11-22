import * as THREE from 'three'
import { withCurve } from '../core/curve.js'
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js'

/**
 * The lander. Every astronaut walks out of its ramp when a thread appears and back up it
 * when one is archived, so it is the colony's one fixed piece of narrative furniture.
 *
 * The hull is merged into a single geometry; only the parts that actually move or glow —
 * the ramp, the beacon, the engine wash — stay separate.
 */

const HULL = 0xf0ece4
const HULL_DARK = 0xc4bfb4
const TRIM = 0xc0392b
const METAL = 0x8f9299
const GLASS = 0x7fc4e0
// Maxa HQ — the castle keep.
const PLASTER = 0xf4f1ea
const STONE_BASE = 0x8c8780
const TIMBER = 0x3b2a24
const ROOF = 0x3a4256
const ROOF_EDGE = 0x2a3040
const GOLD = 0xe0b040
const WOOD_RED = 0xb4432e
const SHOJI = 0xffd9a0

/** Roughness / metalness per material, so the hull reads as painted panel over bare strut. */
const SURFACE = new Map([
  [HULL, [0.48, 0.05]],
  [HULL_DARK, [0.62, 0.08]],
  [TRIM, [0.45, 0.1]],
  [METAL, [0.26, 0.95]],
  [GLASS, [0.06, 0]],
  [0x4a4d55, [0.35, 0.85]],
])
const DEFAULT_SURFACE = [0.55, 0.15]

export class Ship {
  constructor(scene, position) {
    this.group = new THREE.Group()
    this.group.position.copy(position)
    // Turned so the ramp points back toward the middle of the colony.
    this.group.rotation.y = Math.atan2(-position.x, -position.z)
    this.group.name = 'ship'
    scene.add(this.group)
    this.scene = scene

    this._buildHull()
    this._buildRamp() // sets doorLocal from where the ramp actually lands
    this._buildLights()

    this.traffic = 0 // ramps glow brighter while astronauts are using them
  }

  /**
   * Maxa HQ: a castle keep (tenshu) where the whole class lives — the building every agent
   * walks out of and back into. Stone base, three white storeys under sweeping slate roofs,
   * gold ridge ornaments. The front door opens onto a timber balcony at the height the old
   * airlock had, so the stairs below it, and every walking route that uses them, are
   * unchanged.
   */
  _buildHull() {
    const parts = []
    const colors = []
    const push = (geo, color) => {
      parts.push(geo.index ? geo.toNonIndexed() : geo)
      colors.push(new THREE.Color(color))
    }
    const keepBox = (hw, hd, y0, y1, color) => {
      const g = new THREE.BoxGeometry(hw * 2, y1 - y0, hd * 2)
      g.translate(0, (y0 + y1) / 2, 0)
      push(g, color)
    }
    // A hip roof as a four-sided frustum: wide eaves, short ridge.
    const roof = (half, y, h, top = 0.25) => {
      const g = new THREE.CylinderGeometry(half * top, half, h, 4, 1)
      g.rotateY(Math.PI / 4)
      g.scale(Math.SQRT2, 1, Math.SQRT2)
      g.translate(0, y + h / 2, 0)
      push(g, ROOF)
      const eave = new THREE.BoxGeometry(half * 2 + 0.1, 0.12, half * 2 + 0.1)
      eave.translate(0, y + 0.02, 0)
      push(eave, ROOF_EDGE)
    }

    // Ishigaki: the battered stone base.
    const base = new THREE.CylinderGeometry(2.25, 2.75, 2.4, 4, 1)
    base.rotateY(Math.PI / 4)
    base.scale(Math.SQRT2 * 0.72, 1, Math.SQRT2 * 0.72)
    base.translate(0, 1.2, 0)
    push(base, STONE_BASE)

    keepBox(1.75, 1.75, 2.4, 3.95, PLASTER)
    // Dark timber bands and corner posts, the way a keep's white walls are framed.
    keepBox(1.8, 1.8, 2.4, 2.55, TIMBER)
    for (const x of [-1.72, 1.72]) {
      for (const z of [-1.72, 1.72]) {
        const post = new THREE.BoxGeometry(0.16, 1.5, 0.16)
        post.translate(x, 3.2, z)
        push(post, TIMBER)
      }
    }
    roof(2.45, 3.95, 0.7)

    keepBox(1.25, 1.25, 4.3, 5.35, PLASTER)
    roof(1.85, 5.35, 0.65)
    keepBox(0.85, 0.85, 5.65, 6.4, PLASTER)
    roof(1.4, 6.4, 0.85, 0.35)

    // Shachihoko: the gold fish at each end of the top ridge.
    for (const x of [-0.42, 0.42]) {
      const fish = new THREE.ConeGeometry(0.13, 0.42, 6)
      fish.rotateZ(x > 0 ? 0.5 : -0.5)
      fish.translate(x, 7.38, 0)
      push(fish, GOLD)
    }

    // The front door and its balcony: dark gate in a timber frame, a deck to step out on.
    const frame = new THREE.BoxGeometry(1.5, 1.45, 0.12)
    frame.translate(0, 3.1, 1.78)
    push(frame, TIMBER)
    const deck = new THREE.BoxGeometry(2.2, 0.14, 1.05)
    deck.translate(0, 2.98, 2.25)
    push(deck, WOOD_RED)
    for (const x of [-1.05, 1.05]) {
      const rail = new THREE.BoxGeometry(0.08, 0.45, 1.05)
      rail.translate(x, 3.25, 2.25)
      push(rail, WOOD_RED)
      const leg = new THREE.BoxGeometry(0.12, 2.9, 0.12)
      leg.translate(x, 1.5, 2.7)
      push(leg, TIMBER)
    }
    // The class banner over the door, in the colony's red.
    const banner = new THREE.BoxGeometry(1.1, 0.34, 0.05)
    banner.translate(0, 3.98 - 0.25, 1.83)
    push(banner, TRIM)

    const merged = mergeWithColors(parts, colors)
    this.hull = new THREE.Mesh(merged, hullMaterial())
    this.hull.castShadow = true
    this.hull.receiveShadow = true
    this.group.add(this.hull)
    // The legs used to set this; the lanterns and the apron are still laid out from it.
    this.footRadius = 2.9

    const opening = new THREE.Mesh(
      new THREE.PlaneGeometry(1.2, 1.25),
      new THREE.MeshBasicMaterial({ color: 0x1a0f0a, toneMapped: false })
    )
    opening.position.set(0, 3.08, 1.85)
    this.group.add(opening)

    // Shoji windows on every face of the upper storeys: warm paper that glows at night.
    const glassParts = []
    const glassColors = []
    const pane = (w, h, x, y, z, ry) => {
      const g = new THREE.PlaneGeometry(w, h)
      g.rotateY(ry)
      g.translate(x, y, z)
      glassParts.push(g)
      glassColors.push(new THREE.Color(SHOJI))
    }
    for (let i = 0; i < 4; i++) {
      const ry = (i * Math.PI) / 2
      const s = Math.sin(ry)
      const c = Math.cos(ry)
      for (const off of [-0.45, 0.45]) {
        pane(0.5, 0.45, c * off + s * 1.27, 4.85, -s * off + c * 1.27, ry)
      }
      pane(0.6, 0.35, s * 0.87, 6.05, c * 0.87, ry)
      if (i !== 0) pane(0.9, 0.5, s * 1.77, 3.3, c * 1.77, ry)
    }
    this.glassMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: true, side: THREE.DoubleSide })
    this.glass = new THREE.Mesh(mergeWithColors(glassParts, glassColors), this.glassMaterial)
    this.group.add(this.glass)
  }

  /**
   * The ramp runs from the lip of the airlock down to the ground. Its length and angle are
   * solved from those two points rather than set by hand, so it always meets both.
   */
  _buildRamp() {
    const topY = 3.05
    const topZ = 2.68
    const footZ = 6.1
    const drop = topY - 0.06
    const run = footZ - topZ
    const length = Math.hypot(run, drop)
    const angle = Math.atan2(drop, run)

    const geo = new THREE.BoxGeometry(1.8, 0.14, length)
    geo.translate(0, 0, length / 2) // pivot at the hatch end
    const mat = new THREE.MeshStandardMaterial({ color: WOOD_RED, roughness: 0.75, metalness: 0 })
    this.ramp = new THREE.Mesh(geo, mat)
    this.ramp.position.set(0, topY, topZ)
    this.ramp.rotation.x = angle
    this.ramp.castShadow = true
    this.ramp.receiveShadow = true
    this.group.add(this.ramp)

    // Treads across it, and a lit strip down each edge.
    const treads = []
    const treadColors = []
    const steps = Math.max(3, Math.round(length / 0.55))
    for (let i = 1; i < steps; i++) {
      const t = new THREE.BoxGeometry(1.6, 0.05, 0.09)
      t.translate(0, 0.09, (length * i) / steps)
      treads.push(t)
      treadColors.push(new THREE.Color(TIMBER))
    }
    const treadMesh = new THREE.Mesh(mergeWithColors(treads, treadColors), hullMaterial())
    this.ramp.add(treadMesh)

    const strips = []
    const stripColors = []
    for (const dx of [-0.82, 0.82]) {
      const s = new THREE.BoxGeometry(0.1, 0.07, length - 0.15)
      s.translate(dx, 0.09, length / 2)
      strips.push(s)
      stripColors.push(new THREE.Color(TRIM))
    }
    this.stripMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: true })
    this.strips = new THREE.Mesh(mergeWithColors(strips, stripColors), this.stripMaterial)
    this.ramp.add(this.strips)

    // Astronauts appear and vanish a step short of the ground, at the foot of the ramp —
    // and on a first load they come out of the airlock at its top and walk down it.
    this.doorLocal = new THREE.Vector3(0, 0, footZ + 0.6)
    this.airlockLocal = new THREE.Vector3(0, topY + 0.02, topZ - 0.3)
  }

  _buildLights() {
    // Beacon on the mast.
    this.beaconMaterial = new THREE.MeshBasicMaterial({ color: 0xff5a4a, toneMapped: true })
    this.beacon = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), this.beaconMaterial)
    this.beacon.position.set(0, 7.55, 0)
    this.group.add(this.beacon)

    // Landing lights ringing the pad.
    const pads = []
    const padColors = []
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      const r = (this.footRadius || 3) + 1.5
      const l = new THREE.SphereGeometry(0.12, 8, 6)
      l.translate(Math.cos(a) * r, 0.12, Math.sin(a) * r)
      pads.push(l)
      padColors.push(new THREE.Color(0xffc878))
    }
    this.padMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: true })
    this.padLights = new THREE.Mesh(mergeWithColors(pads, padColors), this.padMaterial)
    this.group.add(this.padLights)

    // Scorched apron under the ship.
    const apron = new THREE.Mesh(
      new THREE.CircleGeometry((this.footRadius || 3) + 2.3, 32),
      new THREE.MeshStandardMaterial({ color: 0xd8cfbf, roughness: 1, transparent: true, opacity: 0.85 })
    )
    apron.rotation.x = -Math.PI / 2
    apron.position.y = 0.05
    apron.receiveShadow = true
    this.group.add(apron)
  }

  /** World position of the foot of the ramp — where astronauts appear and vanish. */
  shipDoor(out = new THREE.Vector3()) {
    // The first roster can arrive before the first frame, when the group's world matrix
    // is still the identity — and the door would be at the world origin, in the middle of
    // the colony, which is where a whole crew once appeared from.
    this.group.updateWorldMatrix(true, false)
    return out.copy(this.doorLocal).applyMatrix4(this.group.matrixWorld)
  }

  /** World position of the airlock at the top of the ramp. */
  shipAirlock(out = new THREE.Vector3()) {
    this.group.updateWorldMatrix(true, false)
    return out.copy(this.airlockLocal).applyMatrix4(this.group.matrixWorld)
  }

  update(dt, elapsed, night) {
    // Beacon: a double-blink, like a real aircraft strobe.
    // A warm lantern breathing on the finial, rather than a landing strobe.
    const glow = 0.6 + 0.4 * Math.sin(elapsed * 1.6)
    this.beaconMaterial.color.setRGB(2.6 * glow, 1.5 * glow, 0.55 * glow)

    const gain = 0.35 + night * 2.2
    this.padMaterial.color.setRGB(1.1 * gain, 0.78 * gain, 0.42 * gain)
    this.glassMaterial.color.setRGB(Math.max(0.95, 0.9 * gain), Math.max(0.85, 0.72 * gain), Math.max(0.65, 0.48 * gain))

    // Ramp strips brighten while anyone is walking on them.
    this.traffic = Math.max(0, this.traffic - dt * 1.5)
    const busy = Math.min(1, this.traffic)
    const pulse = 0.6 + 0.4 * Math.sin(elapsed * 4)
    const s = (0.5 + night * 1.2) * (1 + busy * pulse * 1.6)
    this.stripMaterial.color.setRGB(1.1 * s, 0.72 * s, 0.35 * s)
  }

  /** Called when an astronaut uses the ramp, so the lights react. */
  ping() {
    this.traffic = Math.min(2.5, this.traffic + 1)
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose()
        o.material.dispose()
      }
    })
    this.scene.remove(this.group)
  }
}

/**
 * Merge a set of geometries, baking one flat colour per part into vertex colours — plus the
 * roughness and metalness that colour implies, so a single merged hull can hold painted
 * panel, bare strut and glass and have each behave correctly under the environment map.
 */
function mergeWithColors(parts, colors) {
  parts.forEach((geo, i) => {
    const count = geo.attributes.position.count
    const arr = new Float32Array(count * 3)
    const surf = new Float32Array(count * 2)
    const c = colors[i]
    const s = SURFACE.get(colors[i].getHex()) || DEFAULT_SURFACE
    for (let k = 0; k < count; k++) {
      arr[k * 3] = c.r
      arr[k * 3 + 1] = c.g
      arr[k * 3 + 2] = c.b
      surf[k * 2] = s[0]
      surf[k * 2 + 1] = s[1]
    }
    geo.setAttribute('color', new THREE.BufferAttribute(arr, 3))
    geo.setAttribute('aSurface', new THREE.BufferAttribute(surf, 2))
    geo.deleteAttribute('uv')
    if (!geo.attributes.normal) geo.computeVertexNormals()
  })
  const merged = BufferGeometryUtils.mergeGeometries(parts, false)
  parts.forEach((g) => g.dispose())
  return merged
}

/** The hull material: per-vertex PBR, and double-sided so the engine bell and the airlock
 *  collar — both open tubes — show their insides instead of vanishing. */
function hullMaterial() {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.55,
    metalness: 0.22,
    side: THREE.DoubleSide,
    shadowSide: THREE.BackSide,
  })
  mat.onBeforeCompile = (shader) => {
    withCurve(shader)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n attribute vec2 aSurface;\n varying vec2 vSurface;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n vSurface = aSurface;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n varying vec2 vSurface;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurface.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurface.y;')
  }
  return mat
}
