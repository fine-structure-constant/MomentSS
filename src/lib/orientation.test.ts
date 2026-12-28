import { expect, it } from 'vitest'
import { createPhotoOverlay } from './defaults'
import { computeCropRect } from './geometry'
import { turnCrop, turnPhoto } from './orientation'
import type { PhotoBlock } from '../types'

it('cycles a legacy photo without copying pixels, rotating its title or losing its framing', () => {
  const original: PhotoBlock = {
    id: 'test', type: 'photo', name: 'test', blob: new Blob(), width: 801, height: 600,
    cropX: 0.6, cropY: -0.3, cropZoom: 2, frameHeight: 90, overlay: createPhotoOverlay('upright'),
  }
  let photo = original
  for (const turns of [1, 2, 3, 0]) {
    photo = turnPhoto(photo)
    expect(photo.turns).toBe(turns)
    expect(photo.width).toBe(turns % 2 ? 600 : 801)
    expect(photo.blob).toBe(original.blob)
    expect(photo.overlay).toBe(original.overlay)
  }
  expect(photo).toEqual({ ...original, turns: 0 })
})

it('maps a panned square cover onto the corresponding pixels after rotating', () => {
  const crop = { zoom: 2.2, x: -0.5, y: 0.25 }
  const before = computeCropRect(800, 610, 1, crop)
  const after = computeCropRect(610, 800, 1, turnCrop(crop))
  expect(after.sx).toBeCloseTo(610 - before.sy - before.sh)
  expect(after.sy).toBeCloseTo(before.sx)
  expect(after.sh).toBeCloseTo(before.sw)
})
