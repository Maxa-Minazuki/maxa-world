import * as THREE from 'three'
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js'
import { bendPoint } from '../core/curve.js'

/**
 * Demo mode only: clients come to SELUNEA. A guest in festive clothes walks in through the
 * gate, sits down across the low table from one of the department's classmates, and the two
 * talk — little speech bubbles take turns over their heads (typing dots, a ring, an
 * invitation envelope). Then the guest is delighted, bows, and walks home.
 *
 * It is scenery for the made-up class in `?demo`, never shown over real sessions: the real
 * colony only ever draws what is actually happening. Every guest, leg and cushion is one
 * BatchedMesh (one draw call); the bubbles are a handful of sprites.
 */

const DEPARTMENT = 'SELUNEA'
/** At most this many guests in the house at once. */
const MAX_GUESTS = 2
const WALK_SPEED = 1.9
/** How long a guest waits at the table for a host who stepped away before giving up. */
const PATIENCE = 14
/** How long each line of the conversation takes, typing included. */
const LINE_EVERY = 2.8
/** The first part of each line is the "typing…" before the message lands. */
const TYPING_FOR = 0.9
const HAPPY_FOR = 2.6
const BOW_FOR = 1.1
/** Quiet time before the next guest comes in, in seconds. */
const NEXT_GUEST = [6, 14]

/** Toi best: white and gold, a deep red, emerald, royal blue — with a sash and maybe a hat. */
const LOOKS = [
  { outfit: 0xf6efe0, sash: 0xd4a63a, skin: 0xffe3d0, hair: 0x1d1a22, hat: 0xd4a63a },
  { outfit: 0xb8323f, sash: 0xf2d27a, skin: 0xf8d5bd, hair: 0x2f2018, hat: null },
  { outfit: 0x1f7a5a, sash: 0xf2d27a, skin: 0xf1c6a5, hair: 0x1d1a22, hat: 0xf6efe0 },
  { outfit: 0x2f4f9a, sash: 0xf6efe0, skin: 0xffe3d0, hair: 0x5a3420, hat: null },
  { outfit: 0xf3b7c8, sash: 0xffffff, skin: 0xf8d5bd, hair: 0x3a2a4a, hat: null },
]

/**
 * Who comes, and what they talk about. Lines alternate, client first; `icon` is the bubble
 * over the speaker's head while that line is up. Made up for the demo, in the voice of a
 * SELUNEA order: premium web invitations for weddings and tois in Kazakhstan.
 */
const SCRIPTS = [
  {
    client: 'Айгерим',
    order: 'Свадебное приглашение',
    lines: [
      { text: 'Здравствуйте! Хочу приглашение на свадьбу 💍', icon: 'ring' },
      { text: 'Здравствуйте, Айгерим! Поздравляем 🌸 Когда и где торжество?', icon: 'dots' },
      { text: '14 июня, ресторан «Алтын Сарай», Алматы', icon: 'dots' },
      { text: 'Сделаем на казахском и русском, с картой и обратным отсчётом. RSVP-форму добавить?', icon: 'letter' },
      { text: 'Да! Чтобы гости сразу отвечали, придут или нет', icon: 'dots' },
      { text: 'Готово — вот черновик 💌', icon: 'letter' },
      { text: 'Очень красиво! Беру ❤', icon: 'heart' },
    ],
  },
  {
    client: 'Данияр',
    order: 'Юбилей папы, 60 лет',
    lines: [
      { text: 'Сәлеметсіз бе! У папы юбилей, 60 лет', icon: 'dots' },
      { text: 'Сәлеметсіз бе, Данияр! Какой стиль хотите — классика или современный?', icon: 'dots' },
      { text: 'Классика, золото и национальный орнамент', icon: 'ring' },
      { text: 'Добавим фото папы и видео-поздравление от семьи. Подойдёт?', icon: 'letter' },
      { text: 'Отлично, и музыку домбры на фоне', icon: 'dots' },
      { text: 'Сделали! Посмотрите 💌', icon: 'letter' },
      { text: 'Рахмет, это лучше, чем я представлял! ❤', icon: 'heart' },
    ],
  },
  {
    client: 'Асель',
    order: 'День рождения дочки',
    lines: [
      { text: 'Привет! Дочке 5 лет, нужен яркий пригласительный 🎈', icon: 'dots' },
      { text: 'Привет, Асель! Какая тема праздника?', icon: 'dots' },
      { text: 'Единороги и радуга 🦄', icon: 'heart' },
      { text: 'Сделаем анимацию с единорогом и список подарков для гостей', icon: 'letter' },
      { text: 'Ой, она будет в восторге!', icon: 'dots' },
      { text: 'Вот ссылка на готовое приглашение 💌', icon: 'letter' },
      { text: 'Спасибо огромное! ❤', icon: 'heart' },
    ],
  },
  {
    client: 'Ерлан',
    order: 'Қыз ұзату',
    lines: [
      { text: 'Добрый день! Готовим қыз ұзату для сестры', icon: 'dots' },
      { text: 'Добрый день, Ерлан! Поздравляем вашу семью 🌸', icon: 'dots' },
      { text: 'Нужно на казахском, торжественно и с программой вечера', icon: 'ring' },
      { text: 'Добавим программу по часам, дресс-код и карту проезда', icon: 'letter' },
      { text: 'Супер, и чтобы родственники могли подтвердить участие', icon: 'dots' },
      { text: 'Всё готово, проверьте 💌', icon: 'letter' },
      { text: 'Керемет! Отправляем всем ❤', icon: 'heart' },
    ],
  },
]
/** After a visit the host keeps the chat on their card for a while, marked finished. */
const KEEP_CHAT_FOR = 90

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

/** A festive chibi guest facing −z, without legs: body, sash, head, hair, face, maybe a hat. */
function guestGeometry(look) {
  const parts = [
    painted(new THREE.CapsuleGeometry(0.24, 0.32, 4, 10).translate(0, 0.63, 0), look.outfit),
    // A sash across the chest.
    painted(new THREE.TorusGeometry(0.245, 0.035, 6, 18).rotateX(Math.PI / 2).rotateZ(0.5).translate(0, 0.72, 0), look.sash),
    painted(new THREE.SphereGeometry(0.28, 16, 12).translate(0, 1.1, 0), look.skin),
    painted(new THREE.SphereGeometry(0.3, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55).translate(0, 1.12, 0.02), look.hair),
    painted(new THREE.SphereGeometry(0.036, 6, 4).scale(1, 1.4, 0.6).translate(-0.095, 1.09, -0.265), 0x241c26),
    painted(new THREE.SphereGeometry(0.036, 6, 4).scale(1, 1.4, 0.6).translate(0.095, 1.09, -0.265), 0x241c26),
    painted(new THREE.SphereGeometry(0.046, 6, 4).scale(1, 0.5, 0.4).translate(-0.155, 1.02, -0.245), 0xff9aa8),
    painted(new THREE.SphereGeometry(0.046, 6, 4).scale(1, 0.5, 0.4).translate(0.155, 1.02, -0.245), 0xff9aa8),
  ]
  if (look.hat !== null) {
    // A little round toi cap, with an owl-feather tuft.
    parts.push(painted(new THREE.CylinderGeometry(0.17, 0.2, 0.13, 14).translate(0, 1.38, 0.02), look.hat))
    parts.push(painted(new THREE.ConeGeometry(0.03, 0.18, 5).translate(0.04, 1.52, 0.02), 0xffffff))
  }
  return merge(parts)
}

function cushionGeometry() {
  return merge([
    painted(new THREE.BoxGeometry(0.62, 0.09, 0.62).translate(0, 0.045, 0), 0xc23a52),
    painted(new THREE.BoxGeometry(0.5, 0.02, 0.5).translate(0, 0.1, 0), 0xe8b04a),
  ])
}

// ── speech bubbles ─────────────────────────────────────────────────────────────────────

function bubbleTexture(kind) {
  const S = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = S
  const g = canvas.getContext('2d')
  // The bubble: a soft white rounded square with a tail at the bottom left.
  g.fillStyle = 'rgba(255, 253, 248, 0.97)'
  g.strokeStyle = 'rgba(60, 40, 60, 0.25)'
  g.lineWidth = 4
  g.beginPath()
  g.roundRect(10, 8, S - 20, S - 34, 26)
  g.moveTo(34, S - 28)
  g.lineTo(26, S - 6)
  g.lineTo(54, S - 28)
  g.fill()
  g.stroke()
  const cx = S / 2
  const cy = 8 + (S - 34) / 2
  g.lineCap = 'round'
  g.lineJoin = 'round'
  if (kind === 'dots') {
    g.fillStyle = '#7a6f86'
    for (const dx of [-24, 0, 24]) {
      g.beginPath()
      g.arc(cx + dx, cy, 8, 0, Math.PI * 2)
      g.fill()
    }
  } else if (kind === 'ring') {
    g.strokeStyle = '#d4a63a'
    g.lineWidth = 8
    g.beginPath()
    g.arc(cx, cy + 10, 20, 0, Math.PI * 2)
    g.stroke()
    g.fillStyle = '#8fd8f0'
    g.beginPath()
    g.moveTo(cx, cy - 30)
    g.lineTo(cx + 14, cy - 16)
    g.lineTo(cx, cy - 6)
    g.lineTo(cx - 14, cy - 16)
    g.closePath()
    g.fill()
  } else if (kind === 'letter') {
    g.fillStyle = '#ee7fa8'
    g.beginPath()
    g.roundRect(cx - 32, cy - 22, 64, 44, 6)
    g.fill()
    g.strokeStyle = '#fff6f9'
    g.lineWidth = 5
    g.beginPath()
    g.moveTo(cx - 30, cy - 18)
    g.lineTo(cx, cy + 4)
    g.lineTo(cx + 30, cy - 18)
    g.stroke()
    g.fillStyle = '#d4a63a'
    g.beginPath()
    g.arc(cx, cy + 4, 7, 0, Math.PI * 2)
    g.fill()
  } else if (kind === 'heart' || kind === 'happy') {
    g.fillStyle = kind === 'heart' ? '#ee5f8a' : '#ff7a9c'
    g.beginPath()
    g.moveTo(cx, cy + 26)
    g.bezierCurveTo(cx - 44, cy - 2, cx - 26, cy - 38, cx, cy - 16)
    g.bezierCurveTo(cx + 26, cy - 38, cx + 44, cy - 2, cx, cy + 26)
    g.fill()
    if (kind === 'happy') {
      g.fillStyle = '#f2c94c'
      for (const [x, y, r] of [[cx + 34, cy - 24, 7], [cx - 36, cy - 20, 5], [cx + 30, cy + 18, 4]]) {
        g.beginPath()
        g.arc(x, y, r, 0, Math.PI * 2)
        g.fill()
      }
    }
  } else if (kind === 'done') {
    g.strokeStyle = '#3fae74'
    g.lineWidth = 12
    g.beginPath()
    g.moveTo(cx - 24, cy + 2)
    g.lineTo(cx - 6, cy + 20)
    g.lineTo(cx + 28, cy - 18)
    g.stroke()
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

const _m = new THREE.Matrix4()
const _m2 = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _e = new THREE.Euler()
const _v = new THREE.Vector3()
const _s = new THREE.Vector3(1, 1, 1)
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0)

export class ClientVisits {
  constructor(scene) {
    this.scene = scene
    this.group = new THREE.Group()
    this.group.name = 'client-visits'
    scene.add(this.group)

    const geos = LOOKS.map(guestGeometry)
    const legGeo = painted(new THREE.BoxGeometry(0.12, 0.36, 0.13).translate(0, -0.18, 0), 0x2a2a34)
    const cushionGeo = cushionGeometry()
    const all = [...geos, legGeo, cushionGeo]
    const verts = all.reduce((n, g) => n + g.attributes.position.count, 0)
    this.batch = new THREE.BatchedMesh(MAX_GUESTS * 4, verts, 0, new THREE.MeshLambertMaterial({ vertexColors: true }))
    this.batch.name = 'client-batch'
    this.batch.frustumCulled = false
    this.batch.sortObjects = false
    this.batch.castShadow = false
    const ids = all.map((g) => this.batch.addGeometry(g))
    all.forEach((g) => g.dispose())
    this._lookIds = ids.slice(0, LOOKS.length)
    this.group.add(this.batch)

    this.bubbleMats = {}
    for (const kind of ['dots', 'ring', 'letter', 'heart', 'happy', 'done']) {
      this.bubbleMats[kind] = new THREE.SpriteMaterial({ map: bubbleTexture(kind), depthTest: false, depthWrite: false, transparent: true, toneMapped: false })
    }

    this.guests = []
    for (let i = 0; i < MAX_GUESTS; i++) {
      const guest = {
        slot: i,
        state: 'away',
        wait: 2 + i * 7,
        look: i,
        body: this.batch.addInstance(this._lookIds[i % LOOKS.length]),
        legs: [this.batch.addInstance(ids[LOOKS.length]), this.batch.addInstance(ids[LOOKS.length])],
        cushion: this.batch.addInstance(ids[LOOKS.length + 1]),
        pos: new THREE.Vector3(),
        yaw: 0,
        path: null,
        host: null,
        seat: new THREE.Vector3(),
        t: 0,
        phase: Math.random() * 6,
        bubbles: [new THREE.Sprite(this.bubbleMats.dots), new THREE.Sprite(this.bubbleMats.dots)],
      }
      for (const b of guest.bubbles) {
        b.visible = false
        b.renderOrder = 30
        b.center.set(0.3, 0)
        this.group.add(b)
      }
      this._hide(guest)
      this.guests.push(guest)
    }
  }

  _hide(guest) {
    for (const id of [guest.body, guest.legs[0], guest.legs[1], guest.cushion]) this.batch.setMatrixAt(id, HIDDEN)
    for (const b of guest.bubbles) b.visible = false
  }

  /** A SELUNEA classmate sitting at a desk, not already hosting somebody. */
  _pickHost(colony) {
    const busy = new Set(this.guests.map((g) => g.host?.id).filter(Boolean))
    const candidates = colony.astronauts.agents.filter(
      (a) => a.thread?.project === DEPARTMENT && a.seated && a.status === 'working' && a.anchor && !busy.has(a.id)
    )
    if (!candidates.length) return null
    return candidates[Math.floor(Math.random() * candidates.length)]
  }

  /** Across the table from the host: the host's seat mirrored through the desk. */
  _seatAcross(colony, host) {
    const ax = host.anchor.x
    const az = host.anchor.z
    const dx = ax - host.pos.x
    const dz = az - host.pos.z
    const len = Math.hypot(dx, dz) || 1
    const reach = Math.max(1.3, len)
    const plot = colony.plots.get(DEPARTMENT)
    const ok = (x, z) => (!plot || plot.containsWorld(x, z, 0.3)) && !colony.nav?.isBlocked(x, z)
    // Straight across first, then the two ends of the table.
    const options = [
      [ax + (dx / len) * reach, az + (dz / len) * reach],
      [ax - (dz / len) * reach, az + (dx / len) * reach],
      [ax + (dz / len) * reach, az - (dx / len) * reach],
    ]
    for (const [x, z] of options) if (ok(x, z)) return { x, z }
    return null
  }

  _route(colony, from, to) {
    const path = colony.nav?.findPath(from.x, from.z, to.x, to.z)
    return path && path.length ? path.map((p) => ({ x: p.x, z: p.z })) : [{ x: to.x, z: to.z }]
  }

  update(dt, elapsed, colony, camera) {
    dt = Math.min(dt, 0.1)
    if (!colony?.ship || !colony.astronauts) return
    const door = colony.ship.shipDoor(this._door || (this._door = new THREE.Vector3()))
    for (const guest of this.guests) this._step(guest, dt, elapsed, colony, door, camera)
  }

  _step(guest, dt, elapsed, colony, door, camera) {
    const host = guest.host
    // The host went home: the visit ends politely.
    if (host && (guest.state === 'seated' || guest.state === 'walk-in') && host.state === 'gone') {
      this._leave(guest, colony, door)
    }

    switch (guest.state) {
      case 'away': {
        guest.wait -= dt
        if (guest.wait > 0) return this._hide(guest)
        const next = this._pickHost(colony)
        const seat = next && this._seatAcross(colony, next)
        if (!seat) {
          guest.wait = 3
          return this._hide(guest)
        }
        guest.host = next
        guest.script = SCRIPTS[(this._scriptAt = ((this._scriptAt ?? Math.floor(Math.random() * SCRIPTS.length)) + 1) % SCRIPTS.length)]
        guest.seat.set(seat.x, 0, seat.z)
        guest.look = (guest.look + 1 + Math.floor(Math.random() * (LOOKS.length - 1))) % LOOKS.length
        this.batch.setGeometryIdAt(guest.body, this._lookIds[guest.look])
        guest.pos.set(door.x, 0, door.z)
        guest.path = this._route(colony, guest.pos, guest.seat)
        guest.state = 'walk-in'
        break
      }
      case 'walk-in':
        if (this._walk(guest, dt)) {
          guest.state = 'seated'
          guest.t = 0
        }
        break
      case 'seated':
        // The host stepped away from the desk (a demo classmate stands up between jobs): the
        // conversation pauses and the guest waits, for a while.
        guest.away = present(host) ? 0 : (guest.away || 0) + dt
        if (guest.away > PATIENCE) {
          this._leave(guest, colony, door)
          break
        }
        if (!guest.away) guest.t += dt
        if (guest.t > guest.script.lines.length * LINE_EVERY) {
          guest.state = 'happy'
          guest.t = 0
        }
        break
      case 'happy':
        guest.t += dt
        if (guest.t > HAPPY_FOR) {
          guest.state = 'bow'
          guest.t = 0
        }
        break
      case 'bow':
        guest.t += dt
        if (guest.t > BOW_FOR) this._leave(guest, colony, door)
        break
      case 'walk-out':
        if (this._walk(guest, dt)) {
          guest.state = 'away'
          guest.host = null
          guest.wait = NEXT_GUEST[0] + Math.random() * (NEXT_GUEST[1] - NEXT_GUEST[0])
          return this._hide(guest)
        }
        break
    }
    this._pose(guest, elapsed, colony)
    this._bubbles(guest, elapsed, colony, camera)
  }

  _leave(guest, colony, door) {
    // The host keeps the conversation for a while, so a click after the guest has gone
    // still shows how it ended.
    if (guest.host && guest.script) {
      const done = guest.state === 'bow' || guest.state === 'happy'
      ;(this._recent ||= new Map()).set(guest.host.id, { chat: this._chat(guest, done ? 'done' : 'left'), until: performance.now() + KEEP_CHAT_FOR * 1000 })
    }
    guest.state = 'walk-out'
    guest.path = this._route(colony, guest.pos, door)
  }

  /** One step along the path; true on arrival. */
  _walk(guest, dt) {
    const wp = guest.path?.[0]
    if (!wp) return true
    const dx = wp.x - guest.pos.x
    const dz = wp.z - guest.pos.z
    const d = Math.hypot(dx, dz)
    const step = WALK_SPEED * dt
    if (d <= step) {
      guest.pos.x = wp.x
      guest.pos.z = wp.z
      guest.path.shift()
      return guest.path.length === 0
    }
    guest.pos.x += (dx / d) * step
    guest.pos.z += (dz / d) * step
    guest.yaw = turnToward(guest.yaw, Math.atan2(-dx, -dz), dt * 9)
    return false
  }

  _pose(guest, elapsed, colony) {
    const ground = colony.groundAt(guest.pos.x, guest.pos.z)
    const walking = guest.state === 'walk-in' || guest.state === 'walk-out'
    const seated = guest.state === 'seated' || guest.state === 'happy' || guest.state === 'bow'
    if (seated && guest.host) {
      // Face the host across the table.
      const dx = guest.host.pos.x - guest.pos.x
      const dz = guest.host.pos.z - guest.pos.z
      guest.yaw = turnToward(guest.yaw, Math.atan2(-dx, -dz), 0.2)
    }
    const t = elapsed * 7.5 + guest.phase
    let lift = walking ? Math.abs(Math.sin(t)) * 0.05 : 0
    let pitch = 0
    let drop = 0
    if (seated) drop = -0.3
    if (guest.state === 'happy') lift = Math.abs(Math.sin(elapsed * 9)) * 0.14
    if (guest.state === 'bow') pitch = Math.sin(Math.min(1, guest.t / BOW_FOR) * Math.PI) * 0.55

    _q.setFromEuler(_e.set(0, guest.yaw, 0))
    _m.compose(_v.set(guest.pos.x, ground + drop + lift, guest.pos.z), _q, _s)
    // Bow from the hips: tip forward (toward −z) about the waist.
    if (pitch) {
      _m2.makeTranslation(0, 0.4, 0)
      _m.multiply(_m2)
      _m.multiply(_m2.makeRotationX(-pitch))
      _m.multiply(_m2.makeTranslation(0, -0.4, 0))
    }
    this.batch.setMatrixAt(guest.body, _m)

    // Legs: swinging while walking, straight out in front when sitting on the floor.
    _q.setFromEuler(_e.set(0, guest.yaw, 0))
    _m.compose(_v.set(guest.pos.x, ground + drop + lift, guest.pos.z), _q, _s)
    for (let s = 0; s < 2; s++) {
      const swing = walking ? Math.sin(t + (s ? 0 : Math.PI)) * 0.55 : seated ? Math.PI / 2 : 0
      _m2.compose(_v.set(s ? 0.1 : -0.1, 0.4, seated ? -0.02 : 0), _q.setFromEuler(_e.set(swing, 0, 0)), _s)
      this.batch.setMatrixAt(guest.legs[s], _m2.premultiply(_m))
    }

    if (seated) {
      _q.setFromEuler(_e.set(0, guest.yaw, 0))
      _m.compose(_v.set(guest.pos.x, ground, guest.pos.z), _q, _s)
      this.batch.setMatrixAt(guest.cushion, _m)
    } else this.batch.setMatrixAt(guest.cushion, HIDDEN)
  }

  _bubbles(guest, elapsed, colony, camera) {
    const [mine, theirs] = guest.bubbles
    mine.visible = theirs.visible = false
    const host = guest.host
    if (!host) return
    let mineKind = null
    let theirKind = null
    if (guest.state === 'seated' && guest.away) {
      // Waiting for the host to come back to the desk.
      if (Math.floor(elapsed / 1.6) % 2 === 0) mineKind = 'dots'
    } else if (guest.state === 'seated') {
      // Turns: the guest speaks, then the host answers, with a beat of silence between.
      const line = Math.floor(guest.t / LINE_EVERY)
      const within = guest.t - line * LINE_EVERY
      const said = guest.script.lines[line]
      if (said && within < LINE_EVERY * 0.85) {
        // Typing dots first, then what the line is about.
        const kind = within < TYPING_FOR ? 'dots' : said.icon
        if (line % 2 === 0) mineKind = kind
        else theirKind = kind
      }
    } else if (guest.state === 'happy') {
      mineKind = 'happy'
      theirKind = 'done'
    }
    const scaleAt = (p) => {
      const d = camera ? camera.position.distanceTo(p) : 30
      return THREE.MathUtils.clamp(0.42 + d * 0.012, 0.5, 1.6)
    }
    const ground = colony.groundAt(guest.pos.x, guest.pos.z)
    if (mineKind) {
      mine.material = this.bubbleMats[mineKind]
      bendPoint(mine.position.set(guest.pos.x, ground + (guest.state === 'happy' ? 1.55 : 1.3), guest.pos.z))
      const s = scaleAt(mine.position) * pop(guest.t % LINE_EVERY)
      mine.scale.set(s, s, 1)
      mine.visible = true
    }
    if (theirKind) {
      theirs.material = this.bubbleMats[theirKind]
      // Beside the host's head rather than over it, where the status badge lives.
      bendPoint(theirs.position.set(host.pos.x, (host.pos.y || 0) + 1.5, host.pos.z))
      const s = scaleAt(theirs.position) * pop(guest.t % LINE_EVERY)
      theirs.scale.set(s, s, 1)
      theirs.visible = true
    }
  }

  /**
   * The conversation a classmate is having (or just had) with a guest, for their card:
   * `{ client, order, state, messages: [{ from, text }], typing }`, or null.
   */
  conversationFor(agentId) {
    const guest = this.guests.find((g) => g.host?.id === agentId && g.script && g.state !== 'away')
    if (guest && guest.state !== 'walk-out') return this._chat(guest)
    const recent = this._recent?.get(agentId)
    if (recent && recent.until > performance.now()) return recent.chat
    return null
  }

  _chat(guest, ended = null) {
    const lines = guest.script.lines
    let shown = 0
    let typing = null
    if (guest.state === 'walk-in') shown = 0
    else if (guest.state === 'seated') {
      const line = Math.floor(guest.t / LINE_EVERY)
      const within = guest.t - line * LINE_EVERY
      shown = Math.min(lines.length, line + (within >= TYPING_FOR ? 1 : 0))
      if (line < lines.length && within < TYPING_FOR) typing = line % 2 === 0 ? 'client' : 'host'
      if (guest.away) typing = null
    } else shown = lines.length
    const state = ended || (guest.state === 'walk-in' ? 'coming' : guest.state === 'seated' ? (guest.away ? 'waiting' : 'talking') : 'done')
    return {
      client: guest.script.client,
      order: guest.script.order,
      state,
      typing,
      messages: lines.slice(0, shown).map((l, i) => ({ from: i % 2 === 0 ? 'client' : 'host', text: l.text })),
    }
  }

  dispose() {
    this.batch.dispose()
    this.batch.material.dispose()
    for (const m of Object.values(this.bubbleMats)) {
      m.map.dispose()
      m.dispose()
    }
    this.group.removeFromParent()
  }
}

/**
 * Whether the host is at the desk. Between jobs a demo classmate gets up — waiting on you
 * or idle — but stays within a few steps of the table, which is close enough to talk.
 */
function present(host) {
  if (!host || host.state === 'gone' || !host.anchor) return false
  if (host.seated) return true
  return host.state === 'at-site' && Math.hypot(host.pos.x - host.anchor.x, host.pos.z - host.anchor.z) < 4.5
}

/** A bubble pops in over its first fifth of a second. */
function pop(t) {
  const k = Math.min(1, t / 0.2)
  return 0.6 + 0.4 * (1 - Math.pow(1 - k, 3))
}

function turnToward(from, to, k) {
  let d = to - from
  d = Math.atan2(Math.sin(d), Math.cos(d))
  return from + d * Math.min(1, k)
}
