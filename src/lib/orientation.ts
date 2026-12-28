import type { CSSProperties } from 'react'
import type { CropRect } from './geometry'
import type { CropState, PhotoBlock, SourceImage } from '../types'

export function quarterTurn<T extends SourceImage>(source: T): T {
  return { ...source, turns: ((source.turns ?? 0) + 1) % 4, width: source.height, height: source.width }
}

export const turnCrop = (crop: CropState): CropState => ({ zoom: crop.zoom, x: -crop.y, y: crop.x })

export function turnPhoto(photo: PhotoBlock): PhotoBlock {
  return { ...quarterTurn(photo), cropX: -(photo.cropY ?? 0), cropY: photo.cropX ?? 0 }
}

// Both renderers position the center of the original bitmap within the oriented crop.
export function imageStyle(photo: SourceImage, rect: CropRect): CSSProperties {
  const turns = photo.turns ?? 0
  return {
    width: `${(turns % 2 ? photo.height : photo.width) / rect.sw * 100}%`,
    height: `${(turns % 2 ? photo.width : photo.height) / rect.sh * 100}%`,
    left: `${(photo.width / 2 - rect.sx) / rect.sw * 100}%`,
    top: `${(photo.height / 2 - rect.sy) / rect.sh * 100}%`,
    transform: `translate(-50%, -50%) rotate(${turns * 90}deg)`,
  }
}

export function drawOriented(ctx: CanvasRenderingContext2D, bitmap: CanvasImageSource, photo: SourceImage,
  rect: CropRect, x: number, y: number, w: number, h: number) {
  const turns = photo.turns ?? 0
  if (!turns) {
    ctx.drawImage(bitmap, rect.sx, rect.sy, rect.sw, rect.sh, x, y, w, h)
    return
  }
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.translate(x, y)
  ctx.scale(w / rect.sw, h / rect.sh)
  ctx.translate(photo.width / 2 - rect.sx, photo.height / 2 - rect.sy)
  ctx.rotate(turns * Math.PI / 2)
  const width = turns % 2 ? photo.height : photo.width
  const height = turns % 2 ? photo.width : photo.height
  ctx.drawImage(bitmap, -width / 2, -height / 2, width, height)
  ctx.restore()
}
