import * as THREE from 'three'
import { withCurve } from '../core/curve.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FACE } from './faces.js'

/**
 * Maxa World's crew: small chibi people, each one put together differently.
 *
 * A classmate is the shared animated body plus pieces worn on its bones — a round head with
 * an anime face painted on it, one of six haircuts, one of four outfits and maybe an
 * accessory. Which pieces, and in which colours, is dealt from a hash of the session id, so
 * a session always comes back as the same person.
 *
 * Every piece kind is one instanced mesh, so the whole crew stays a couple of dozen draw
 * calls however many people there are. Colour comes in two layers: a vertex colour baked
 * into the piece (a white collar, a red tie, a gold obi) and the per-person instance colour,
 * blended in only where the piece's `aTint` says so. One material serves every piece.
 *
 * Units are the rig's own, measured off the head radius R; +z is the way the person faces.
 */

// ── who they are ──────────────────────────────────────────────────────────────────────

const NAMES = [
  'Sakura', 'Haruto', 'Yuki', 'Ren', 'Hana', 'Sora', 'Aiko', 'Kaito', 'Mio', 'Riku', 'Akira', 'Nanami',
  'Aru', 'Dana', 'Timur', 'Aigerim', 'Nurlan', 'Madina', 'Erlan', 'Kamila', 'Askar', 'Zhanna', 'Saule', 'Daniyar',
  'Miyu', 'Takumi', 'Hinata', 'Kenji', 'Asel', 'Bekzat', 'Tomiris', 'Alikhan', 'Yuna', 'Shota', 'Aruzhan', 'Nursultan',
]
const SKIN = [0xffe3d0, 0xf8d5bd, 0xf1c6a5, 0xe6b28c, 0xd49a74]
const HAIR = [0x1d1a22, 0x2f2018, 0x5a3420, 0x8a5a3a, 0xd8b26a, 0xe8a0b8, 0x6b8fd8, 0xf2f0f6, 0x9a4a3a, 0x3a2a4a]
const OUTFIT = [0xe8738f, 0x5f8fd8, 0x4fa37a, 0xf0b84a, 0x8a6fd1, 0xf08a5d, 0x3fa8b8, 0x2f3f66, 0xf4f1ea, 0xc9524f, 0x7cc46f, 0x57b7e0]
const ACCENT = [0xff8fb0, 0xffd166, 0x7fd8ff, 0xb39cff, 0xff9f6b, 0x9be37a]

export const HAIR_STYLES = ['short', 'bob', 'ponytail', 'buns', 'long', 'spiky']
export const OUTFITS = ['hoodie', 'blazer', 'yukata', 'sailor']
export const ACCESSORIES = ['headphones', 'catEars', 'flowerClip', 'scarf', 'backpack']

/** A stable 32-bit hash of a string (FNV-1a). */
function hash(str) {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** Everything that makes one classmate look like themselves, from their session id. */
export function profileFor(id) {
  let h = hash(String(id))
  const next = (n) => {
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0
    h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0
    h = (h ^ (h >>> 16)) >>> 0
    return h % n
  }
  const accessory = next(10)
  return {
    name: NAMES[next(NAMES.length)],
    skin: SKIN[next(SKIN.length)],
    hairStyle: next(HAIR_STYLES.length),
    hair: HAIR[next(HAIR.length)],
    eyes: next(EYE_STYLES),
    outfit: next(OUTFITS.length),
    outfitColor: OUTFIT[next(OUTFIT.length)],
    accent: ACCENT[next(ACCENT.length)],
    // About half the crew wears something extra.
    accessory: accessory < ACCESSORIES.length ? accessory : -1,
  }
}

// ── geometry helpers ──────────────────────────────────────────────────────────────────

/** Bake a colour and a tint weight into every vertex, and strip to the shared channels. */
function paint(geo, color, tint = 1) {
  let g = geo.index ? geo.toNonIndexed() : geo
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal'].includes(name)) g.deleteAttribute(name)
  if (!g.attributes.normal) g.computeVertexNormals()
  const n = g.attributes.position.count
  const c = new THREE.Color(color)
  const col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) c.toArray(col, i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setAttribute('aTint', new THREE.BufferAttribute(new Float32Array(n).fill(tint), 1))
  return g
}

const at = (geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => {
  if (s !== 1) geo.scale(s, s, s)
  if (rx) geo.rotateX(rx)
  if (ry) geo.rotateY(ry)
  if (rz) geo.rotateZ(rz)
  geo.translate(x, y, z)
  return geo
}

function merge(parts) {
  const g = mergeGeometries(parts, false)
  parts.forEach((p) => p.dispose())
  g.computeBoundingSphere()
  return g
}

const WHITE = 0xffffff

// ── head, face and hair ───────────────────────────────────────────────────────────────

/** The head: a slightly squashed skin-coloured ball with two little ears. Tinted by skin. */
export function headGeometry(R) {
  const skull = new THREE.SphereGeometry(R, 20, 14)
  skull.scale(1, 0.94, 0.96)
  const parts = [paint(skull, WHITE)]
  for (const s of [-1, 1]) parts.push(paint(at(new THREE.SphereGeometry(R * 0.16, 10, 8), s * R * 0.96, -R * 0.05, 0, 0, 0, 0), WHITE))
  return merge(parts)
}

/** How wide the painted face is, as a half-width at the surface. The face sheet maps onto it. */
const FACE_HALF = 0.8
/** The face: a spherical patch just proud of the front of the head, UV'd flat from the front. */
export function faceGeometry(R) {
  const a = 1.0 // half-angle across, radians
  const b = 0.92 // half-angle up and down
  const g = new THREE.SphereGeometry(R * 1.012, 18, 12, Math.PI / 2 - a, a * 2, Math.PI / 2 - b, b * 2)
  g.scale(1, 0.94, 0.96)
  const pos = g.attributes.position
  const uv = new Float32Array(pos.count * 2)
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = 0.5 + pos.getX(i) / (2 * R * FACE_HALF)
    uv[i * 2 + 1] = 0.5 + (pos.getY(i) + R * 0.04) / (2 * R * FACE_HALF)
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.deleteAttribute('normal')
  g.computeVertexNormals()
  return g
}

/** The top and back of the head, as a shell a little larger than the skull. */
function hairShell(R, { down = 0.56, frontCut = 0.3, s = 1.08 } = {}) {
  // A full sphere with the face region cut away: keep a vertex's triangle unless it sits in
  // front (+z) below the fringe line.
  const g = new THREE.SphereGeometry(R * s, 20, 14, 0, Math.PI * 2, 0, Math.PI * down)
  g.scale(1, 0.96, 1)
  const src = g.toNonIndexed()
  const p = src.attributes.position
  const keep = []
  for (let i = 0; i < p.count; i += 3) {
    let front = 0
    let low = 0
    for (let k = 0; k < 3; k++) {
      front += p.getZ(i + k)
      low += p.getY(i + k)
    }
    front /= 3
    low /= 3
    if (front > R * 0.25 && low < R * frontCut) continue
    for (let k = 0; k < 3; k++) keep.push(p.getX(i + k), p.getY(i + k), p.getZ(i + k))
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3))
  out.computeVertexNormals()
  src.dispose()
  g.dispose()
  return out
}

/** A fringe of rounded locks across the forehead. */
function fringe(R, count = 5, length = 0.32) {
  const parts = []
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0 : i / (count - 1) - 0.5
    const lock = new THREE.ConeGeometry(R * 0.2, R * length, 6)
    lock.rotateX(Math.PI) // point down
    lock.scale(1, 1, 0.55)
    const ang = t * 1.5
    parts.push(paint(at(lock, Math.sin(ang) * R * 0.86, R * (0.42 - Math.abs(t) * 0.12), Math.cos(ang) * R * 0.8, -0.35, ang, 0), WHITE))
  }
  return parts
}

/** Six haircuts. All are tinted by the person's hair colour, with a lighter sheen band. */
export function hairGeometries(R) {
  const sheen = (g) => {
    // A soft highlight band near the crown, the anime "angel ring".
    const p = g.attributes.position
    const c = g.attributes.color
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / R
      const k = Math.exp(-((y - 0.62) ** 2) / 0.006) * 0.35
      c.setXYZ(i, 1 + k, 1 + k, 1 + k)
    }
    return g
  }
  const base = () => [sheen(paint(hairShell(R), WHITE)), ...fringe(R)]

  const short = base()

  const bob = base()
  for (const s of [-1, 1]) {
    const side = new THREE.CapsuleGeometry(R * 0.34, R * 0.5, 4, 10)
    bob.push(paint(at(side, s * R * 0.82, -R * 0.18, -R * 0.05, 0, 0, s * 0.12), WHITE))
  }
  bob.push(paint(at(new THREE.SphereGeometry(R * 0.95, 16, 12), 0, -R * 0.1, -R * 0.32, 0, 0, 0), WHITE))

  const ponytail = base()
  ponytail.push(paint(at(new THREE.SphereGeometry(R * 0.14, 8, 6), 0, R * 0.25, -R * 1.04), 0xff8fb0, 0))
  const tail = new THREE.CapsuleGeometry(R * 0.2, R * 0.75, 4, 10)
  ponytail.push(paint(at(tail, 0, -R * 0.2, -R * 1.18, 0.35, 0, 0), WHITE))

  const buns = base()
  for (const s of [-1, 1]) buns.push(paint(at(new THREE.SphereGeometry(R * 0.32, 14, 10), s * R * 0.62, R * 0.78, -R * 0.15), WHITE))

  const long = base()
  const back = new THREE.CapsuleGeometry(R * 0.72, R * 0.85, 4, 14)
  back.scale(1.12, 1, 0.55)
  long.push(paint(at(back, 0, -R * 0.55, -R * 0.42), WHITE))
  for (const s of [-1, 1]) {
    const side = new THREE.CapsuleGeometry(R * 0.2, R * 0.9, 4, 8)
    long.push(paint(at(side, s * R * 0.86, -R * 0.38, R * 0.12, 0, 0, s * 0.05), WHITE))
  }

  const spiky = [sheen(paint(hairShell(R, { s: 1.06 }), WHITE)), ...fringe(R, 4, 0.36)]
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2
    const spike = new THREE.ConeGeometry(R * 0.2, R * 0.55, 6)
    const tilt = 0.75
    spiky.push(paint(at(spike, Math.sin(a) * R * 0.55, R * 0.82, Math.cos(a) * R * 0.5 - R * 0.15, Math.cos(a) * tilt, 0, -Math.sin(a) * tilt), WHITE))
  }
  // The ahoge: one stubborn strand standing up.
  const ahoge = new THREE.TorusGeometry(R * 0.16, R * 0.035, 5, 10, Math.PI * 1.3)
  spiky.push(paint(at(ahoge, R * 0.05, R * 1.12, 0, 0, Math.PI / 2, 0), WHITE))

  return [short, bob, ponytail, buns, long, spiky].map((parts) => merge(parts))
}

// ── outfits (worn on the chest bone) ──────────────────────────────────────────────────

/**
 * Outfits are torsos with their details: tinted where they are the person's colour,
 * baked where they are not. Sized to the rig's chest; `T` scales them together.
 */
export function outfitGeometries(R) {
  const T = R * 1.32
  const torso = (color = WHITE, tint = 1) => {
    const g = new THREE.CapsuleGeometry(T * 0.62, T * 0.55, 4, 14)
    g.scale(1.05, 1, 0.78)
    return paint(at(g, 0, -T * 0.05, 0.02), color, tint)
  }
  const hoodie = [torso()]
  // Hood bunched at the back of the neck, a front pocket, drawstrings.
  hoodie.push(paint(at(new THREE.TorusGeometry(T * 0.42, T * 0.17, 8, 16), 0, T * 0.55, -T * 0.32, 1.25, 0, 0), WHITE))
  hoodie.push(paint(at(new THREE.BoxGeometry(T * 0.7, T * 0.26, T * 0.08), 0, -T * 0.42, T * 0.5), 0xdedede))
  for (const s of [-1, 1]) hoodie.push(paint(at(new THREE.CylinderGeometry(T * 0.025, T * 0.025, T * 0.35, 4), s * T * 0.12, T * 0.12, T * 0.55), 0xffffff, 0))

  const blazer = [torso()]
  // White shirt in a V, a tie in the accent red, two gold buttons.
  const shirt = new THREE.ConeGeometry(T * 0.3, T * 0.62, 3)
  blazer.push(paint(at(shirt, 0, T * 0.28, T * 0.46, Math.PI + 0.1, 0, 0), 0xfafafa, 0))
  blazer.push(paint(at(new THREE.BoxGeometry(T * 0.1, T * 0.5, T * 0.05), 0, T * 0.12, T * 0.56, 0.08, 0, 0), 0xc0392b, 0))
  for (const y of [-0.2, -0.42]) blazer.push(paint(at(new THREE.SphereGeometry(T * 0.05, 6, 4), T * 0.16, T * y, T * 0.55), 0xe0b040, 0))

  const yukata = [torso()]
  // Crossed collar (left over right), and a wide obi with a bow at the back.
  for (const s of [-1, 1]) {
    yukata.push(paint(at(new THREE.BoxGeometry(T * 0.12, T * 0.75, T * 0.05), s * T * 0.11, T * 0.14, T * 0.53, 0.1, 0, -s * 0.5), 0xf6efe2, 0))
  }
  const obi = new THREE.CylinderGeometry(T * 0.67, T * 0.67, T * 0.3, 18, 1, true)
  obi.scale(1.05, 1, 0.8)
  yukata.push(paint(at(obi, 0, -T * 0.3, 0.02), 0xd8a03a, 0))
  for (const s of [-1, 1]) yukata.push(paint(at(new THREE.SphereGeometry(T * 0.2, 8, 6), s * T * 0.2, -T * 0.25, -T * 0.55, 0, 0, 0, 1), 0xd8a03a, 0))

  const sailor = [torso(0xfbfbfb, 0)]
  // The sailor collar in the person's colour, with a red ribbon.
  const collar = new THREE.BoxGeometry(T * 1.0, T * 0.06, T * 0.55)
  sailor.push(paint(at(collar, 0, T * 0.5, -T * 0.2, -0.25, 0, 0), WHITE))
  const vee = new THREE.ConeGeometry(T * 0.32, T * 0.5, 3)
  sailor.push(paint(at(vee, 0, T * 0.32, T * 0.48, Math.PI + 0.15, 0, 0), WHITE))
  for (const s of [-1, 1]) sailor.push(paint(at(new THREE.ConeGeometry(T * 0.1, T * 0.22, 4), s * T * 0.1, T * 0.12, T * 0.6, 0, 0, s * Math.PI / 2), 0xd63a4a, 0))

  return [hoodie, blazer, yukata, sailor].map((parts) => merge(parts))
}

// ── accessories ───────────────────────────────────────────────────────────────────────

/** Which bone each accessory hangs off. */
export const ACCESSORY_BONE = { headphones: 'head', catEars: 'head', flowerClip: 'head', scarf: 'chest', backpack: 'chest' }

export function accessoryGeometries(R) {
  const headphones = []
  const band = new THREE.TorusGeometry(R * 1.1, R * 0.07, 6, 20, Math.PI)
  headphones.push(paint(at(band, 0, R * 0.05, 0), 0x2b2f3a, 0))
  for (const s of [-1, 1]) {
    headphones.push(paint(at(new THREE.CylinderGeometry(R * 0.28, R * 0.28, R * 0.18, 14), s * R * 1.05, 0, 0, 0, 0, Math.PI / 2), WHITE))
  }

  const catEars = []
  for (const s of [-1, 1]) {
    const ear = new THREE.ConeGeometry(R * 0.28, R * 0.42, 4)
    catEars.push(paint(at(ear, s * R * 0.55, R * 0.98, -R * 0.05, 0, Math.PI / 4, -s * 0.35), WHITE))
    const inner = new THREE.ConeGeometry(R * 0.15, R * 0.26, 4)
    catEars.push(paint(at(inner, s * R * 0.55, R * 0.95, R * 0.06, 0, Math.PI / 4, -s * 0.35), 0xffb6c8, 0))
  }

  const flowerClip = []
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2
    const petal = new THREE.SphereGeometry(R * 0.11, 8, 6)
    petal.scale(1, 1, 0.4)
    flowerClip.push(paint(at(petal, R * 0.72 + Math.cos(a) * R * 0.12, R * 0.55 + Math.sin(a) * R * 0.12, R * 0.62, 0, 0.5, 0), 0xffb0c8, 0))
  }
  flowerClip.push(paint(at(new THREE.SphereGeometry(R * 0.06, 6, 4), R * 0.74, R * 0.55, R * 0.67), 0xffe08a, 0))

  const scarf = []
  const wrap = new THREE.TorusGeometry(R * 0.5, R * 0.16, 8, 18)
  scarf.push(paint(at(wrap, 0, R * 0.6, 0, Math.PI / 2, 0, 0), WHITE))
  const tailEnd = new THREE.BoxGeometry(R * 0.26, R * 0.6, R * 0.1)
  scarf.push(paint(at(tailEnd, R * 0.22, R * 0.25, R * 0.48, 0.1, 0, 0.15), WHITE))

  const backpack = []
  const bag = new THREE.CapsuleGeometry(R * 0.42, R * 0.35, 4, 12)
  bag.scale(1, 1, 0.6)
  backpack.push(paint(at(bag, 0, 0, -R * 0.75), WHITE))
  backpack.push(paint(at(new THREE.BoxGeometry(R * 0.5, R * 0.3, R * 0.08), 0, -R * 0.15, -R * 1.02), 0xffffff, 0))

  return [headphones, catEars, flowerClip, scarf, backpack].map((parts) => merge(parts))
}

/**
 * The one material every chibi piece uses: standard shading, vertex colours, and the
 * per-instance colour blended in by the piece's own `aTint`.
 */
export function chibiMaterial(extra = {}) {
  // Lambert, not PBR: a chibi is a cartoon, and with two dozen of them on screen the specular
  // and environment terms cost more than they ever showed.
  const { roughness, metalness, ...rest } = extra
  void roughness
  void metalness
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, ...rest })
  mat.onBeforeCompile = (shader) => {
    withCurve(shader)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aTint;`)
      .replace('#include <color_vertex>', `#include <color_vertex>
        #if defined( USE_INSTANCING_COLOR ) && defined( USE_COLOR )
          vColor.rgb = mix( color.rgb, color.rgb * instanceColor.rgb, aTint );
        #endif
        #if defined( USE_BATCHING_COLOR ) && defined( USE_COLOR )
          vColor.rgb = mix( color.rgb, color.rgb * getBatchingColor( getIndirectIndex( gl_DrawID ) ).rgb, aTint );
        #endif`)
  }
  return mat
}

// ── the face sheet ────────────────────────────────────────────────────────────────────

/** Columns of the face sheet, in order. */
export const EXPRESSIONS = ['neutral', 'blink', 'happy', 'work', 'think', 'sad', 'sleep', 'wink']
const EXPR = Object.fromEntries(EXPRESSIONS.map((e, i) => [e, i]))
/** Rows of the face sheet: eye styles. */
export const EYE_STYLES = 8
const CELL = 128

/** Every frame of the original face animation, read as one of the chibi expressions. */
export function expressionForFrame(frame) {
  switch (frame) {
    case FACE.blink:
    case FACE.strollBlink:
    case FACE.strollBlinkLeft:
    case FACE.strollBlinkRight:
      return EXPR.blink
    case FACE.happy:
    case FACE.cheer:
    case FACE.love:
    case FACE.strollGrin:
    case FACE.whistle:
    case FACE.whistleLeft:
    case FACE.whistleRight:
      return EXPR.happy
    case FACE.wink:
      return EXPR.wink
    case FACE.work:
      return EXPR.work
    case FACE.think1:
    case FACE.think2:
    case FACE.think3:
    case FACE.wait:
    case FACE.alert:
      return EXPR.think
    case FACE.error:
    case FACE.sad:
      return EXPR.sad
    case FACE.sleep:
      return EXPR.sleep
    default:
      return EXPR.neutral
  }
}

const IRIS = ['#6b3f2a', '#3d7bd9', '#3f9a5c', '#8a5cc9', '#5a4636', '#2a2230', '#e0609a', '#c98a2a']

/**
 * The face sheet: eyes, brows, mouth and blush for every expression and eye style, drawn
 * once on a transparent canvas. The face material lays it over the person's own skin.
 */
export class FaceSheet {
  constructor() {
    this.canvas = document.createElement('canvas')
    this.canvas.width = CELL * EXPRESSIONS.length
    this.canvas.height = CELL * EYE_STYLES
    const g = this.canvas.getContext('2d')
    for (let row = 0; row < EYE_STYLES; row++) {
      for (const e of EXPRESSIONS) this._draw(g, EXPR[e] * CELL, row * CELL, e, row)
    }
    this.texture = new THREE.CanvasTexture(this.canvas)
    this.texture.colorSpace = THREE.SRGBColorSpace
    this.texture.anisotropy = 4
    this.frameScale = new THREE.Vector2(1 / EXPRESSIONS.length, 1 / EYE_STYLES)
  }

  /** Bottom-left UV of a frame (CanvasTexture is flipped, so rows run down). */
  frameOrigin(style, expr, out) {
    out[0] = expr / EXPRESSIONS.length
    out[1] = 1 - (style + 1) / EYE_STYLES
    return out
  }

  _draw(g, x, y, e, style) {
    const c = CELL
    const cx = x + c / 2
    const ey = y + c * 0.5
    const ex = c * 0.19
    const iris = IRIS[style]
    const ink = '#2a1f2e'
    g.save()
    g.beginPath()
    g.rect(x, y, c, c)
    g.clip()
    g.lineCap = 'round'
    g.lineJoin = 'round'

    // Blush, always a little; more when happy.
    g.fillStyle = e === 'happy' || e === 'wink' ? 'rgba(255, 110, 140, 0.55)' : 'rgba(255, 130, 150, 0.28)'
    for (const s of [-1, 1]) ellipse(g, cx + s * c * 0.27, y + c * 0.64, c * 0.07, c * 0.035)
    if (style === 7) {
      g.fillStyle = 'rgba(150, 90, 60, 0.55)'
      for (const s of [-1, 1]) for (let k = 0; k < 3; k++) ellipse(g, cx + s * c * (0.22 + k * 0.035), y + c * (0.6 + (k % 2) * 0.02), c * 0.008, c * 0.008)
    }

    // Brows.
    g.strokeStyle = ink
    g.lineWidth = c * 0.022
    const browY = ey - c * 0.14
    for (const s of [-1, 1]) {
      const tilt = e === 'sad' ? -s * 0.04 : e === 'work' ? s * 0.035 : e === 'think' ? (s > 0 ? -0.03 : 0.01) : 0
      g.beginPath()
      g.moveTo(cx + s * (ex - c * 0.06), browY + tilt * c)
      g.lineTo(cx + s * (ex + c * 0.05), browY - tilt * c)
      g.stroke()
    }

    // Eyes.
    const closedArc = (s, up) => {
      g.strokeStyle = ink
      g.lineWidth = c * 0.03
      g.beginPath()
      if (up) g.arc(cx + s * ex, ey + c * 0.02, c * 0.055, Math.PI * 1.1, Math.PI * 1.9)
      else g.arc(cx + s * ex, ey - c * 0.025, c * 0.055, Math.PI * 0.1, Math.PI * 0.9)
      g.stroke()
    }
    const openEye = (s) => {
      const lid = e === 'work' ? 0.72 : style === 3 ? 0.68 : 1
      const ry = (style === 5 ? 0.035 : 0.078) * lid
      const rx = style === 5 ? 0.03 : style === 2 ? 0.07 : 0.06
      const look = e === 'think' ? c * 0.018 : 0
      const lookY = e === 'think' ? -c * 0.015 : 0
      g.fillStyle = '#ffffff'
      if (style !== 5) ellipse(g, cx + s * ex, ey, c * (rx + 0.012), c * (ry + 0.012))
      g.fillStyle = style === 5 ? ink : iris
      ellipse(g, cx + s * ex + look, ey + lookY, c * rx, c * ry)
      if (style !== 5) {
        g.fillStyle = ink
        ellipse(g, cx + s * ex + look, ey + lookY + c * 0.01, c * rx * 0.5, c * ry * 0.55)
        g.fillStyle = '#ffffff'
        ellipse(g, cx + s * ex + look - c * 0.02, ey + lookY - c * 0.03, c * 0.018, c * 0.02)
        if (style === 6) sparkle(g, cx + s * ex + look + c * 0.02, ey + lookY + c * 0.025, c * 0.018, '#ffffff')
        ellipse(g, cx + s * ex + look + c * 0.02, ey + lookY + c * 0.02, c * 0.008, c * 0.008)
        // Upper lash line.
        g.strokeStyle = ink
        g.lineWidth = c * 0.024
        g.beginPath()
        g.ellipse(cx + s * ex, ey, c * (rx + 0.014), c * (ry + 0.014), 0, Math.PI * 1.08, Math.PI * 1.92)
        g.stroke()
        if (style === 2) {
          g.beginPath()
          g.moveTo(cx + s * (ex + c * 0.075), ey - c * 0.02)
          g.lineTo(cx + s * (ex + c * 0.1), ey - c * 0.045)
          g.stroke()
        }
      }
    }
    for (const s of [-1, 1]) {
      if (e === 'blink' || e === 'sleep') closedArc(s, false)
      else if (e === 'happy') closedArc(s, true)
      else if (e === 'wink' && s > 0) closedArc(s, true)
      else openEye(s)
    }
    if (style === 4) {
      // Round glasses.
      g.strokeStyle = '#3a3340'
      g.lineWidth = c * 0.018
      for (const s of [-1, 1]) {
        g.beginPath()
        g.arc(cx + s * ex, ey, c * 0.1, 0, Math.PI * 2)
        g.stroke()
      }
      g.beginPath()
      g.moveTo(cx - ex + c * 0.1, ey)
      g.lineTo(cx + ex - c * 0.1, ey)
      g.stroke()
    }

    // Mouth.
    const my = y + c * 0.7
    g.strokeStyle = ink
    g.lineWidth = c * 0.024
    if (e === 'happy' || e === 'wink') {
      g.fillStyle = '#c94060'
      g.beginPath()
      g.arc(cx, my - c * 0.02, c * 0.055, 0, Math.PI)
      g.closePath()
      g.fill()
      g.fillStyle = '#ff8aa0'
      ellipse(g, cx, my + c * 0.018, c * 0.025, c * 0.012)
    } else if (e === 'sad') {
      arc(g, cx, my + c * 0.03, c * 0.04, Math.PI * 1.15, Math.PI * 1.85)
      g.fillStyle = 'rgba(120, 200, 255, 0.95)'
      drop(g, cx - ex - c * 0.02, ey + c * 0.1, c * 0.026)
      drop(g, cx + ex + c * 0.03, ey + c * 0.13, c * 0.02)
    } else if (e === 'think') {
      g.beginPath()
      g.arc(cx + c * 0.02, my, c * 0.018, 0, Math.PI * 2)
      g.stroke()
      g.fillStyle = 'rgba(140, 200, 255, 0.85)'
      drop(g, cx + c * 0.3, y + c * 0.32, c * 0.022)
    } else if (e === 'sleep') {
      g.beginPath()
      g.arc(cx, my, c * 0.02, 0, Math.PI * 2)
      g.stroke()
    } else if (e === 'work') {
      g.beginPath()
      g.moveTo(cx - c * 0.035, my)
      g.lineTo(cx + c * 0.035, my)
      g.stroke()
    } else {
      // Neutral and blink: a small cat-mouth smile.
      g.beginPath()
      g.arc(cx - c * 0.022, my - c * 0.01, c * 0.022, 0.1 * Math.PI, 0.9 * Math.PI)
      g.arc(cx + c * 0.022, my - c * 0.01, c * 0.022, 0.1 * Math.PI, 0.9 * Math.PI)
      g.stroke()
    }
    g.restore()
  }
}

function ellipse(g, x, y, rx, ry) {
  g.beginPath()
  g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, Math.PI * 2)
  g.fill()
}

function arc(g, x, y, r, a0, a1) {
  g.beginPath()
  g.arc(x, y, r, a0, a1)
  g.stroke()
}

function drop(g, x, y, r) {
  g.beginPath()
  g.moveTo(x, y - r * 2)
  g.quadraticCurveTo(x + r * 1.2, y, x, y + r)
  g.quadraticCurveTo(x - r * 1.2, y, x, y - r * 2)
  g.fill()
}

function sparkle(g, x, y, r, color) {
  g.fillStyle = color
  g.beginPath()
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    const rr = i % 2 ? r * 0.35 : r
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr)
  }
  g.closePath()
  g.fill()
}

/**
 * A zabuton floor cushion, in the rig's own units (the crew root carries the scale), lying
 * under the hips of a seated classmate. Tinted with their accent colour, with a tuft of
 * contrasting thread in the middle.
 */
export function cushionGeometry() {
  const pad = new THREE.BoxGeometry(1.15, 0.16, 1.15, 2, 1, 2)
  // Pillow the top: lift the middle vertices a touch so it reads soft.
  const p = pad.attributes.position
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0 && Math.abs(p.getX(i)) < 0.1 && Math.abs(p.getZ(i)) < 0.1) p.setY(i, 0.13)
  pad.computeVertexNormals()
  return merge([
    paint(at(pad, 0, 0.08, -0.12), WHITE),
    paint(at(new THREE.SphereGeometry(0.06, 6, 4), 0, 0.2, -0.12), 0xfff4e0, 0),
  ])
}

/**
 * Every haircut, outfit, accessory and cushion of the whole crew in ONE draw call.
 *
 * They used to be an instanced mesh per kind — sixteen small draws a frame, and on an
 * integrated GPU each draw costs more than the handful of triangles in it. A BatchedMesh holds
 * all the kinds; each kind gets a fixed pool of `capacity` instances, and `view(kind)` hands
 * back something shaped like an InstancedMesh (setMatrixAt / setColorAt by per-kind index) so
 * the crew code can keep counting per kind exactly as before. `end(counts)` then shows the
 * first `counts[kind]` of each pool and hides the rest.
 */
export class ChibiPieces {
  constructor(geometries, capacity, material) {
    let verts = 0
    for (const g of geometries.values()) verts += g.attributes.position.count
    this.mesh = new THREE.BatchedMesh(geometries.size * capacity, verts, 0, material)
    this.mesh.name = 'chibi-pieces'
    this.mesh.frustumCulled = false
    this.mesh.sortObjects = false
    this.mesh.castShadow = false
    this.kinds = new Map()
    this.views = new Map()
    for (const [name, geo] of geometries) {
      const gid = this.mesh.addGeometry(geo)
      const ids = []
      for (let i = 0; i < capacity; i++) {
        const id = this.mesh.addInstance(gid)
        this.mesh.setVisibleAt(id, false)
        ids.push(id)
      }
      this.kinds.set(name, { ids, shown: 0 })
    }
  }

  /** An InstancedMesh-shaped handle onto one kind's pool. */
  view(name) {
    let v = this.views.get(name)
    if (!v) {
      const kind = this.kinds.get(name)
      if (!kind) return null
      const mesh = this.mesh
      v = {
        setMatrixAt: (k, m) => mesh.setMatrixAt(kind.ids[k], m),
        setColorAt: (k, c) => mesh.setColorAt(kind.ids[k], c),
      }
      this.views.set(name, v)
    }
    return v
  }

  /** Show exactly the first `counts[kind]` instances of each pool. */
  end(counts) {
    for (const [name, kind] of this.kinds) {
      const n = counts[name] || 0
      for (let k = kind.shown; k < n; k++) this.mesh.setVisibleAt(kind.ids[k], true)
      for (let k = n; k < kind.shown; k++) this.mesh.setVisibleAt(kind.ids[k], false)
      kind.shown = n
    }
  }

  dispose() {
    this.mesh.dispose()
    this.mesh.material.dispose()
  }
}
