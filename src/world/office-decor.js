import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js'
import { J, box, cyl, cone, sphere } from './japan-kit.js'

/**
 * The office's furniture — what fills a department's floor between the workstations:
 * plants, a water cooler, a drinks machine, bookshelves, a meeting table with cushions.
 *
 * Built from japan-kit parts, so every piece paints from the kit's gradient atlas and a
 * whole floor's worth merges into one mesh with one material (see `Plot._buildClutter`).
 * Authored in world units standing on y = 0; a chibi classmate is about 1.1 tall.
 */

const merge = (parts) => {
  const flat = parts.flat()
  const g = BufferGeometryUtils.mergeGeometries(flat, false)
  flat.forEach((p) => p.dispose())
  return g
}

export const DECOR = {
  plant: () =>
    merge([
      cyl(0.2, 0.15, 0.36, J.CORAL, { seg: 10 }),
      cyl(0.19, 0.19, 0.03, J.WOOD, { y: 0.34, seg: 10 }),
      sphere(0.26, J.MOSS, { y: 0.42, seg: 8 }),
      sphere(0.2, J.MOSS, { x: 0.14, y: 0.66, seg: 8 }),
      sphere(0.17, J.MOSS, { x: -0.12, y: 0.74, seg: 8 }),
    ]),

  bamboo: () => {
    const parts = [box(0.42, 0.3, 0.42, J.SLATE)]
    for (const [x, z, h] of [[-0.08, 0.05, 1.3], [0.09, -0.06, 1.05], [0.02, 0.1, 0.85]]) {
      parts.push(cyl(0.035, 0.035, h, J.MOSS, { x, y: 0.3, z, seg: 6 }))
      for (let k = 1; k < 4; k++) parts.push(cyl(0.042, 0.042, 0.03, J.MOSS, { x, y: 0.3 + (h * k) / 4, z, seg: 6 }))
      parts.push(cone(0.16, 0.3, J.MOSS, { x: x + 0.08, y: 0.3 + h - 0.15, z, rz: -1.1, seg: 4 }))
    }
    return merge(parts)
  },

  waterCooler: () =>
    merge([
      box(0.36, 0.78, 0.34, J.WHITE),
      box(0.2, 0.06, 0.04, J.SKY, { y: 0.48, z: 0.18 }),
      cyl(0.15, 0.15, 0.34, J.GLASS, { y: 0.78, seg: 12 }),
      cyl(0.1, 0.15, 0.06, J.GLASS, { y: 1.12, seg: 12 }),
    ]),

  drinks: () =>
    merge([
      box(0.7, 1.35, 0.5, J.RED),
      box(0.54, 0.62, 0.03, J.WHITE, { y: 0.55, z: 0.255 }),
      ...[0, 1, 2].flatMap((r) =>
        [0, 1, 2, 3].map((c) => cyl(0.045, 0.045, 0.12, [J.SKY, J.CORAL, J.MOSS, J.ACCENT][(r + c) % 4], { x: -0.18 + c * 0.12, y: 0.62 + r * 0.17, z: 0.24, seg: 6 }))
      ),
      box(0.18, 0.12, 0.03, J.CHARCOAL, { y: 0.25, z: 0.26 }),
    ]),

  shelf: () => {
    const parts = [box(1.1, 0.7, 0.32, J.WOOD), box(1.04, 0.03, 0.3, J.CEDAR, { y: 0.34 })]
    const cells = [J.RED, J.SKY, J.MOSS, J.CORAL, J.ACCENT, J.WHITE, J.GLASS]
    for (let shelf = 0; shelf < 2; shelf++) {
      for (let i = 0; i < 7; i++) {
        parts.push(box(0.1, 0.24 + (i % 3) * 0.03, 0.22, cells[(i + shelf * 3) % cells.length], { x: -0.42 + i * 0.13, y: 0.05 + shelf * 0.34, z: 0.02 }))
      }
    }
    parts.push(sphere(0.1, J.MOSS, { x: 0.38, y: 0.7, seg: 7 }), cyl(0.07, 0.06, 0.08, J.CORAL, { x: 0.38, y: 0.7, seg: 8 }))
    return merge(parts)
  },

  meeting: () => {
    // A round low table for a stand-up that sat down, with four cushions round it.
    const parts = [cyl(0.5, 0.5, 0.05, J.CEDAR, { y: 0.24, seg: 18 }), cyl(0.08, 0.12, 0.24, J.WOOD, { seg: 8 })]
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4
      parts.push(box(0.34, 0.07, 0.34, J.ACCENT, { x: Math.cos(a) * 0.78, z: Math.sin(a) * 0.78, ry: a }))
    }
    parts.push(cyl(0.05, 0.04, 0.07, J.WHITE, { x: 0.12, y: 0.29, z: 0.05, seg: 8 }), cyl(0.05, 0.04, 0.07, J.WHITE, { x: -0.15, y: 0.29, z: -0.1, seg: 8 }))
    return merge(parts)
  },

  bench: () =>
    merge([
      box(1.2, 0.06, 0.42, J.CEDAR, { y: 0.36 }),
      box(1.2, 0.3, 0.06, J.CEDAR, { y: 0.42, z: -0.2, rx: -0.15 }),
      ...[-0.5, 0.5].map((x) => box(0.08, 0.36, 0.36, J.WOOD, { x })),
      box(0.32, 0.08, 0.3, J.ACCENT, { x: -0.25, y: 0.42 }),
    ]),

  lantern: () =>
    merge([
      box(0.4, 0.12, 0.4, J.STONE),
      cyl(0.07, 0.09, 0.5, J.STONE, { y: 0.12, seg: 6 }),
      box(0.3, 0.26, 0.3, J.TATAMI, { y: 0.62 }),
      cone(0.3, 0.2, J.STONE, { y: 0.88, seg: 6 }),
      sphere(0.05, J.MOSS, { y: 1.06, seg: 5 }),
    ]),

  umbrellas: () =>
    merge([
      cyl(0.16, 0.14, 0.4, J.SLATE, { seg: 10 }),
      ...[[0.05, 0.03, J.RED], [-0.05, -0.02, J.SKY], [0.0, -0.06, J.ACCENT]].flatMap(([x, z, cell], i) => [
        cyl(0.012, 0.012, 0.75, J.WOOD, { x, y: 0.2, z, rz: (i - 1) * 0.12, seg: 4 }),
        cone(0.07, 0.42, cell, { x: x + (i - 1) * 0.05, y: 0.4, z, rz: (i - 1) * 0.12, seg: 6 }),
      ]),
    ]),
}
