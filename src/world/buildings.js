import * as THREE from 'three'
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js'
import { mulberry } from './planet.js'
import { ATLAS, CELL, atlasTexture, cellMask, part } from './kit.js'
import { J, box, cyl, cone, sphere, hipRoof, gableRoof } from './japan-kit.js'
import { withCurve } from '../core/curve.js'

/**
 * Colony buildings — one per thread, assembled out of KayKit's *Space Base Bits* (CC0) and
 * seeded from the thread's own id, so a given session always builds the same structure on
 * every reload and on every planet.
 *
 * The pack is a modular one, which is the whole reason the ten kinds below can stay short:
 * a habitat is a base module with a roof module on it, a workshop is the garage variant
 * with a rover parked outside. Every part shares one gradient atlas, so a nine-part
 * greenhouse still merges down to a single geometry and a single draw call.
 *
 * Three things ride on top of the pack's own art:
 *
 * 1. **Construction progress sinks the building into the ground.** The vertex stage lowers
 *    the whole structure and the fragment stage discards whatever ends up below the deck, so
 *    a thread's building rises as it grows without ever touching a vertex buffer — and what
 *    is on screen is always a *complete* building, part of it buried. Slicing the top off
 *    instead, which is what this used to do, guts a kit of closed shells: at two-thirds
 *    finished a biodome loses its entire dome and becomes an empty ring.
 * 2. **The accent is a repainted atlas cell.** Kay's gold trim band is cell 11 of the 8x4
 *    atlas; the fragment stage swaps its hue for the repo's accent while keeping the
 *    swatch's own light-to-dark gradient. One repo, one colour, no extra material.
 * 3. **PBR comes from the atlas too.** Roughness and metalness are looked up per cell, so
 *    the grey structural swatch behaves like brushed metal and the solar swatch like glass
 *    even though both arrive as flat colour in a single texture.
 */

/** Shared across every building, so night falling is one uniform write for the whole colony. */
export const buildingUniforms = {
  uNight: { value: 0 },
  /** Seconds, for anything that turns. One write drives every rotor in the colony. */
  uTime: { value: 0 },
  /**
   * A planet's colour on the hull. The neutral structural swatches lean toward this when
   * the amount is up — desert clay turns the same kit into adobe — and because it is
   * shared, switching planet re-themes every standing building with two writes and no
   * rebuild. Amount 0 is a true no-op, so the other worlds cost nothing.
   */
  uPlanetTint: { value: new THREE.Color(1, 1, 1) },
  uPlanetTintAmount: { value: 0 },
}

/**
 * Every structure is authored on the pack's 2-unit module grid and scaled once, here.
 *
 * The number is set against the crew, not the plot: an astronaut is about 1.1 units tall,
 * and a habitat you can see over is not a habitat. At 1.45 a base module clears the crew's
 * heads and a mast is three of them, while the widest footprint still leaves a walkable
 * gap at the plot's 4.4-unit slot spacing.
 */
const BUILDING_SCALE = 1.45
// Includes accessories and rotated corners. Ring slots have 2.15 m to the kerb.
export const BUILDING_RADIUS = 2

/** The top face of a base module — where roof modules and masts stack. */
const DECK = 1.0

/**
 * Surface response per atlas cell. The pack ships one material for everything; this is what
 * gives a colony made of it any specular variety at all under the environment map.
 *
 * Metalness is kept deliberately low almost everywhere. These are *painted* surfaces, and a
 * fully metallic one has no diffuse term at all — with only a soft sky to reflect, the grey
 * structural swatch is the largest surface in the pack and turns black the moment it is
 * treated as bare metal. A quarter is enough to pick up the horizon along an edge.
 *
 * Defaults are Kay's own (roughness 0.6, metalness 0) so an unlisted swatch still looks right.
 */
const SURFACE = {
  [CELL.WHITE]: [0.55, 0.0], // painted hull panel
  [CELL.GREY]: [0.46, 0.22], // structural frame — painted metal, not bare
  [CELL.SLATE]: [0.5, 0.3],
  [CELL.BLACK]: [0.6, 0.18],
  [CELL.ROCK]: [0.95, 0.0], // regolith and terrain chunks — never shiny
  [CELL.TRIM]: [0.42, 0.08], // painted trim, semi-gloss
  [CELL.RED]: [0.55, 0.04],
  [CELL.SOLAR_A]: [0.16, 0.7], // photovoltaic glass, and dark on purpose
  [CELL.SOLAR_B]: [0.16, 0.7],
}

const CELL_COUNT = ATLAS.cols * ATLAS.rows
const ROUGHNESS = new Float32Array(CELL_COUNT).fill(0.6)
const METALNESS = new Float32Array(CELL_COUNT).fill(0.0)
for (const [cell, [r, m]] of Object.entries(SURFACE)) {
  ROUGHNESS[cell] = r
  METALNESS[cell] = m
}

/** The one swatch the accent repaints, and the one that lights up after dark. */
const ACCENT_MASK = cellMask([CELL.TRIM])

/**
 * The swatches the planet tint is allowed to touch: the neutral hull and frame greys.
 * Everything with a colour of its own — trim, solar glass, the red — keeps it, or the
 * repaint flattens a building into a single-tone lump.
 */
const PLANET_TINT_MASK = cellMask([CELL.WHITE, CELL.GREY, CELL.SLATE])

// ── composition ───────────────────────────────────────────────────────────────────────

/**
 * A tiny placement helper. Parts are baked to the building's own frame as they are added,
 * each carrying a per-vertex emissive flag, so the whole lot merges into one buffer.
 */
class Composer {
  constructor() {
    this.parts = []
  }

  /**
   * @param {string} name  a node name from the kit
   * @param {object} [o]   `x`/`y`/`z` offset, `ry` yaw, `s` uniform scale, `emissive` 0..1
   */
  add(name, o = {}) {
    const geo = part(name, 'base', { solo: o.solo })
    const s = o.s ?? 1
    if (s !== 1) geo.scale(s, s, s)
    if (o.ry) geo.rotateY(o.ry)
    geo.translate(o.x || 0, o.y || 0, o.z || 0)

    const count = geo.attributes.position.count
    geo.setAttribute('aEmissive', new THREE.BufferAttribute(new Float32Array(count).fill(o.emissive || 0), 1))

    // Rotors turn in the vertex shader rather than as child meshes, so a turbine is still
    // one merged geometry and one draw call. Each spinning vertex carries the hub it turns
    // about and how fast, which is what lets one building hold several of them.
    const rate = o.spin || 0
    const spin = new Float32Array(count).fill(rate)
    const pivot = new Float32Array(count * 3)
    if (rate) {
      for (let i = 0; i < count; i++) {
        pivot[i * 3] = o.x || 0
        pivot[i * 3 + 1] = o.y || 0
        pivot[i * 3 + 2] = o.z || 0
      }
    }
    geo.setAttribute('aSpin', new THREE.BufferAttribute(spin, 1))
    geo.setAttribute('aPivot', new THREE.BufferAttribute(pivot, 3))

    this.parts.push(geo)
    return this
  }

  /**
   * Add generated geometry from japan-kit.js — already painted into its atlas cell and
   * placed — with the same per-vertex channels a kit part gets. Takes one geometry or a list.
   */
  addGeo(geoOrList, o = {}) {
    for (const geo of [].concat(geoOrList)) {
      const count = geo.attributes.position.count
      geo.setAttribute('aEmissive', new THREE.BufferAttribute(new Float32Array(count).fill(o.emissive || 0), 1))
      geo.setAttribute('aSpin', new THREE.BufferAttribute(new Float32Array(count), 1))
      geo.setAttribute('aPivot', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
      this.parts.push(geo)
    }
    return this
  }

  /** Scatter `count` copies of a part around a ring, jittered so it never reads as a pattern. */
  ring(name, count, radius, rand, o = {}) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rand() * 0.5
      const r = radius * (0.85 + rand() * 0.3)
      this.add(name, { ...o, x: Math.cos(a) * r, z: Math.sin(a) * r, ry: a + Math.PI / 2 })
    }
    return this
  }

  finish() {
    const merged = BufferGeometryUtils.mergeGeometries(this.parts, false)
    for (const p of this.parts) p.dispose()
    merged.computeBoundingBox()
    return merged
  }
}

const pick = (rand, list) => list[Math.floor(rand() * list.length)]

// ── the building catalogue ────────────────────────────────────────────────────────────

/**
 * Maxa World's office: every session is a workstation — roofless, so you can look down
 * and see who is at their desk. Each is a little Japanese corner: tatami, a shoji screen
 * behind, and a low table at the *front* (+z) with the screen facing out. A working
 * classmate walks to the seat just past that table edge, sits on a cushion and types —
 * see `seatFor` in colony.js.
 *
 * Kept compact and square, so the seat in front lands close to the table whichever way
 * the station is turned. Units are the kit's module grid; the building is scaled after.
 */

/** A laptop opened on a table top at height `y`, screen facing +z (the person sitting). */
function laptopOn(c, x, y, z, ry = 0) {
  c.addGeo(box(0.34, 0.025, 0.24, J.CHARCOAL, { x, y, z, ry }))
  const lid = box(0.34, 0.22, 0.02, J.CHARCOAL, { y: 0, rx: 0.32 })
  const panel = box(0.3, 0.18, 0.012, J.SKY, { y: 0.02, z: 0.012, rx: 0.32 })
  for (const g of [lid, panel]) {
    g.rotateY(ry)
    g.translate(x - Math.sin(ry) * 0.11, y + 0.025, z - Math.cos(ry) * 0.11)
  }
  c.addGeo(lid)
  c.addGeo(panel, { emissive: 1 })
}

/** A low chabudai table, top at y = 0.26, front edge at the front of the station. */
function lowTable(c, w = 0.95, d = 0.5, z = 0.45, cell = J.WOOD) {
  c.addGeo(box(w, 0.05, d, cell, { y: 0.21, z }))
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) c.addGeo(box(0.05, 0.21, 0.05, J.WOOD, { x: sx * (w / 2 - 0.06), z: z + sz * (d / 2 - 0.06) }))
}

/** Two or three shoji panels across the back: timber frame, paper that glows at night. */
function shojiBack(c, w = 1.4, h = 1.05, z = -0.62) {
  c.addGeo(box(w, 0.06, 0.08, J.WOOD, { y: h, z }))
  c.addGeo(box(w, 0.06, 0.08, J.WOOD, { y: 0.05, z }))
  const n = 3
  for (let i = 0; i <= n; i++) c.addGeo(box(0.05, h, 0.07, J.WOOD, { x: -w / 2 + (i * w) / n, y: 0.05, z }))
  c.addGeo(box(w - 0.04, h - 0.08, 0.02, J.TATAMI, { y: 0.09, z }), { emissive: 0.6 })
  for (let k = 1; k < 4; k++) c.addGeo(box(w, 0.02, 0.03, J.WOOD, { y: 0.09 + (k * (h - 0.08)) / 4, z: z + 0.02 }))
}

const tatami = (c, w = 1.4, d = 1.3) => {
  c.addGeo(box(w, 0.05, d, J.TATAMI, { z: -0.02 }))
  c.addGeo(box(w + 0.02, 0.055, 0.04, J.MOSS, { z: -0.02 + d / 2 }))
  c.addGeo(box(w + 0.02, 0.055, 0.04, J.MOSS, { z: -0.02 - d / 2 }))
}

const KINDS = {
  tatamiDesk(c, rand) {
    tatami(c)
    shojiBack(c)
    lowTable(c)
    laptopOn(c, 0, 0.26, 0.47)
    c.addGeo(cyl(0.05, 0.04, 0.08, J.WHITE, { x: 0.36, y: 0.26, z: 0.5, seg: 8 }))
    // A paper floor lamp in the corner.
    c.addGeo(cyl(0.03, 0.03, 0.5, J.WOOD, { x: -0.55, y: 0.05, z: -0.4, seg: 4 }))
    c.addGeo(cyl(0.13, 0.13, 0.32, J.TATAMI, { x: -0.55, y: 0.5, z: -0.4, seg: 8 }), { emissive: 1 })
    return 'Tatami desk'
  },

  kotatsu(c, rand) {
    tatami(c)
    shojiBack(c, 1.4, 0.9)
    // A kotatsu: the quilt in the department's colour, the table top over it.
    c.addGeo(box(1.0, 0.2, 0.66, J.ACCENT, { y: 0.05, z: 0.38 }))
    c.addGeo(box(0.86, 0.04, 0.54, J.WOOD, { y: 0.25, z: 0.38 }))
    laptopOn(c, -0.1, 0.29, 0.42)
    // A bowl of mikan.
    c.addGeo(cyl(0.1, 0.07, 0.05, J.WHITE, { x: 0.3, y: 0.29, z: 0.42, seg: 10 }))
    for (let i = 0; i < 3; i++) c.addGeo(sphere(0.045, J.CORAL, { x: 0.27 + (i % 2) * 0.06, y: 0.32 + (i === 2 ? 0.04 : 0), z: 0.4 + (i === 1 ? 0.04 : 0), seg: 6 }))
    return 'Kotatsu'
  },

  bonsaiDesk(c, rand) {
    tatami(c)
    shojiBack(c)
    lowTable(c, 1.05)
    // Two monitors on stands, both lit.
    for (const x of [-0.22, 0.22]) {
      c.addGeo(box(0.04, 0.16, 0.04, J.CHARCOAL, { x, y: 0.26, z: 0.32 }))
      c.addGeo(box(0.38, 0.24, 0.03, J.CHARCOAL, { x, y: 0.4, z: 0.32, ry: -x * 0.6 }))
      c.addGeo(box(0.34, 0.2, 0.012, J.SKY, { x, y: 0.42, z: 0.336, ry: -x * 0.6 }), { emissive: 1 })
    }
    c.addGeo(box(0.4, 0.02, 0.12, J.CHARCOAL, { y: 0.26, z: 0.56 }))
    // A bonsai in a shallow pot.
    c.addGeo(box(0.2, 0.06, 0.14, J.SLATE, { x: 0.52, y: 0.05, z: -0.35 }))
    c.addGeo(cyl(0.02, 0.03, 0.18, J.WOOD, { x: 0.52, y: 0.11, z: -0.35, seg: 5 }))
    c.addGeo(sphere(0.13, J.MOSS, { x: 0.5, y: 0.22, z: -0.35, sy: 0.6, seg: 7 }))
    c.addGeo(sphere(0.09, J.MOSS, { x: 0.6, y: 0.27, z: -0.32, sy: 0.6, seg: 7 }))
    return 'Bonsai desk'
  },

  cafe(c, rand) {
    // A little café corner: wooden floor, a noren in the accent colour, round table, coffee.
    c.addGeo(box(1.4, 0.05, 1.3, J.TIMBER, { z: -0.02 }))
    c.addGeo(box(1.4, 0.08, 0.08, J.WOOD, { y: 1.05, z: -0.62 }))
    for (const x of [-0.66, 0.66]) c.addGeo(box(0.07, 1.05, 0.07, J.WOOD, { x, z: -0.62 }))
    for (let i = 0; i < 3; i++) c.addGeo(box(0.42, 0.55, 0.02, J.ACCENT, { x: -0.44 + i * 0.44, y: 0.48, z: -0.6 }))
    c.addGeo(cyl(0.36, 0.36, 0.04, J.CEDAR, { y: 0.24, z: 0.4, seg: 16 }))
    c.addGeo(cyl(0.04, 0.06, 0.24, J.WOOD, { z: 0.4, seg: 6 }))
    laptopOn(c, -0.05, 0.28, 0.45)
    c.addGeo(cyl(0.045, 0.04, 0.09, J.WHITE, { x: 0.24, y: 0.28, z: 0.42, seg: 8 }))
    // A potted plant.
    c.addGeo(cyl(0.12, 0.09, 0.2, J.CORAL, { x: 0.5, y: 0.05, z: -0.35, seg: 8 }))
    c.addGeo(sphere(0.2, J.MOSS, { x: 0.5, y: 0.25, z: -0.35, seg: 7 }))
    return 'Café corner'
  },

  studyNook(c, rand) {
    tatami(c)
    // A low bookcase behind, a hanging scroll above it.
    c.addGeo(box(1.3, 0.55, 0.26, J.WOOD, { z: -0.55 }))
    for (let i = 0; i < 9; i++) {
      const cell = [J.RED, J.SKY, J.MOSS, J.CORAL, J.ACCENT, J.WHITE][i % 6]
      c.addGeo(box(0.08, 0.2 + (i % 3) * 0.03, 0.18, cell, { x: -0.55 + i * 0.13, y: 0.3, z: -0.5 }))
    }
    c.addGeo(box(0.4, 0.62, 0.02, J.WHITE, { y: 0.65, z: -0.66 }))
    c.addGeo(box(0.06, 0.4, 0.025, J.INK, { y: 0.75, z: -0.65 }))
    lowTable(c)
    laptopOn(c, 0.08, 0.26, 0.47)
    // A desk lamp, and a stack of books.
    c.addGeo(cyl(0.06, 0.07, 0.03, J.CHARCOAL, { x: -0.35, y: 0.26, z: 0.38, seg: 8 }))
    c.addGeo(cyl(0.015, 0.015, 0.25, J.CHARCOAL, { x: -0.35, y: 0.29, z: 0.38, seg: 4 }))
    c.addGeo(cone(0.09, 0.1, J.ACCENT, { x: -0.33, y: 0.48, z: 0.4, seg: 8 }), { emissive: 0.6 })
    for (let i = 0; i < 3; i++) c.addGeo(box(0.22, 0.04, 0.16, [J.RED, J.SKY, J.MOSS][i], { x: 0.38, y: 0.26 + i * 0.04, z: 0.38, ry: i * 0.2 }))
    return 'Study nook'
  },

  devStation(c, rand) {
    tatami(c)
    shojiBack(c, 1.4, 1.0)
    lowTable(c, 1.1, 0.52)
    // A wide curved monitor, a keyboard, and the office cat asleep on its own cushion.
    c.addGeo(box(0.05, 0.14, 0.05, J.CHARCOAL, { y: 0.26, z: 0.3 }))
    c.addGeo(box(0.62, 0.28, 0.03, J.CHARCOAL, { y: 0.38, z: 0.3 }))
    c.addGeo(box(0.58, 0.24, 0.012, J.GLASS, { y: 0.4, z: 0.317 }), { emissive: 1 })
    c.addGeo(box(0.42, 0.02, 0.13, J.WHITE, { y: 0.26, z: 0.55 }))
    c.addGeo(box(0.36, 0.06, 0.3, J.ACCENT, { x: 0.45, y: 0.05, z: -0.3 }))
    c.addGeo(sphere(0.13, J.CORAL, { x: 0.45, y: 0.11, z: -0.3, sy: 0.55, seg: 8 }))
    c.addGeo(sphere(0.07, J.CORAL, { x: 0.55, y: 0.17, z: -0.24, seg: 7 }))
    for (const s of [-1, 1]) c.addGeo(cone(0.03, 0.06, J.CORAL, { x: 0.55 + s * 0.035, y: 0.22, z: -0.24, seg: 4 }))
    return 'Dev station'
  },
}

/**
 * Maxa World's catalogue: a Japanese town, one building per thread. Every generator gets a
 * placer, a seeded RNG and the repo's accent, and draws from japan-kit.js — so the whole
 * structure still merges to one geometry. Windows are emissive: they read as warm paper by
 * day and glow after dark. The accent cell (J.ACCENT) carries the repo's own colour on
 * noren curtains, banners and signs, which is how a department's buildings read as one.
 *
 * Units are the kit's module grid (2 = one base module); the building is scaled after.
 */
export const TOWN_KINDS = {
  machiya(c, rand) {
    // Two-storey townhouse office: timber frame, lattice front, noren over the door.
    const w = 1.9
    const d = 1.5
    c.addGeo(box(w + 0.1, 0.14, d + 0.1, J.STEEL))
    c.addGeo(box(w, 0.95, d, J.CREAM, { y: 0.14 }))
    for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) c.addGeo(cyl(0.06, 0.06, 1.9, J.WOOD, { x, z, seg: 4 }))
    c.addGeo(box(w * 0.7, 0.42, 0.04, J.TATAMI, { y: 0.5, z: d / 2 + 0.01 }), { emissive: 1 })
    for (let i = 0; i < 7; i++) c.addGeo(box(0.03, 0.46, 0.05, J.WOOD, { x: -w * 0.33 + i * w * 0.11, y: 0.48, z: d / 2 + 0.03 }))
    c.addGeo(box(0.5, 0.28, 0.03, J.ACCENT, { x: w * 0.3, y: 0.74, z: d / 2 + 0.05 }))
    c.addGeo(hipRoof(w + 0.5, d + 0.5, 0.32, J.SLATE, { y: 1.09, ridge: 0.5 }))
    c.addGeo(box(w * 0.82, 0.62, d * 0.8, J.CREAM, { y: 1.2 }))
    c.addGeo(box(w * 0.6, 0.26, 0.04, J.TATAMI, { y: 1.45, z: d * 0.4 + 0.01 }), { emissive: 1 })
    c.addGeo(hipRoof(w * 0.82 + 0.45, d * 0.8 + 0.45, 0.42, J.SLATE, { y: 1.82, ridge: 0.45 }))
    // A vertical shop sign on the corner post.
    c.addGeo(box(0.1, 0.62, 0.22, J.ACCENT, { x: -w / 2 - 0.1, y: 0.95, z: d / 2 - 0.1 }), { emissive: 0.4 })
    if (rand() > 0.4) c.addGeo(cyl(0.1, 0.1, 0.18, J.RED, { x: w * 0.42, y: 0.82, z: d / 2 + 0.12, seg: 8 }), { emissive: 1 })
    return 'Machiya office'
  },

  pagoda(c, rand) {
    // Three tiers, each a little smaller, under flared roofs; a finial on top.
    const tiers = 3
    let y = 0
    c.addGeo(box(1.5, 0.16, 1.5, J.STEEL))
    y = 0.16
    for (let i = 0; i < tiers; i++) {
      const s = 1.05 - i * 0.2
      c.addGeo(box(s, 0.5, s, i === 0 ? J.RED : J.CREAM, { y }))
      c.addGeo(box(s * 0.7, 0.22, 0.04, J.TATAMI, { y: y + 0.16, z: s / 2 + 0.01 }), { emissive: 1 })
      y += 0.5
      c.addGeo(hipRoof(s + 0.75, s + 0.75, 0.26, J.SLATE, { y, ridge: 0, lift: 0.14 }))
      y += 0.2
    }
    c.addGeo(cyl(0.035, 0.05, 0.7, J.ACCENT, { y, seg: 6 }), { emissive: 0.3 })
    for (let i = 0; i < 3; i++) c.addGeo(cyl(0.1 - i * 0.015, 0.1 - i * 0.015, 0.03, J.ACCENT, { y: y + 0.18 + i * 0.13, seg: 8 }))
    return 'Pagoda'
  },

  kura(c, rand) {
    // Storehouse: thick white walls over a dark tiled skirt, small barred windows.
    c.addGeo(box(1.7, 0.12, 1.3, J.STEEL))
    c.addGeo(box(1.5, 0.38, 1.1, J.CHARCOAL, { y: 0.12 }))
    c.addGeo(box(1.5, 0.85, 1.1, J.WHITE, { y: 0.5 }))
    c.addGeo(box(0.3, 0.3, 0.05, J.INK, { x: 0.35, y: 0.95, z: 0.56 }))
    c.addGeo(box(0.3, 0.3, 0.05, J.INK, { x: -0.35, y: 0.95, z: 0.56 }))
    c.addGeo(box(0.5, 0.62, 0.06, J.WOOD, { y: 0.12, z: 0.56 }))
    c.addGeo(box(0.42, 0.14, 0.03, J.ACCENT, { y: 0.88, z: 0.6 }))
    c.addGeo(gableRoof(1.85, 1.45, 0.48, J.SLATE, { y: 1.35 }))
    c.addGeo(box(1.9, 0.07, 0.12, J.WHITE, { y: 1.8 }))
    if (rand() > 0.5) c.addGeo(cyl(0.15, 0.17, 0.32, J.TIMBER, { x: 1.05, z: 0.5, seg: 8 }))
    return 'Storehouse'
  },

  shop(c, rand) {
    // Corner shop: big glazed front under a striped accent awning, a vending machine outside.
    c.addGeo(box(1.8, 0.1, 1.3, J.STEEL))
    c.addGeo(box(1.6, 1.15, 1.1, J.CREAM, { y: 0.1 }))
    c.addGeo(box(1.2, 0.6, 0.04, J.SKY, { y: 0.25, z: 0.56 }), { emissive: 0.8 })
    c.addGeo(box(1.7, 0.06, 0.5, J.ACCENT, { y: 0.98, z: 0.78, rx: 0.32 }))
    c.addGeo(box(1.3, 0.24, 0.04, J.WHITE, { y: 1.0, z: 0.57 }), { emissive: 0.6 })
    c.addGeo(box(1.75, 0.1, 1.25, J.CHARCOAL, { y: 1.25 }))
    c.addGeo(box(0.34, 0.68, 0.3, rand() > 0.5 ? J.RED : J.GLASS, { x: 1.0, y: 0.1, z: 0.55 }))
    c.addGeo(box(0.24, 0.3, 0.02, J.WHITE, { x: 1.0, y: 0.42, z: 0.71 }), { emissive: 1 })
    if (rand() > 0.4) c.addGeo(cyl(0.12, 0.12, 0.6, J.STEEL, { x: -1.05, y: 0.1, z: 0.6, seg: 6 }))
    return 'Corner shop'
  },

  teahouse(c, rand) {
    // Open tea pavilion on a timber deck: posts, a low roof, a red bench and parasol.
    c.addGeo(box(1.9, 0.22, 1.5, J.TIMBER))
    c.addGeo(box(1.3, 0.04, 1.0, J.TATAMI, { y: 0.22 }))
    for (const x of [-0.75, 0.75]) for (const z of [-0.55, 0.55]) c.addGeo(cyl(0.05, 0.05, 0.95, J.WOOD, { x, z, y: 0.22, seg: 4 }))
    c.addGeo(box(1.5, 0.5, 0.05, J.TATAMI, { y: 0.5, z: -0.55 }), { emissive: 1 })
    c.addGeo(hipRoof(2.2, 1.85, 0.42, J.SLATE, { y: 1.15, ridge: 0.3 }))
    c.addGeo(box(0.9, 0.08, 0.32, J.RED, { x: 0.15, y: 0.3, z: 0.95 }))
    c.addGeo(box(0.9, 0.22, 0.05, J.WOOD, { x: 0.15, y: 0.08, z: 0.95 }))
    c.addGeo(cyl(0.02, 0.02, 1.0, J.WOOD, { x: -0.75, y: 0.22, z: 0.95, seg: 4 }))
    c.addGeo(cone(0.55, 0.22, J.RED, { x: -0.75, y: 1.12, z: 0.95, seg: 10 }))
    return 'Tea house'
  },

  office(c, rand) {
    // A modern little office block: glass bands, a rooftop garden, the repo's sign on top.
    const floors = 2 + Math.floor(rand() * 2)
    c.addGeo(box(1.6, 0.1, 1.4, J.STEEL))
    for (let i = 0; i < floors; i++) {
      c.addGeo(box(1.4, 0.18, 1.2, J.WHITE, { y: 0.1 + i * 0.62 }))
      c.addGeo(box(1.32, 0.44, 1.12, J.GLASS, { y: 0.28 + i * 0.62 }), { emissive: 0.9 })
    }
    const top = 0.1 + floors * 0.62
    c.addGeo(box(1.4, 0.12, 1.2, J.WHITE, { y: top }))
    c.addGeo(box(1.2, 0.08, 1.0, J.MOSS, { y: top + 0.12 }))
    for (let i = 0; i < 3; i++) c.addGeo(sphere(0.14 + rand() * 0.05, J.MOSS, { x: -0.4 + i * 0.4, y: top + 0.18, z: (rand() - 0.5) * 0.5, seg: 6 }))
    c.addGeo(box(0.9, 0.3, 0.06, J.ACCENT, { y: top + 0.2, z: 0.62 }), { emissive: 0.7 })
    return 'Studio office'
  },

  shrine(c, rand) {
    // A small shrine: vermilion torii in front, the hall behind on a stone base.
    c.addGeo(box(1.3, 0.2, 1.0, J.STEEL, { z: -0.35 }))
    c.addGeo(box(1.0, 0.6, 0.75, J.WOOD, { y: 0.2, z: -0.35 }))
    c.addGeo(box(0.6, 0.4, 0.04, J.TATAMI, { y: 0.3, z: 0.03 }), { emissive: 1 })
    c.addGeo(gableRoof(1.45, 1.2, 0.5, J.SLATE, { y: 0.8, z: -0.35 }))
    c.addGeo(box(0.16, 0.06, 0.16, J.ACCENT, { y: 1.3, z: -0.35 }))
    // Torii: two posts, a lintel and the upswept top beam.
    const tz = 0.85
    for (const x of [-0.55, 0.55]) c.addGeo(cyl(0.06, 0.07, 1.15, J.RED, { x, z: tz, seg: 8 }))
    c.addGeo(box(1.35, 0.08, 0.1, J.RED, { y: 0.88, z: tz }))
    c.addGeo(box(1.6, 0.1, 0.14, J.INK, { y: 1.13, z: tz }))
    c.addGeo(box(0.12, 0.2, 0.05, J.ACCENT, { y: 0.92, z: tz + 0.06 }))
    return 'Shrine'
  },

  yatai(c, rand) {
    // A ramen cart: timber counter, a cloth roof, red lanterns, a stool or two.
    c.addGeo(box(1.5, 0.55, 0.8, J.TIMBER, { y: 0.12 }))
    for (const x of [-0.45, 0.45]) c.addGeo(cyl(0.16, 0.16, 0.06, J.INK, { x, y: 0.12, z: 0.42, rx: Math.PI / 2, seg: 10 }))
    c.addGeo(box(1.6, 0.06, 0.4, J.WOOD, { y: 0.67, z: 0.4 }))
    for (const x of [-0.7, 0.7]) c.addGeo(cyl(0.03, 0.03, 0.75, J.WOOD, { x, y: 0.67, z: -0.3, seg: 4 }))
    c.addGeo(box(1.7, 0.05, 1.1, J.ACCENT, { y: 1.42, z: 0.05, rx: -0.12 }))
    c.addGeo(box(1.5, 0.3, 0.03, J.ACCENT, { y: 1.12, z: 0.55 }))
    for (const x of [-0.5, 0, 0.5]) c.addGeo(sphere(0.11, J.RED, { x, y: 0.95, z: 0.62, sy: 1.25, seg: 8 }), { emissive: 1 })
    for (const x of [-0.4, 0.4]) c.addGeo(cyl(0.12, 0.12, 0.36, J.RED, { x, z: 0.95, seg: 8 }))
    return 'Ramen stall'
  },

  school(c, rand) {
    // A long school wing with a clock tower in the middle.
    c.addGeo(box(2.2, 0.1, 1.1, J.STEEL))
    c.addGeo(box(2.0, 1.0, 0.9, J.CREAM, { y: 0.1 }))
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 2; j++) c.addGeo(box(0.32, 0.22, 0.04, J.SKY, { x: -0.75 + i * 0.5, y: 0.25 + j * 0.42, z: 0.46 }), { emissive: 0.8 })
    }
    c.addGeo(box(2.1, 0.08, 1.0, J.CHARCOAL, { y: 1.1 }))
    c.addGeo(box(0.6, 0.75, 0.6, J.CREAM, { y: 1.18 }))
    c.addGeo(cyl(0.2, 0.2, 0.04, J.WHITE, { y: 1.55, z: 0.31, rx: Math.PI / 2, seg: 14 }), { emissive: 0.6 })
    c.addGeo(box(0.03, 0.15, 0.02, J.INK, { y: 1.55, z: 0.34 }))
    c.addGeo(hipRoof(0.85, 0.85, 0.35, J.SLATE, { y: 1.93, ridge: 0 }))
    c.addGeo(box(0.6, 0.16, 0.04, J.ACCENT, { y: 0.98, z: 0.47 }))
    return 'School'
  },

  garden(c, rand) {
    // A zen garden: raked gravel, standing stones, a lantern, a small red bridge over a pond.
    c.addGeo(box(2.0, 0.06, 1.6, J.GRAVEL))
    c.addGeo(box(0.9, 0.03, 0.6, J.GLASS, { x: 0.35, y: 0.06, z: 0.35 }), { emissive: 0.2 })
    c.addGeo(box(0.16, 0.08, 0.75, J.RED, { x: 0.35, y: 0.14, z: 0.35, ry: Math.PI / 2 }))
    for (let i = 0; i < 3; i++) c.addGeo(sphere(0.16 + rand() * 0.12, J.STEEL, { x: -0.6 + rand() * 0.3, z: -0.5 + i * 0.35, sy: 0.7, seg: 6 }))
    c.addGeo(box(0.3, 0.1, 0.3, J.STEEL, { x: -0.6, z: 0.5 }))
    c.addGeo(cyl(0.05, 0.06, 0.42, J.STEEL, { x: -0.6, y: 0.1, z: 0.5, seg: 6 }))
    c.addGeo(box(0.22, 0.2, 0.22, J.TATAMI, { x: -0.6, y: 0.52, z: 0.5 }), { emissive: 1 })
    c.addGeo(cone(0.26, 0.18, J.STEEL, { x: -0.6, y: 0.72, z: 0.5, seg: 6 }))
    c.addGeo(sphere(0.32, J.MOSS, { x: 0.7, z: -0.45, sy: 0.8, seg: 8 }))
    c.addGeo(box(0.5, 0.5, 0.05, J.ACCENT, { x: 0.85, y: 0.06, z: 0.75 }))
    return 'Zen garden'
  },

  tower(c, rand) {
    // A Tokyo office tower for the skyline: banded glass floors, a crown, a red air light.
    const floors = 8 + Math.floor(rand() * 9)
    const w = 1.3 + rand() * 0.5
    const d = 1.1 + rand() * 0.4
    const glass = rand() > 0.5 ? J.GLASS : J.SKY
    const frame = rand() > 0.5 ? J.WHITE : J.STEEL
    c.addGeo(box(w + 0.1, 0.2, d + 0.1, J.CHARCOAL))
    for (let i = 0; i < floors; i++) {
      const y = 0.2 + i * 0.36
      c.addGeo(box(w, 0.08, d, frame, { y }))
      c.addGeo(box(w - 0.04, 0.28, d - 0.04, glass, { y: y + 0.08 }), { emissive: 0.9 })
    }
    const top = 0.2 + floors * 0.36
    c.addGeo(box(w * 0.7, 0.3, d * 0.7, frame, { y: top }))
    c.addGeo(cyl(0.02, 0.02, 0.6, J.STEEL, { y: top + 0.3, seg: 4 }))
    c.addGeo(sphere(0.06, J.RED, { y: top + 0.9, seg: 6 }), { emissive: 1 })
    return 'Office tower'
  },

  tvTower(c, rand) {
    // A red-and-white lattice tower in the manner of the city's landmarks: tapering legs,
    // two observation decks, an antenna mast.
    const bands = 10
    for (let i = 0; i < bands; i++) {
      const t = i / bands
      const r = 1.3 * (1 - t) ** 1.6 + 0.12
      const h = 0.62
      c.addGeo(cyl(r * 0.86, r, h, i % 2 ? J.WHITE : J.RED, { y: i * h, seg: 4, ry: Math.PI / 4 }))
    }
    c.addGeo(cyl(0.55, 0.55, 0.32, J.WHITE, { y: 2.4, seg: 10 }), { emissive: 0.8 })
    c.addGeo(cyl(0.32, 0.32, 0.22, J.WHITE, { y: 4.6, seg: 10 }), { emissive: 0.8 })
    c.addGeo(cyl(0.05, 0.1, 2.2, J.RED, { y: 6.2, seg: 6 }))
    c.addGeo(sphere(0.07, J.RED, { y: 8.4, seg: 6 }), { emissive: 1 })
    return 'TV tower'
  },
}

const KIND_IDS = Object.keys(KINDS)

// ── the reveal shader ─────────────────────────────────────────────────────────────────

/**
 * Everything the atlas makes possible, in one `onBeforeCompile`.
 *
 * Progress lowers the building and discards whatever falls below ground, with the band just
 * above that line painted in the accent — the "under construction" glow.
 * The accent also replaces the gold trim swatch outright, and per-cell roughness and
 * metalness turn one flat texture into a surface with metal, paint and glass in it.
 */
function decorate(material, uniforms) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    withCurve(shader)

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         attribute float aEmissive;
         attribute float aSpin;
         attribute vec3 aPivot;
         varying float vEmissive;
         varying vec2 vAtlasUv;
         varying float vLocalY;
         uniform float uProgress;
         uniform float uMaxY;
         uniform float uMinY;
         uniform float uTime;

         // Turn a point about the Z axis through a hub. The pack's rotors are modelled as
         // vertical discs facing along Z, which is the axis a wind turbine actually turns on.
         vec3 botSpin( vec3 p, vec3 hub, float angle ) {
           vec3 r = p - hub;
           float s = sin( angle );
           float c = cos( angle );
           return hub + vec3( r.x * c - r.y * s, r.x * s + r.y * c, r.z );
         }`
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
         if ( aSpin > 0.0 ) objectNormal = botSpin( objectNormal, vec3( 0.0 ), uTime * aSpin );`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vEmissive = aEmissive;
         // Our own copy of the UV: three renames its map varying between versions, and the
         // cell lookup below has to survive that.
         vAtlasUv = uv;
         if ( aSpin > 0.0 ) transformed = botSpin( transformed, aPivot, uTime * aSpin );
         // Measured *after* the rotor has turned, so a blade sweeping past the ground line
         // is revealed and hidden by the same rule as everything else.
         vLocalY = transformed.y;
         // The whole structure is lowered into the ground, and the fragment stage throws
         // away whatever ends up below the deck. What is on screen is therefore always a
         // *complete* building, part of it buried — never a sliced one.
         transformed.y -= ( 1.0 - uProgress ) * ( uMaxY - uMinY );`
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying float vEmissive;
         varying vec2 vAtlasUv;
         varying float vLocalY;
         uniform float uProgress;
         uniform float uMaxY;
         uniform float uMinY;
         uniform vec3 uAccent;
         uniform float uNight;
         uniform vec3 uPlanetTint;
         uniform float uPlanetTintAmount;
         uniform float uCellAccent[ ${CELL_COUNT} ];
         uniform float uCellPlanetTint[ ${CELL_COUNT} ];
         uniform float uCellRoughness[ ${CELL_COUNT} ];
         uniform float uCellMetalness[ ${CELL_COUNT} ];

         // Which swatch of the 8x4 gradient atlas this fragment landed in.
         int atlasCell() {
           int cx = int( clamp( floor( vAtlasUv.x * ${ATLAS.cols}.0 ), 0.0, ${ATLAS.cols - 1}.0 ) );
           int cy = int( clamp( floor( vAtlasUv.y * ${ATLAS.rows}.0 ), 0.0, ${ATLAS.rows - 1}.0 ) );
           return cy * ${ATLAS.cols} + cx;
         }`
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
         // Ground level, in the building's own frame, as it sinks. Measured from the
         // geometry's real floor rather than from zero: a few parts of the kit — a rover's
         // wheels, a crate's skids — sit a little proud of it, and testing against zero
         // would cut them off a building that is otherwise finished.
         float ground = uMinY + ( 1.0 - uProgress ) * ( uMaxY - uMinY );
         if ( vLocalY < ground - 0.001 ) discard;
         int cell = atlasCell();`
      )
      // The accent repaint. Luminance carries the swatch's own gradient across, so the trim
      // keeps its shading instead of going flat the moment it changes colour.
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         // The planet's own colour on the neutral hull swatches, before the accent gets
         // its say — same luminance trick, so panels keep their shading as they change.
         float tintAmount = uCellPlanetTint[ cell ] * uPlanetTintAmount;
         if ( tintAmount > 0.0 ) {
           float tintLum = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
           diffuseColor.rgb = mix( diffuseColor.rgb, uPlanetTint * clamp( tintLum * 1.9, 0.3, 1.5 ), tintAmount );
         }
         float accentAmount = uCellAccent[ cell ];
         if ( accentAmount > 0.0 ) {
           float lum = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
           diffuseColor.rgb = mix( diffuseColor.rgb, uAccent * clamp( lum * 1.9, 0.3, 1.5 ), accentAmount );
         }`
      )
      // Per-cell PBR: painted panels, brushed metal and photovoltaic glass in one texture.
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = uCellRoughness[ cell ];')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = uCellMetalness[ cell ];')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
         // Lamps and beacons, flagged per vertex when the recipe placed them.
         totalEmissiveRadiance += diffuseColor.rgb * vEmissive * ( 0.25 + uNight * 2.4 );
         // Window strips and trim come on after dark, in the repo's own colour.
         totalEmissiveRadiance += uAccent * uCellAccent[ cell ] * uNight * 1.15;
         // The construction line: a bright band riding just above the ground it rises from.
         float band = 1.0 - smoothstep( 0.0, 0.22, vLocalY - ground );
         totalEmissiveRadiance += uAccent * band * ( 1.0 - step( 0.999, uProgress ) ) * 1.5;`
      )
  }
  return material
}

/**
 * Shadows are rendered with three's own depth material, which knows nothing about the
 * sink — so without this a building at ten percent still casts its finished silhouette from
 * its finished position. The depth pass gets the same offset and the same discard, reading
 * the very same uniform objects.
 */
function depthMaterial(uniforms) {
  const mat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    withCurve(shader)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         attribute float aSpin;
         attribute vec3 aPivot;
         varying float vLocalY;
         uniform float uProgress;
         uniform float uMaxY;
         uniform float uMinY;
         uniform float uTime;

         vec3 botSpin( vec3 p, vec3 hub, float angle ) {
           vec3 r = p - hub;
           float s = sin( angle );
           float c = cos( angle );
           return hub + vec3( r.x * c - r.y * s, r.x * s + r.y * c, r.z );
         }`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         if ( aSpin > 0.0 ) transformed = botSpin( transformed, aPivot, uTime * aSpin );
         vLocalY = transformed.y;
         transformed.y -= ( 1.0 - uProgress ) * ( uMaxY - uMinY );`
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying float vLocalY;
         uniform float uProgress;
         uniform float uMaxY;
         uniform float uMinY;`
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
         if ( vLocalY < uMinY + ( 1.0 - uProgress ) * ( uMaxY - uMinY ) - 0.001 ) discard;`
      )
  }
  return mat
}

/**
 * Build one structure. `seed` is derived from the thread id, so the same session always
 * gets the same building; `kind` can be forced, otherwise the seed picks it.
 *
 * Requires `loadKit()` to have resolved — boot awaits it before the first roster arrives.
 */
export function createBuilding({ seed = 1, accent = 0xc96442, kind = null } = {}) {
  const rand = mulberry(seed)
  const chosen = kind && KINDS[kind] ? kind : KIND_IDS[Math.floor(rand() * KIND_IDS.length)]

  const c = new Composer()
  const label = KINDS[chosen](c, rand, accent)
  const geo = c.finish()
  let radius = 0
  const positions = geo.getAttribute('position')
  for (let i = 0; i < positions.count; i++) {
    radius = Math.max(radius, Math.hypot(positions.getX(i), positions.getZ(i)))
  }
  // Fit the complete recipe, including its barrels/rover, at any yaw. Measuring only
  // the X/Z bounds missed corners and left accessories hanging beyond the deck.
  const scale = Math.min(BUILDING_SCALE, BUILDING_RADIUS / Math.max(radius, 0.001))
  geo.scale(scale, scale, scale)
  // `scale()` transforms position and normal and nothing else, so a custom attribute that
  // holds a *position* has to be taken along by hand. Miss this and a rotor turns about a
  // hub left behind at the unscaled height — the blades orbit a point below themselves.
  const pivot = geo.getAttribute('aPivot')
  if (pivot) {
    for (let i = 0; i < pivot.count * 3; i++) pivot.array[i] *= scale
    pivot.needsUpdate = true
  }
  geo.computeBoundingBox()
  const height = geo.boundingBox.max.y
  const footprint = Math.max(
    Math.abs(geo.boundingBox.max.x),
    Math.abs(geo.boundingBox.min.x),
    Math.abs(geo.boundingBox.max.z),
    Math.abs(geo.boundingBox.min.z)
  )

  // One uniform block, shared by the surface pass and the shadow pass.
  const uniforms = {
    uProgress: { value: 1 },
    uMaxY: { value: height },
    uMinY: { value: geo.boundingBox.min.y },
    uAccent: { value: new THREE.Color(accent) },
    uNight: buildingUniforms.uNight,
    uTime: buildingUniforms.uTime,
    uPlanetTint: buildingUniforms.uPlanetTint,
    uPlanetTintAmount: buildingUniforms.uPlanetTintAmount,
    uCellAccent: { value: ACCENT_MASK },
    uCellPlanetTint: { value: PLANET_TINT_MASK },
    uCellRoughness: { value: ROUGHNESS },
    uCellMetalness: { value: METALNESS },
  }

  const material = decorate(
    // Maxa World's workstations are matte timber, paper and tatami: Lambert keeps the atlas,
    // the department accent and the night glow (decorate() patches chunks Lambert shares),
    // and drops the PBR terms they never showed. The per-cell roughness/metalness patches
    // simply find nothing to replace.
    new THREE.MeshLambertMaterial({
      map: atlasTexture(),
      emissive: 0x000000, // additions in the shader are the only emission
      // Single-sided, unlike the procedural buildings this replaced.
      //
      // The pack's models are closed solids, so there is nothing to see through — and being
      // closed is exactly why they must not be drawn double-sided. They are modelled as
      // stacked boxes, which leaves a floor and the ceiling under it sharing a plane all
      // over the kit: a landing pad and the lander standing on it put 38 up-facing and 17
      // down-facing triangles at one height. Drawn double-sided both halves of every such
      // pair rasterise at identical depth and the winner is decided by floating-point
      // noise, which is a whole colony of surfaces flickering. Back-face culling throws the
      // downward half away before it can fight.
      side: THREE.FrontSide,
    }),
    uniforms
  )

  const mesh = new THREE.Mesh(geo, material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  const depth = depthMaterial(uniforms)
  depth.side = THREE.BackSide
  mesh.customDepthMaterial = depth

  mesh.userData.kind = chosen
  mesh.userData.label = label
  mesh.userData.height = height
  mesh.userData.footprint = footprint
  mesh.userData.uniforms = uniforms
  mesh.userData.progress = 1
  mesh.userData.setProgress = (p) => {
    const v = THREE.MathUtils.clamp(p, 0, 1)
    mesh.userData.progress = v
    uniforms.uProgress.value = v
    mesh.visible = v > 0.02
  }

  return mesh
}

/** Scaffolding around anything still going up. One instanced mesh for the whole colony. */
export class Scaffolds {
  constructor(scene, capacity = 256) {
    const geo = new THREE.CylinderGeometry(0.045, 0.045, 1, 5)
    geo.translate(0, 0.5, 0) // pivot at the foot, so scaling grows it upward
    this.mesh = new THREE.InstancedMesh(
      geo,
      new THREE.MeshStandardMaterial({ color: 0xb08d52, roughness: 0.85, flatShading: true }),
      capacity
    )
    this.mesh.castShadow = true
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    scene.add(this.mesh)
    this.scene = scene
    this.capacity = capacity
    this._dummy = new THREE.Object3D()
  }

  /** `sites` are `{ x, y, z, radius, height }` for every building not yet finished. */
  update(sites) {
    const d = this._dummy
    let n = 0
    for (const site of sites) {
      for (let i = 0; i < 4 && n < this.capacity; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.78
        const x = site.x + Math.cos(a) * site.radius
        const z = site.z + Math.sin(a) * site.radius
        if (site.contains && !site.contains(x, z)) continue
        d.position.set(x, site.y, z)
        d.rotation.set(0, a, 0)
        d.scale.set(1, Math.max(0.4, site.height), 1)
        d.updateMatrix()
        this.mesh.setMatrixAt(n++, d.matrix)
      }
    }
    this.mesh.count = n
    this.mesh.instanceMatrix.needsUpdate = true
  }

  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.scene.remove(this.mesh)
  }
}

/**
 * Maxa World's town: the machiya, pagodas, shrines and shops of TOWN_KINDS, placed round the
 * office and merged into ONE mesh — so the whole skyline is a single draw call, with the
 * same atlas, night-glowing windows and planet tint as every workstation.
 *
 * `items` is a list of `{ kind, x, y, z, ry, s, seed }` in world space. Returns the mesh,
 * or null when there is nothing to place.
 */
export function createTownMesh(items, accent = 0xd8503a) {
  const parts = []
  const names = Object.keys(TOWN_KINDS)
  for (const it of items) {
    const c = new Composer()
    const kind = TOWN_KINDS[it.kind] ? it.kind : names[(it.seed >>> 0) % names.length]
    TOWN_KINDS[kind](c, mulberry(it.seed || 1))
    const geo = c.finish()
    const s = it.s ?? BUILDING_SCALE * 1.5
    geo.scale(s, s, s)
    geo.rotateY(it.ry || 0)
    geo.translate(it.x, it.y || 0, it.z)
    parts.push(geo)
  }
  if (!parts.length) return null
  const geo = BufferGeometryUtils.mergeGeometries(parts, false)
  parts.forEach((g) => g.dispose())
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  let nearest = Infinity
  let farthest = 0
  for (const it of items) {
    const r = Math.hypot(it.x, it.z)
    nearest = Math.min(nearest, r)
    farthest = Math.max(farthest, r)
  }
  // Haze starts a little past the nearest house and is full by the farthest.
  const hazeRange = new THREE.Vector2(nearest + 10, Math.max(nearest + 30, farthest))

  // The town is seen from across the office, not up close: Lambert over the same atlas, with
  // the windows' night glow carried over, costs a fraction of the workstations' full PBR.
  const material = new THREE.MeshLambertMaterial({ map: atlasTexture(), side: THREE.FrontSide })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = buildingUniforms.uNight
    withCurve(shader)
    shader.uniforms.uHazeR = { value: hazeRange }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aEmissive;
        varying float vEmissive;
        varying float vTownR;`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        vEmissive = aEmissive;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTownR = length( ( modelMatrix * vec4( transformed, 1.0 ) ).xz );`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uNight;
        uniform vec2 uHazeR;
        varying float vEmissive;
        varying float vTownR;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * vEmissive * ( 0.25 + uNight * 2.4 );`)
      // Maxa World: aerial perspective. The farther a house stands from the office, the
      // more its colour gives way to a pale, cool haze, so the ring of town frames the
      // departments instead of competing with them.
      .replace('#include <fog_fragment>', `{
          float h = smoothstep( uHazeR.x, uHazeR.y, vTownR );
          float lum = dot( gl_FragColor.rgb, vec3( 0.299, 0.587, 0.114 ) );
          vec3 haze = mix( vec3( lum ) * vec3( 0.96, 0.98, 1.06 ), vec3( 0.80, 0.83, 0.92 ), 0.35 * ( 1.0 - uNight ) );
          gl_FragColor.rgb = mix( gl_FragColor.rgb, haze, h * 0.6 );
        }
        #include <fog_fragment>`)
  }
  void accent
  const mesh = new THREE.Mesh(geo, material)
  mesh.name = 'town'
  mesh.castShadow = false
  mesh.receiveShadow = true
  return mesh
}
