import * as THREE from 'three'
import { withCurve } from '../core/curve.js'

/**
 * Maxa World: a column of light over every department where somebody needs you — amber when
 * a session waits on your reply, red when one is stuck. It stands tall enough to read from
 * the farthest zoom, where the badges over heads are a few pixels, and breathes on the same
 * 1.2 s beat as those badges. A ring on the floor ripples outward from its foot.
 *
 * Two instanced draws for the whole colony, additive and unlit, never in the shadow pass.
 */

const CAP = 48
const HEIGHT = 30
const RADIUS = 0.62
const PERIOD = 1.2

export const BEACON_COLOR = {
  waiting: new THREE.Color(1.0, 0.62, 0.14),
  blocked: new THREE.Color(1.0, 0.2, 0.16),
}

export class Beacons {
  constructor(parent) {
    this.group = new THREE.Group()
    this.group.name = 'beacons'
    parent.add(this.group)

    // The column: an open cylinder whose light thins out toward the top and toward its rim,
    // so it reads as a shaft of light rather than a tube.
    const colGeo = new THREE.CylinderGeometry(RADIUS * 0.55, RADIUS, HEIGHT, 14, 1, true)
    colGeo.translate(0, HEIGHT / 2, 0)
    this.column = new THREE.InstancedMesh(colGeo, fadeMaterial('column'), CAP)

    const ringGeo = new THREE.RingGeometry(0.82, 1, 48, 1)
    ringGeo.rotateX(-Math.PI / 2)
    this.ring = new THREE.InstancedMesh(ringGeo, fadeMaterial('ring'), CAP)

    for (const mesh of [this.column, this.ring]) {
      mesh.count = 0
      mesh.frustumCulled = false
      mesh.castShadow = mesh.receiveShadow = false
      mesh.renderOrder = 4
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3)
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
      this.group.add(mesh)
    }
    this.sites = []
    this._m = new THREE.Matrix4()
    this._q = new THREE.Quaternion()
    this._p = new THREE.Vector3()
    this._s = new THREE.Vector3()
    this._c = new THREE.Color()
  }

  /** @param {{x:number,y:number,z:number,status:'waiting'|'blocked',reach:number,phase:number}[]} sites */
  setSites(sites) {
    this.sites = sites.slice(0, CAP)
  }

  update(elapsed, night) {
    const n = this.sites.length
    this.column.count = this.ring.count = n
    if (!n) return
    // Light columns are brighter in the dark, but never vanish at noon.
    const gain = 0.55 + night * 0.45
    for (let i = 0; i < n; i++) {
      const s = this.sites[i]
      const beat = 0.5 + 0.5 * Math.sin((elapsed * Math.PI * 2) / PERIOD + s.phase)
      const w = 1 + beat * 0.15
      this._p.set(s.x, s.y, s.z)
      this._s.set(w, 1, w)
      this._m.compose(this._p, this._q, this._s)
      this.column.setMatrixAt(i, this._m)
      this._c.copy(BEACON_COLOR[s.status]).multiplyScalar(gain * (0.75 + beat * 0.35))
      this.column.setColorAt(i, this._c)

      // The ring grows from the foot to the room's edge and fades as it goes.
      const t = ((elapsed / (PERIOD * 1.5) + s.phase) % 1 + 1) % 1
      const r = 1 + t * (s.reach - 1)
      this._p.y = s.y + 0.08
      this._s.set(r, 1, r)
      this._m.compose(this._p, this._q, this._s)
      this.ring.setMatrixAt(i, this._m)
      this._c.copy(BEACON_COLOR[s.status]).multiplyScalar(gain * (1 - t) * 1.2)
      this.ring.setColorAt(i, this._c)
    }
    for (const mesh of [this.column, this.ring]) {
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor.needsUpdate = true
    }
  }

  dispose() {
    for (const mesh of [this.column, this.ring]) {
      mesh.geometry.dispose()
      mesh.material.dispose()
      mesh.dispose()
    }
    this.group.removeFromParent()
  }
}

function fadeMaterial(kind) {
  const material = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    fog: false,
    toneMapped: false,
  })
  material.onBeforeCompile = (shader) => {
    withCurve(shader)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vFade;')
      .replace(
        '#include <begin_vertex>',
        kind === 'column'
          ? `#include <begin_vertex>\nvFade = pow(1.0 - clamp(position.y / ${HEIGHT.toFixed(1)}, 0.0, 1.0), 1.6);`
          : '#include <begin_vertex>\nvFade = 1.0;',
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vFade;')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb *= vFade;')
  }
  material.customProgramCacheKey = () => `beacon-${kind}`
  return material
}
