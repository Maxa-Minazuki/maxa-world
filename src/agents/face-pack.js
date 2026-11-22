import * as THREE from 'three'
import { FACE } from './faces.js'

/**
 * The class's faces: one row per person, one column per mood, packed into a single canvas
 * atlas that every face screen in the colony samples. One texture, one material, one draw.
 *
 * Out of the box the rows are drawn anime-style portraits, so the colony is populated before
 * a single photo exists. Real photos come from `public/faces/manifest.json`:
 *
 *   { "people": [
 *       { "name": "Махамбет", "hair": "#1d1b22", "hoodie": "#3a5f9e",
 *         "photo": "maxa/neutral.jpg",
 *         "moods": { "happy": "maxa/happy.jpg", "sleep": "maxa/sleep.jpg" } } ] }
 *
 * A person needs one photo. Any mood without a photo of its own is made from that one by
 * painting the mood over it — a blush and sparkles for happy, a tear and a blue cast for
 * sad, closed-eye dimming and a "Zz" for asleep — so the face still changes with the agent.
 * Photos are centre-cropped to a square; a head-and-shoulders shot works best.
 */

/** Columns of the atlas, in order. */
export const MOODS = ['neutral', 'happy', 'work', 'think', 'sad', 'sleep']
const MOOD = Object.fromEntries(MOODS.map((m, i) => [m, i]))
/** Rows are allocated up front so the atlas — and the shader's frame scale — never resize. */
export const MAX_PEOPLE = 24
const CELL = 128

/** Every frame of the original face atlas, read as one of the six moods. */
export function moodForFrame(frame) {
  switch (frame) {
    case FACE.happy:
    case FACE.cheer:
    case FACE.love:
    case FACE.wink:
    case FACE.strollGrin:
      return MOOD.happy
    case FACE.work:
      return MOOD.work
    case FACE.think1:
    case FACE.think2:
    case FACE.think3:
    case FACE.wait:
    case FACE.alert:
      return MOOD.think
    case FACE.error:
    case FACE.sad:
      return MOOD.sad
    case FACE.sleep:
      return MOOD.sleep
    default:
      return MOOD.neutral
  }
}

const PLACEHOLDER_PEOPLE = [
  { name: 'Aru', hair: '#1f1a24', hoodie: '#e8738f', skin: '#f6d3bd', style: 0 },
  { name: 'Dana', hair: '#3a2418', hoodie: '#5f8fd8', skin: '#f2c9ae', style: 1 },
  { name: 'Timur', hair: '#141218', hoodie: '#4fa37a', skin: '#e9bd9c', style: 2 },
  { name: 'Aigerim', hair: '#2b1d2e', hoodie: '#f0b84a', skin: '#f7d8c4', style: 3 },
  { name: 'Nurlan', hair: '#24180f', hoodie: '#8a6fd1', skin: '#e5b896', style: 0 },
  { name: 'Madina', hair: '#5a3020', hoodie: '#f08a5d', skin: '#f5cfb8', style: 1 },
  { name: 'Erlan', hair: '#18161c', hoodie: '#3fa8b8', skin: '#ecc3a4', style: 2 },
  { name: 'Kamila', hair: '#311a14', hoodie: '#d65c9a', skin: '#f8dccb', style: 3 },
  { name: 'Askar', hair: '#20202a', hoodie: '#6b7f99', skin: '#e2b391', style: 0 },
  { name: 'Zhanna', hair: '#4a2a1a', hoodie: '#7cc46f', skin: '#f4d0b6', style: 1 },
  { name: 'Ruslan', hair: '#121014', hoodie: '#c9524f', skin: '#e8bf9f', style: 2 },
  { name: 'Saule', hair: '#3c2230', hoodie: '#57b7e0', skin: '#f6d6c2', style: 3 },
]

export class FacePack {
  constructor() {
    this.canvas = document.createElement('canvas')
    this.canvas.width = CELL * MOODS.length
    this.canvas.height = CELL * MAX_PEOPLE
    this.ctx = this.canvas.getContext('2d')
    this.texture = new THREE.CanvasTexture(this.canvas)
    this.texture.colorSpace = THREE.SRGBColorSpace
    this.texture.generateMipmaps = true
    this.texture.minFilter = THREE.LinearMipmapLinearFilter
    this.texture.anisotropy = 4
    this.people = PLACEHOLDER_PEOPLE.map((p) => ({ ...p, placeholder: true }))
    this.people.forEach((p, row) => this._drawPlaceholder(p, row))
    this.texture.needsUpdate = true
    /** Bumped whenever the roster changes, so agents know to look their person up again. */
    this.version = 1
  }

  /** The atlas frame scale the face shader multiplies UVs by. */
  get frameScale() {
    return new THREE.Vector2(1 / MOODS.length, 1 / MAX_PEOPLE)
  }

  /** Bottom-left UV of a person's mood frame (CanvasTexture is flipped, so rows run down). */
  frameOrigin(person, mood, out) {
    out[0] = mood / MOODS.length
    out[1] = 1 - (person + 1) / MAX_PEOPLE
    return out
  }

  /** Read the manifest and paint any photos it names. Absent or broken: placeholders stay. */
  async load(base = '/') {
    let manifest
    try {
      const res = await fetch(`${base}faces/manifest.json`, { cache: 'no-cache' })
      if (!res.ok) return false
      manifest = await res.json()
    } catch {
      return false
    }
    const people = (manifest?.people || []).filter((p) => p && (p.photo || p.moods)).slice(0, MAX_PEOPLE)
    if (!people.length) return false
    this.people = people.map((p, i) => ({ ...PLACEHOLDER_PEOPLE[i % PLACEHOLDER_PEOPLE.length], ...p, placeholder: false }))
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    await Promise.all(this.people.map((p, row) => this._drawPhotos(p, row, `${base}faces/`)))
    this.texture.needsUpdate = true
    this.version++
    return true
  }

  // ── photos ───────────────────────────────────────────────────────────────────────

  async _drawPhotos(person, row, dir) {
    const fallback = person.photo || Object.values(person.moods || {})[0]
    const base = await loadImage(dir + fallback).catch(() => null)
    for (const mood of MOODS) {
      const own = person.moods?.[mood]
      const img = own ? await loadImage(dir + own).catch(() => null) : null
      const x = MOOD[mood] * CELL
      const y = row * CELL
      if (img) {
        this._cover(img, x, y)
      } else if (base) {
        this._cover(base, x, y)
        this._overlay(mood, x, y)
      } else {
        this._drawPlaceholderMood(person, x, y, mood)
      }
    }
  }

  /** Centre-crop to a square and draw into one cell, nudged up to favour the face. */
  _cover(img, x, y) {
    const s = Math.min(img.width, img.height)
    const sx = (img.width - s) / 2
    const sy = Math.max(0, (img.height - s) / 2 - s * 0.08)
    this.ctx.drawImage(img, sx, sy, s, s, x, y, CELL, CELL)
  }

  /** Paint a mood over a neutral photo. */
  _overlay(mood, x, y) {
    const g = this.ctx
    const c = CELL
    g.save()
    g.beginPath()
    g.rect(x, y, c, c)
    g.clip()
    if (mood === 'happy') {
      g.fillStyle = 'rgba(255, 120, 150, 0.35)'
      for (const dx of [0.3, 0.7]) ellipse(g, x + c * dx, y + c * 0.62, c * 0.1, c * 0.05)
      sparkle(g, x + c * 0.82, y + c * 0.2, c * 0.08, '#fff6a8')
      sparkle(g, x + c * 0.16, y + c * 0.28, c * 0.05, '#ffffff')
    } else if (mood === 'work') {
      const grad = g.createLinearGradient(0, y + c, 0, y + c * 0.45)
      grad.addColorStop(0, 'rgba(90, 200, 255, 0.45)')
      grad.addColorStop(1, 'rgba(90, 200, 255, 0)')
      g.fillStyle = grad
      g.fillRect(x, y, c, c)
      tag(g, x + c * 0.7, y + c * 0.08, '</>', '#7fe3ff', c)
    } else if (mood === 'think') {
      g.fillStyle = 'rgba(40, 60, 120, 0.12)'
      g.fillRect(x, y, c, c)
      tag(g, x + c * 0.74, y + c * 0.06, '?', '#ffe27a', c * 1.3)
    } else if (mood === 'sad') {
      g.fillStyle = 'rgba(40, 80, 170, 0.28)'
      g.fillRect(x, y, c, c)
      g.fillStyle = 'rgba(140, 210, 255, 0.9)'
      drop(g, x + c * 0.36, y + c * 0.55, c * 0.045)
      tag(g, x + c * 0.76, y + c * 0.06, '!', '#ff8a7a', c * 1.2)
    } else if (mood === 'sleep') {
      g.fillStyle = 'rgba(10, 14, 40, 0.5)'
      g.fillRect(x, y, c, c)
      tag(g, x + c * 0.62, y + c * 0.08, 'Zz', '#c9d4ff', c)
    }
    g.restore()
  }

  // ── drawn placeholders ───────────────────────────────────────────────────────────

  _drawPlaceholder(person, row) {
    for (const mood of MOODS) this._drawPlaceholderMood(person, MOOD[mood] * CELL, row * CELL, mood)
  }

  /** A chibi anime portrait: soft backdrop, hair, big eyes, and the mood in eyes and mouth. */
  _drawPlaceholderMood(p, x, y, mood) {
    const g = this.ctx
    const c = CELL
    const cx = x + c / 2
    g.save()
    g.beginPath()
    g.rect(x, y, c, c)
    g.clip()
    const bg = g.createLinearGradient(x, y, x, y + c)
    bg.addColorStop(0, mood === 'sleep' ? '#2a3156' : mood === 'sad' ? '#9db4e6' : '#ffe3ee')
    bg.addColorStop(1, mood === 'sleep' ? '#151a33' : mood === 'work' ? '#bfe9ff' : '#fff6f9')
    g.fillStyle = bg
    g.fillRect(x, y, c, c)

    // Hoodie collar, neck, face.
    g.fillStyle = p.hoodie
    ellipse(g, cx, y + c * 1.02, c * 0.46, c * 0.26)
    g.fillStyle = p.skin
    g.fillRect(cx - c * 0.07, y + c * 0.66, c * 0.14, c * 0.12)
    ellipse(g, cx, y + c * 0.5, c * 0.3, c * 0.32)

    // Hair: a cap over the top, with bangs, and a style variant at the sides.
    g.fillStyle = p.hair
    g.beginPath()
    g.ellipse(cx, y + c * 0.42, c * 0.34, c * 0.3, 0, Math.PI, 0)
    g.lineTo(cx + c * 0.34, y + c * 0.5)
    for (let i = 4; i >= 0; i--) {
      const bx = cx - c * 0.3 + (i / 4) * c * 0.6
      g.lineTo(bx + c * 0.06, y + c * 0.34)
      g.lineTo(bx, y + c * (0.42 + (i % 2) * 0.05))
    }
    g.closePath()
    g.fill()
    if (p.style === 1 || p.style === 3) {
      // Long hair falling past the cheeks.
      g.fillRect(cx - c * 0.36, y + c * 0.4, c * 0.1, c * 0.42)
      g.fillRect(cx + c * 0.26, y + c * 0.4, c * 0.1, c * 0.42)
    }
    if (p.style === 2) {
      // A cowlick.
      g.beginPath()
      g.moveTo(cx + c * 0.02, y + c * 0.13)
      g.quadraticCurveTo(cx + c * 0.12, y + c * 0.0, cx + c * 0.16, y + c * 0.08)
      g.quadraticCurveTo(cx + c * 0.08, y + c * 0.08, cx + c * 0.06, y + c * 0.15)
      g.fill()
    }

    // Eyes and mouth by mood.
    const ey = y + c * 0.54
    const ex = c * 0.12
    g.strokeStyle = '#2a1f2e'
    g.fillStyle = '#2a1f2e'
    g.lineWidth = c * 0.03
    g.lineCap = 'round'
    if (mood === 'happy') {
      for (const s of [-1, 1]) arc(g, cx + s * ex, ey + c * 0.02, c * 0.05, Math.PI, 0)
      g.fillStyle = '#c94060'
      g.beginPath()
      g.arc(cx, y + c * 0.66, c * 0.06, 0, Math.PI)
      g.fill()
      g.fillStyle = 'rgba(255, 110, 140, 0.45)'
      for (const s of [-1, 1]) ellipse(g, cx + s * c * 0.18, y + c * 0.62, c * 0.05, c * 0.03)
    } else if (mood === 'sleep') {
      for (const s of [-1, 1]) arc(g, cx + s * ex, ey - c * 0.01, c * 0.05, 0, Math.PI)
      g.beginPath()
      g.arc(cx, y + c * 0.68, c * 0.025, 0, Math.PI * 2)
      g.stroke()
      tag(g, x + c * 0.66, y + c * 0.1, 'Zz', '#c9d4ff', c)
    } else {
      // Open eyes: big irises with a highlight; their shape carries the mood.
      for (const s of [-1, 1]) {
        const lid = mood === 'work' ? 0.6 : 1
        g.fillStyle = '#2a1f2e'
        ellipse(g, cx + s * ex, ey + (mood === 'think' ? -c * 0.015 : 0), c * 0.048, c * 0.065 * lid)
        g.fillStyle = mood === 'sad' ? '#6aa8ff' : '#7a5cff'
        ellipse(g, cx + s * ex + (mood === 'think' ? c * 0.015 : 0), ey + c * 0.015, c * 0.032, c * 0.04 * lid)
        g.fillStyle = '#ffffff'
        ellipse(g, cx + s * ex - c * 0.015, ey - c * 0.02, c * 0.014, c * 0.014)
      }
      g.strokeStyle = '#2a1f2e'
      if (mood === 'sad') {
        arc(g, cx, y + c * 0.7, c * 0.045, Math.PI, 0)
        g.fillStyle = 'rgba(140, 210, 255, 0.95)'
        drop(g, cx - ex - c * 0.03, ey + c * 0.08, c * 0.03)
      } else if (mood === 'think') {
        g.beginPath()
        g.arc(cx + c * 0.03, y + c * 0.67, c * 0.022, 0, Math.PI * 2)
        g.stroke()
        tag(g, x + c * 0.74, y + c * 0.06, '?', '#f0b030', c * 1.3)
      } else if (mood === 'work') {
        g.beginPath()
        g.moveTo(cx - c * 0.04, y + c * 0.67)
        g.lineTo(cx + c * 0.04, y + c * 0.67)
        g.stroke()
        // Glasses, for the focused face.
        g.lineWidth = c * 0.018
        for (const s of [-1, 1]) {
          g.beginPath()
          g.arc(cx + s * ex, ey, c * 0.075, 0, Math.PI * 2)
          g.stroke()
        }
        const glow = g.createLinearGradient(0, y + c, 0, y + c * 0.55)
        glow.addColorStop(0, 'rgba(90, 200, 255, 0.35)')
        glow.addColorStop(1, 'rgba(90, 200, 255, 0)')
        g.fillStyle = glow
        g.fillRect(x, y, c, c)
      } else {
        arc(g, cx, y + c * 0.64, c * 0.04, 0.15 * Math.PI, 0.85 * Math.PI)
      }
    }
    g.restore()
  }
}

// ── canvas helpers ─────────────────────────────────────────────────────────────────

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

function ellipse(g, x, y, rx, ry) {
  g.beginPath()
  g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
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
    const rr = i % 2 ? r * 0.3 : r
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr)
  }
  g.closePath()
  g.fill()
}

function tag(g, x, y, text, color, c) {
  g.font = `bold ${Math.round(c * 0.2)}px system-ui, sans-serif`
  g.textBaseline = 'top'
  g.lineWidth = c * 0.03
  g.strokeStyle = 'rgba(0, 0, 0, 0.45)'
  g.strokeText(text, x, y)
  g.fillStyle = color
  g.fillText(text, x, y)
}
