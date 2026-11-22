import * as THREE from 'three'
import { ATLAS } from './kit.js'

/**
 * Maxa World's building blocks: boxes, hip and gable roofs, posts and discs, generated in
 * code but painted out of the *same* gradient atlas as the space kit.
 *
 * That is the whole trick. The building shader reads a vertex's atlas cell from its UV, so a
 * generated part that points its UVs into a cell gets that cell's colour, its PBR response,
 * the repo accent (cell 11) and the night glow exactly as a modelled part would — and still
 * merges with the rest of the building into one geometry and one draw call.
 *
 * Within a cell the atlas runs light at the top to dark at the bottom, so each part maps its
 * own height onto that ramp: the top of a wall catches the light, its foot sits in shade.
 */

/** Atlas cells by what Maxa World uses them for. Indices are `row * 8 + column`. */
export const J = {
  INK: 0, // near-black
  WHITE: 1, // plaster
  STEEL: 2,
  SLATE: 3, // dark roof tile
  CHARCOAL: 4,
  CEDAR: 5, // warm wood
  WOOD: 6, // dark timber
  SKY: 8,
  GLASS: 9,
  KAWARA: 10, // blue-grey roof tile
  ACCENT: 11, // the repo's own colour — noren, signs, banners
  RED: 12, // torii vermilion, lanterns
  TATAMI: 13, // shoji paper, tatami
  STONE: 14,
  TIMBER: 15,
  MOSS: 18,
  CREAM: 21, // warm plaster
  CORAL: 23,
  GRAVEL: 24,
}

const COLS = ATLAS.cols
const ROWS = ATLAS.rows

/**
 * Point every UV of `geo` into `cell`, mapping the part's height onto the cell's own
 * light-to-dark ramp. The column is sampled at a third of the cell's width, clear of the
 * darker strip a few cells carry down their right-hand side.
 */
export function paintCell(geo, cell) {
  const pos = geo.attributes.position
  geo.computeBoundingBox()
  const { min, max } = geo.boundingBox
  const span = Math.max(1e-4, max.y - min.y)
  const cx = cell % COLS
  const cy = Math.floor(cell / COLS)
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) - min.y) / span // 0 at the foot, 1 at the top
    uv[i * 2] = (cx + 0.3) / COLS
    uv[i * 2 + 1] = (cy + 0.1 + 0.78 * (1 - t)) / ROWS
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return geo
}

/** Reduce to the indexed position/normal/uv set every kit part has, so they all merge. */
function finish(geo) {
  for (const name of Object.keys(geo.attributes)) {
    if (!['position', 'normal', 'uv'].includes(name)) geo.deleteAttribute(name)
  }
  if (!geo.index) {
    const n = geo.attributes.position.count
    geo.setIndex(Array.from({ length: n }, (_, i) => i))
  }
  return geo
}

const place = (geo, o = {}) => {
  if (o.rx) geo.rotateX(o.rx)
  if (o.rz) geo.rotateZ(o.rz)
  if (o.ry) geo.rotateY(o.ry)
  geo.translate(o.x || 0, o.y || 0, o.z || 0)
  return geo
}

/** A box standing on y = 0 (before `o.y`). */
export function box(w, h, d, cell, o = {}) {
  const g = new THREE.BoxGeometry(w, h, d)
  g.translate(0, h / 2, 0)
  paintCell(g, cell)
  return finish(place(g, o))
}

/** A cylinder standing on y = 0. */
export function cyl(rTop, rBottom, h, cell, o = {}) {
  const g = new THREE.CylinderGeometry(rTop, rBottom, h, o.seg || 8)
  g.translate(0, h / 2, 0)
  paintCell(g, cell)
  return finish(place(g, o))
}

export function sphere(r, cell, o = {}) {
  const g = new THREE.SphereGeometry(r, o.seg || 8, Math.max(4, (o.seg || 8) / 2))
  g.translate(0, r, 0)
  if (o.sy) g.scale(1, o.sy, 1)
  paintCell(g, cell)
  return finish(place(g, o))
}

export function cone(r, h, cell, o = {}) {
  const g = new THREE.ConeGeometry(r, h, o.seg || 8)
  g.translate(0, h / 2, 0)
  paintCell(g, cell)
  return finish(place(g, o))
}

/**
 * A hip roof (yosemune): a frustum whose eaves overhang the walls, with a thin fascia so the
 * edge reads at a distance. `w`×`d` is the eave footprint, `h` the rise, `ridge` how long
 * the ridge line is as a fraction of the width (0 makes it a pyramid).
 */
export function hipRoof(w, d, h, cell, o = {}) {
  const ridge = o.ridge ?? 0.35
  const hw = w / 2
  const hd = d / 2
  const rw = (w * ridge) / 2
  const lift = o.lift ?? 0.08 // eave corners turned up, the way a temple roof sweeps
  const v = [
    [-hw, lift, -hd], [hw, lift, -hd], [hw, lift, hd], [-hw, lift, hd], // eaves 0-3
    [-hw * 0.92, 0, 0], [hw * 0.92, 0, 0], [0, 0, -hd * 0.92], [0, 0, hd * 0.92], // mid-edge dips 4-7
    [-rw, h, 0], [rw, h, 0], // ridge 8-9
  ]
  // Each face is a fan through its mid-edge dip, which is what gives the eave its sag.
  const faces = [
    [0, 6, 8], [6, 1, 9], [6, 9, 8], // back
    [2, 7, 9], [7, 3, 8], [7, 8, 9], // front
    [1, 5, 9], [5, 2, 9], // right
    [3, 4, 8], [4, 0, 8], // left
  ]
  const pos = []
  for (const f of faces) for (const k of f) pos.push(...v[k])
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  // Wind every face outward, whatever order it was listed in.
  fixWinding(g)
  g.computeVertexNormals()
  paintCell(g, cell)
  const parts = [finish(place(g, o))]
  // The underside, so an overhang seen from below is not hollow.
  const under = new THREE.PlaneGeometry(w, d)
  under.rotateX(Math.PI / 2)
  under.translate(0, lift * 0.5, 0)
  paintCell(under, o.underCell ?? J.WOOD)
  parts.push(finish(place(under, o)))
  return parts
}

/** A gable roof (kirizuma): two sloped planes and two triangular ends. */
export function gableRoof(w, d, h, cell, o = {}) {
  const hw = w / 2
  const hd = d / 2
  const p = [
    // slopes
    [-hw, 0, hd], [hw, 0, hd], [hw, h, 0], [-hw, 0, hd], [hw, h, 0], [-hw, h, 0],
    [hw, 0, -hd], [-hw, 0, -hd], [-hw, h, 0], [hw, 0, -hd], [-hw, h, 0], [hw, h, 0],
    // gable ends, set in a little under the eaves
    [-hw * 0.94, 0, -hd * 0.94], [-hw * 0.94, 0, hd * 0.94], [-hw * 0.94, h * 0.94, 0],
    [hw * 0.94, 0, hd * 0.94], [hw * 0.94, 0, -hd * 0.94], [hw * 0.94, h * 0.94, 0],
  ]
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(p.flat(), 3))
  fixWinding(g)
  g.computeVertexNormals()
  paintCell(g, cell)
  const under = new THREE.PlaneGeometry(w, d)
  under.rotateX(Math.PI / 2)
  paintCell(under, o.underCell ?? J.WOOD)
  return [finish(place(g, o)), finish(place(under, o))]
}

/** Flip any triangle whose normal points back toward the part's vertical axis. */
function fixWinding(g) {
  const a = g.attributes.position
  const v0 = new THREE.Vector3()
  const v1 = new THREE.Vector3()
  const v2 = new THREE.Vector3()
  const n = new THREE.Vector3()
  const c = new THREE.Vector3()
  for (let i = 0; i < a.count; i += 3) {
    v0.fromBufferAttribute(a, i)
    v1.fromBufferAttribute(a, i + 1)
    v2.fromBufferAttribute(a, i + 2)
    n.subVectors(v1, v0).cross(c.subVectors(v2, v0))
    c.copy(v0).add(v1).add(v2).divideScalar(3)
    const out = new THREE.Vector3(c.x, Math.max(0, c.y) + 0.01, c.z)
    if (n.dot(out) < 0) {
      a.setXYZ(i + 1, v2.x, v2.y, v2.z)
      a.setXYZ(i + 2, v1.x, v1.y, v1.z)
    }
  }
}
