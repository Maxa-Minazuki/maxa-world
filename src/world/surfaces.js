import * as THREE from 'three'

/**
 * Procedurally drawn surfaces for the colony's own structures — the plot decks and the
 * kerbs that edge them.
 *
 * These are drawn rather than shipped for the same reason the face atlas is: they have to
 * take each repo's accent colour, and a painted texture cannot. Everything here is authored
 * neutral grey so the material's own colour multiplies through cleanly, and the *pattern*
 * carries the detail instead.
 *
 * Each surface comes with a normal map derived from its own height field, which is what
 * makes the difference between a picture of a deck and a deck: panel seams catch a shadow
 * along one edge and a highlight along the other as the sun moves, and the bolt heads pick
 * out the light. On a surface this large and this flat, that relief is doing most of the
 * work — a flat albedo pattern under a single directional light reads as wallpaper.
 *
 * Both are generated once and shared by every plot in the colony.
 */

/** World units one tile of the deck texture covers. Two panels to a tile. */
export const DECK_TEXTURE_SCALE = 4

let deck = null
let kerb = null

/**
 * The plot deck: a plated metal floor of bolted panels.
 *
 * Authored to tile, so a plot of seven hex cells reads as one continuous apron rather than
 * seven repeats of a medallion.
 */
export function deckSurface(size = 512) {
  if (deck) return deck

  const albedo = canvas(size)
  const height = canvas(size)
  const a = albedo.ctx
  const h = height.ctx

  // Base plate. Mid grey both times: the albedo so the accent tint has something neutral to
  // multiply, the height so seams can cut down and bolts can stand up from a middle.
  a.fillStyle = '#8e9296'
  a.fillRect(0, 0, size, size)
  h.fillStyle = '#808080'
  h.fillRect(0, 0, size, size)

  const panels = 2
  const step = size / panels
  const seam = Math.max(2, Math.round(size / 170))

  // Panels, each a shade off its neighbour so the floor is never one flat field.
  const rand = mulberry(0x5eed)
  for (let px = 0; px < panels; px++) {
    for (let py = 0; py < panels; py++) {
      const shade = 138 + Math.round((rand() - 0.5) * 16)
      a.fillStyle = `rgb(${shade},${shade + 3},${shade + 6})`
      a.fillRect(px * step + seam, py * step + seam, step - seam * 2, step - seam * 2)
    }
  }

  // Seams. Cut into the height field so they read as gaps between plates, and drawn dark in
  // the albedo so they still show at grazing angles where the normal map does little.
  a.strokeStyle = 'rgba(40,44,50,0.85)'
  a.lineWidth = seam
  h.strokeStyle = '#3a3a3a'
  h.lineWidth = seam
  for (let i = 0; i <= panels; i++) {
    for (const ctx of [a, h]) {
      ctx.beginPath()
      ctx.moveTo(i * step, 0)
      ctx.lineTo(i * step, size)
      ctx.moveTo(0, i * step)
      ctx.lineTo(size, i * step)
      ctx.stroke()
    }
  }

  // Bolt heads at the panel corners and along the seams — the detail the eye actually
  // catches, so they get the strongest relief on the sheet.
  const bolt = Math.max(2, size / 150)
  for (let i = 0; i <= panels; i++) {
    for (let j = 0; j <= panels; j++) {
      for (const [ox, oy] of [
        [0, 0],
        [step / 2, 0],
        [0, step / 2],
      ]) {
        const x = (i * step + ox) % size
        const y = (j * step + oy) % size
        a.fillStyle = 'rgba(198,203,209,0.85)'
        dot(a, x, y, bolt)
        h.fillStyle = '#e8e8e8'
        dot(h, x, y, bolt)
        // A touch of shadow under each, for the angles the normal map cannot reach.
        a.fillStyle = 'rgba(30,32,38,0.35)'
        dot(a, x + bolt * 0.5, y + bolt * 0.5, bolt * 0.8)
      }
    }
  }

  // Wear: a scatter of scuffs, so no two square metres of deck are identical.
  for (let i = 0; i < size / 6; i++) {
    const x = rand() * size
    const y = rand() * size
    const r = (0.6 + rand() * 2.4) * (size / 128)
    a.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)'
    dot(a, x, y, r)
  }

  const map = texture(albedo.el, THREE.SRGBColorSpace)
  deck = {
    map,
    normalMap: normalFrom(height, 1.7),
    // The albedo doubles as the roughness map: three reads the green channel, and a scuffed
    // panel being a little duller than a clean one is exactly the correlation wanted here.
    roughnessMap: texture(albedo.el, THREE.NoColorSpace),
  }
  return deck
}

/**
 * The kerb that edges a plot: a lit strip, broken into dashes.
 *
 * A solid glowing bar is a solid glowing bar; the same bar dashed reads as runway edge
 * lighting, which is what a landing apron should have. The emissive mask is separate from
 * the albedo so the dark gaps stay dark after nightfall instead of glowing grey.
 */
export function kerbSurface(size = 128) {
  if (kerb) return kerb

  // Two bands. The top half is the lit strip; the bottom half is a plain patch that every
  // face except the kerb's upper surface points at.
  //
  // A box gives all six of its faces the same 0..1 UV square, so a strip drawn once gets
  // stretched across the ends and down the sides as well — and on a bar 14cm tall that
  // squashes the dark gaps between dashes into a solid black edge. Sending the other five
  // faces to a patch of flat colour is what keeps the sides reading as painted kerb.
  const h = size / 2
  const albedo = canvas(size, h)
  const glow = canvas(size, h)
  const height = canvas(size, h)
  const band = h / 2

  // The strip: dark channel, white dashes, and a raised lip either side of them.
  albedo.ctx.fillStyle = '#3c4148'
  albedo.ctx.fillRect(0, 0, size, band)
  glow.ctx.fillStyle = '#000000'
  glow.ctx.fillRect(0, 0, size, h)
  height.ctx.fillStyle = '#606060'
  height.ctx.fillRect(0, 0, size, band)

  const dashes = 6
  const pitch = size / dashes
  const len = pitch * 0.62
  for (let i = 0; i < dashes; i++) {
    const x = i * pitch + (pitch - len) / 2
    albedo.ctx.fillStyle = '#e9edf2'
    albedo.ctx.fillRect(x, band * 0.22, len, band * 0.56)
    glow.ctx.fillStyle = '#ffffff'
    glow.ctx.fillRect(x, band * 0.22, len, band * 0.56)
    height.ctx.fillStyle = '#d0d0d0'
    height.ctx.fillRect(x, band * 0.18, len, band * 0.64)
  }

  // The plain patch: near-white so the material's accent comes through at full strength,
  // unlit so the sides stay dark after nightfall, and flat so the normal map leaves them be.
  albedo.ctx.fillStyle = '#e6e9ee'
  albedo.ctx.fillRect(0, band, size, h - band)
  height.ctx.fillStyle = '#808080'
  height.ctx.fillRect(0, band, size, h - band)

  kerb = {
    map: texture(albedo.el, THREE.SRGBColorSpace),
    emissiveMap: texture(glow.el, THREE.SRGBColorSpace),
    normalMap: normalFrom(height, 1.1),
  }
  return kerb
}

/**
 * Where on the kerb texture a face should look, given which way it points.
 *
 * `top` is the lit dash strip; everything else lands on the plain patch.
 */
export const KERB_UV = {
  top: { v0: 0.04, v1: 0.46 },
  side: { u: 0.5, v: 0.75 },
}

// ── drawing helpers ───────────────────────────────────────────────────────────────────

function canvas(w, h = w) {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  return { el, ctx: el.getContext('2d', { willReadFrequently: true }) }
}

function dot(ctx, x, y, r) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}

function texture(el, colorSpace) {
  const t = new THREE.CanvasTexture(el)
  t.wrapS = THREE.RepeatWrapping
  t.wrapT = THREE.RepeatWrapping
  t.colorSpace = colorSpace
  t.anisotropy = 8
  return t
}

/**
 * Sobel a height field into a tangent-space normal map.
 *
 * Sampling wraps at the edges, because a normal map whose borders do not agree puts a hard
 * seam down every tile boundary — which on a floor built out of tiles is every seam there
 * is.
 */
function normalFrom({ ctx, el }, strength) {
  const w = el.width
  const h = el.height
  const src = ctx.getImageData(0, 0, w, h).data
  const out = ctx.createImageData(w, h)
  const at = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx =
        at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1) - (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1))
      const dy =
        at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1) - (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1))
      const nx = dx * strength
      const ny = dy * strength
      const len = Math.hypot(nx, ny, 1)
      const i = (y * w + x) * 4
      out.data[i] = ((nx / len) * 0.5 + 0.5) * 255
      out.data[i + 1] = ((ny / len) * 0.5 + 0.5) * 255
      out.data[i + 2] = (1 / len) * 0.5 * 255 + 127.5
      out.data[i + 3] = 255
    }
  }

  const dest = canvas(w, h)
  dest.ctx.putImageData(out, 0, 0)
  return texture(dest.el, THREE.NoColorSpace)
}

/** The same small PRNG the rest of the world uses, kept local so this module stands alone. */
function mulberry(seed) {
  let a = seed >>> 0
  return function () {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

let wood = null

/**
 * Maxa World's office floor: warm wooden boards, laid in staggered courses with a grain
 * running along each one. Authored light, so the department's accent can tint it without
 * turning it muddy; the height field carries the gaps between boards for the normal map.
 */
export function woodFloorSurface(size = 512) {
  if (wood) return wood
  const albedo = canvas(size)
  const height = canvas(size)
  const a = albedo.ctx
  const h = height.ctx
  const rand = mulberry(0x7a11)
  a.fillStyle = '#d9b48a'
  a.fillRect(0, 0, size, size)
  h.fillStyle = '#808080'
  h.fillRect(0, 0, size, size)

  const rows = 8
  const rowH = size / rows
  const gap = Math.max(2, Math.round(size / 220))
  for (let r = 0; r < rows; r++) {
    const y = r * rowH
    // Boards of uneven length, staggered row to row so no seam lines up with the next.
    let x = -rand() * size * 0.5
    while (x < size) {
      const len = size * (0.35 + rand() * 0.4)
      const tone = rand()
      const base = [214 + tone * 22, 176 + tone * 20, 132 + tone * 16].map((v) => Math.round(v - 10))
      for (const off of [0, size]) {
        const bx = x - off
        a.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`
        a.fillRect(bx + gap, y + gap, len - gap * 2, rowH - gap * 2)
        // Grain: a few long, faintly darker strokes wandering along the board.
        for (let g = 0; g < 7; g++) {
          a.strokeStyle = `rgba(120, 78, 46, ${0.08 + rand() * 0.1})`
          a.lineWidth = 1 + rand() * 1.5
          const gy = y + gap + rand() * (rowH - gap * 2)
          a.beginPath()
          a.moveTo(bx + gap, gy)
          a.bezierCurveTo(bx + len * 0.3, gy + (rand() - 0.5) * 6, bx + len * 0.6, gy + (rand() - 0.5) * 6, bx + len - gap, gy + (rand() - 0.5) * 4)
          a.stroke()
        }
        // A knot now and then.
        if (rand() < 0.25) {
          a.fillStyle = 'rgba(110, 70, 40, 0.35)'
          dot(a, bx + len * (0.2 + rand() * 0.6), y + rowH * (0.3 + rand() * 0.4), 2 + rand() * 3)
        }
        // The board's end, cut into the height field.
        h.fillStyle = '#3c3c3c'
        h.fillRect(bx, y, gap, rowH)
      }
      x += len
    }
    h.fillStyle = '#3c3c3c'
    h.fillRect(0, y, size, gap)
    a.fillStyle = 'rgba(90, 58, 34, 0.55)'
    a.fillRect(0, y, size, gap)
  }

  wood = {
    map: texture(albedo.el, THREE.SRGBColorSpace),
    normalMap: normalFrom(height, 1.2),
    roughnessMap: texture(albedo.el, THREE.NoColorSpace),
  }
  return wood
}

let tatami = null

/**
 * Maxa World's ryokan floor: tatami mats, two-to-one, laid in the alternating pattern of a
 * real room, each with its dark cloth border (heri) and a fine rush weave across it.
 */
export function tatamiSurface(size = 512) {
  if (tatami) return tatami
  const albedo = canvas(size)
  const height = canvas(size)
  const a = albedo.ctx
  const h = height.ctx
  const rand = mulberry(0x7a7a)
  a.fillStyle = '#c9bd84'
  a.fillRect(0, 0, size, size)
  h.fillStyle = '#808080'
  h.fillRect(0, 0, size, size)

  // A 4×4 grid of half-mats: each mat covers two cells, turned alternately.
  const u = size / 4
  const mats = [
    [0, 0, 2, 1], [2, 0, 1, 2], [3, 0, 1, 2], [0, 1, 1, 2],
    [1, 1, 1, 2], [2, 2, 2, 1], [0, 3, 2, 1], [2, 3, 2, 1],
  ]
  const border = Math.max(3, Math.round(size / 90))
  for (const [cx, cy, w, hh] of mats) {
    const x = cx * u
    const y = cy * u
    const W = w * u
    const H = hh * u
    const tone = (rand() - 0.5) * 14
    a.fillStyle = `rgb(${Math.round(201 + tone)},${Math.round(190 + tone)},${Math.round(128 + tone * 0.6)})`
    a.fillRect(x, y, W, H)
    // The rush weave runs along the mat's length.
    a.strokeStyle = 'rgba(120, 110, 60, 0.18)'
    a.lineWidth = 1
    const along = W >= H
    const step = 5
    for (let k = step; k < (along ? H : W); k += step) {
      a.beginPath()
      if (along) {
        a.moveTo(x, y + k)
        a.lineTo(x + W, y + k)
      } else {
        a.moveTo(x + k, y)
        a.lineTo(x + k, y + H)
      }
      a.stroke()
    }
    // The heri: a dark cloth border on the long sides.
    a.fillStyle = '#3e3a2a'
    h.fillStyle = '#5a5a5a'
    if (along) {
      a.fillRect(x, y, W, border)
      a.fillRect(x, y + H - border, W, border)
      h.fillRect(x, y, W, border)
      h.fillRect(x, y + H - border, W, border)
    } else {
      a.fillRect(x, y, border, H)
      a.fillRect(x + W - border, y, border, H)
      h.fillRect(x, y, border, H)
      h.fillRect(x + W - border, y, border, H)
    }
    // The short ends meet the next mat in a fine dark seam.
    a.strokeStyle = 'rgba(70, 64, 40, 0.6)'
    a.lineWidth = 2
    a.strokeRect(x + 1, y + 1, W - 2, H - 2)
  }

  tatami = {
    map: texture(albedo.el, THREE.SRGBColorSpace),
    normalMap: normalFrom(height, 0.9),
    roughnessMap: texture(albedo.el, THREE.NoColorSpace),
  }
  // Real mats are big next to a chibi: one sheet covers twice the deck's usual repeat.
  for (const t of Object.values(tatami)) t.repeat.set(0.45, 0.45)
  return tatami
}
