import { drawOriented } from './orientation'
import { pluginErrorId } from './featurePlugins'
import type {
  ComposerBlock,
  ComposerSettings,
  CropState,
  PhotoBlock,
  PhotoOverlay,
  SourceImage,
  TextBlock,
} from '../types'
import { clamp, computeCropRect, fitCanvasSize, gridDimensions } from './geometry'
import { buildStitchLayout, createTextMeasurer, layoutPhotoOverlay, type StitchLayout } from './stitchLayout'
import { isImportableImage, prepareImageFile } from './imageImport'
import { readCaptureDates, type CaptureDates } from './photoMetadata'
import { ensureBlockFonts } from './fonts'
import type { TextRun } from './richText'
import { loadedEmoji } from './emojiArt'

interface LoadedImage {
  source: CanvasImageSource
  width: number
  height: number
  close: () => void
}

async function loadImage(blob: Blob): Promise<LoadedImage> {
  if ('createImageBitmap' in window) {
    try {
      const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' })
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close(),
      }
    } catch {
      // SVG and a few browser-decoded formats need the HTMLImageElement path.
    }
  }

  const url = URL.createObjectURL(blob)
  const image = new Image()
  image.decoding = 'async'
  image.src = url
  try {
    await image.decode()
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
  return {
    source: image,
    width: image.naturalWidth,
    height: image.naturalHeight,
    close: () => URL.revokeObjectURL(url),
  }
}

export async function inspectImage(file: Blob): Promise<{ width: number; height: number }> {
  const loaded = await loadImage(file)
  const result = { width: loaded.width, height: loaded.height }
  loaded.close()
  return result
}

function setTextFont(context: CanvasRenderingContext2D, block: TextBlock, scale: number): void {
  const style = block.italic ? 'italic' : 'normal'
  context.font = `${style} ${block.fontWeight} ${block.fontSize * scale}px ${block.fontFamily}`
}

function drawPhotoOverlay(
  context: CanvasRenderingContext2D,
  overlay: PhotoOverlay,
  x: number,
  y: number,
  width: number,
  height: number,
  scale: number,
): void {
  const metrics = layoutPhotoOverlay({ ...overlay, fontSize: overlay.fontSize * scale, boxPadding: (overlay.boxPadding ?? 28) * scale }, width, height, (text, style) => {
    context.font = `${style.italic ? 'italic' : 'normal'} ${style.fontWeight} ${style.fontSize}px ${style.fontFamily}`
    return context.measureText(text).width
  })
  const { width: boxWidth, height: boxHeight, padding: textPadding, lines, lineHeight } = metrics
  const style = overlay.italic ? 'italic' : 'normal'
  context.font = `${style} ${overlay.fontWeight} ${overlay.fontSize * scale}px ${overlay.fontFamily}`
  const centerX = x + metrics.x
  const centerY = y + metrics.y
  context.save()
  context.translate(centerX, centerY)
  context.rotate((overlay.rotation * Math.PI) / 180)
  roundedRectPath(
    context,
    -boxWidth / 2,
    -boxHeight / 2,
    boxWidth,
    boxHeight,
    (overlay.borderRadius ?? 0) * scale,
  )
  context.fillStyle = colorWithOpacity(overlay.background, overlay.backgroundOpacity ?? 58)
  context.fill()
  const borderWidth = (overlay.borderWidth ?? 2) * scale
  const borderStyle = overlay.borderStyle ?? 'none'
  if (borderStyle !== 'none' && borderWidth > 0) {
    context.save()
    context.lineWidth = borderWidth
    context.strokeStyle = overlay.borderColor ?? '#ffffff'
    context.lineCap = borderStyle === 'dotted' ? 'round' : 'butt'
    context.setLineDash(
      borderStyle === 'dashed'
        ? [Math.max(4, borderWidth * 4), Math.max(3, borderWidth * 2.5)]
        : borderStyle === 'dotted'
          ? [0, Math.max(4, borderWidth * 3)]
          : [],
    )
    context.stroke()
    context.restore()
  }
  context.font = `${style} ${overlay.fontWeight} ${overlay.fontSize * scale}px ${overlay.fontFamily}`
  context.textAlign = overlay.align
  context.textBaseline = 'middle'
  context.fillStyle = overlay.color
  const textX = overlay.align === 'left' ? -boxWidth / 2 + textPadding : overlay.align === 'right' ? boxWidth / 2 - textPadding : 0
  const startY = -((lines.length - 1) * lineHeight) / 2
  if (metrics.rich) drawTextRuns(context, metrics.runs, -boxWidth / 2 + textPadding, -metrics.textHeight / 2)
  else lines.forEach((line, index) => context.fillText(line, textX, startY + index * lineHeight, boxWidth - textPadding * 2))
  context.restore()
}

function drawTextRuns(context: CanvasRenderingContext2D, runs: TextRun[], x: number, y: number): void {
  context.save()
  context.textAlign = 'left'
  context.textBaseline = 'alphabetic'
  for (const run of runs) {
    context.font = `${run.style.italic ? 'italic' : 'normal'} ${run.style.fontWeight} ${run.style.fontSize}px ${run.style.fontFamily}`
    context.fillStyle = run.style.color
    if (run.emoji) {
      const image = loadedEmoji(run.emoji)
      if (!image) throw new Error('emoji-not-ready')
      context.drawImage(image, x + run.x, y + run.y - run.style.fontSize * .8, run.width, run.style.fontSize)
    } else context.fillText(run.text, x + run.x, y + run.y)
    for (const decoration of [run.style.underline ? 0.12 : null, run.style.strike ? -0.3 : null]) {
      if (decoration === null) continue
      context.fillRect(x + run.x, y + run.y + run.style.fontSize * decoration, run.width, Math.max(1, run.style.fontSize / 20))
    }
  }
  context.restore()
}

function roundedRectPath(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = clamp(radius, 0, Math.min(width, height) / 2)
  context.beginPath()
  context.moveTo(x + r, y)
  context.lineTo(x + width - r, y)
  context.quadraticCurveTo(x + width, y, x + width, y + r)
  context.lineTo(x + width, y + height - r)
  context.quadraticCurveTo(x + width, y + height, x + width - r, y + height)
  context.lineTo(x + r, y + height)
  context.quadraticCurveTo(x, y + height, x, y + height - r)
  context.lineTo(x, y + r)
  context.quadraticCurveTo(x, y, x + r, y)
  context.closePath()
}

async function drawPhotoFrame(
  context: CanvasRenderingContext2D,
  block: PhotoBlock,
  x: number,
  y: number,
  width: number,
  height: number,
  scale: number,
): Promise<void> {
  const loaded = await loadImage(block.blob)
  const crop = computeCropRect(block.width, block.height, width / height, {
    zoom: block.cropZoom ?? 1,
    x: block.cropX ?? 0,
    y: block.cropY ?? 0,
  })
  context.save()
  context.beginPath()
  context.rect(x, y, width, height)
  context.clip()
  drawOriented(context, loaded.source, block, crop, x, y, width, height)
  if (block.overlay) drawPhotoOverlay(context, block.overlay, x, y, width, height, scale)
  context.restore()
  loaded.close()
}

function colorWithOpacity(color: string, opacity: number): string {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color)
  if (!match) return color
  const [, r, g, b] = match
  return `rgba(${parseInt(r, 16)}, ${parseInt(g, 16)}, ${parseInt(b, 16)}, ${opacity / 100})`
}

export interface RenderReport {
  width: number
  height: number
  reduced: boolean
  scale: number
}

export async function renderStitch(
  canvas: HTMLCanvasElement,
  blocks: ComposerBlock[],
  settings: ComposerSettings,
  requestedWidth = settings.width,
): Promise<RenderReport> {
  await ensureBlockFonts(blocks)
  const layout = buildStitchLayout(blocks, settings, createTextMeasurer())
  return renderStitchLayout(canvas, layout, settings.background, requestedWidth)
}

export async function renderStitchLayout(canvas: HTMLCanvasElement, layout: StitchLayout, background: string, requestedWidth = layout.width): Promise<RenderReport> {
  await ensureBlockFonts(layout.items.map((item) => item.block))
  const baseScale = requestedWidth / layout.width
  const fitted = fitCanvasSize(requestedWidth, Math.max(1, layout.height * baseScale))

  canvas.width = fitted.width
  canvas.height = fitted.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('当前浏览器无法创建图片画布')
  context.fillStyle = background
  context.fillRect(0, 0, canvas.width, canvas.height)

  context.scale(baseScale * fitted.scale, baseScale * fitted.scale)
  for (const item of layout.items) {
    const { block, x, y, width, height } = item
    if (block.type !== 'text') {
      for (const photo of item.photos) {
        await drawPhotoFrame(context, photo.photo, x + photo.x, y, photo.width, photo.height, 1)
      }
    } else if (item.text) {
      const metrics = item.text
      context.fillStyle = block.background
      context.fillRect(x, y, width, height)
      context.save()
      context.beginPath()
      context.rect(x, y, width, height)
      context.clip()
      context.translate(x + width / 2, y + height / 2)
      context.rotate((block.rotation * Math.PI) / 180)
      setTextFont(context, block, 1)
      context.fillStyle = block.color
      context.textBaseline = 'middle'
      context.textAlign = block.align
      const textX = block.align === 'left' ? -width / 2 + block.padding : block.align === 'right' ? width / 2 - block.padding : 0
      const startY = -((metrics.lines.length - 1) * metrics.lineHeight) / 2
      if (metrics.rich) drawTextRuns(context, metrics.runs, -width / 2 + block.padding, -metrics.height / 2)
      else metrics.lines.forEach((line, lineIndex) => {
        context.fillText(line, textX, startY + lineIndex * metrics.lineHeight)
      })
      context.restore()
    }
  }

  return { width: fitted.width, height: fitted.height, reduced: fitted.reduced, scale: fitted.scale }
}

export async function renderCropPreview(
  canvas: HTMLCanvasElement,
  source: SourceImage,
  crop: CropState,
  targetAspect: number,
  requestedWidth: number,
  grid?: { columns: number; rows: number },
  signal?: AbortSignal,
): Promise<void> {
  const targetHeight = requestedWidth / targetAspect
  canvas.width = requestedWidth
  canvas.height = Math.round(targetHeight)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('当前浏览器无法创建图片画布')
  const loaded = await loadImage(source.blob)
  if (signal?.aborted) { loaded.close(); return }
  const rect = computeCropRect(source.width, source.height, targetAspect, crop)
  drawOriented(context, loaded.source, source, rect, 0, 0, canvas.width, canvas.height)
  loaded.close()

  if (grid) {
    context.save()
    context.strokeStyle = 'rgba(255,255,255,.96)'
    context.lineWidth = Math.max(2, requestedWidth / 280)
    context.shadowColor = 'rgba(16,34,61,.4)'
    context.shadowBlur = 3
    for (let column = 1; column < grid.columns; column += 1) {
      const x = (canvas.width / grid.columns) * column
      context.beginPath()
      context.moveTo(x, 0)
      context.lineTo(x, canvas.height)
      context.stroke()
    }
    for (let row = 1; row < grid.rows; row += 1) {
      const y = (canvas.height / grid.rows) * row
      context.beginPath()
      context.moveTo(0, y)
      context.lineTo(canvas.width, y)
      context.stroke()
    }
    context.restore()
  }
}

export async function renderSquareCover(
  canvas: HTMLCanvasElement,
  source: SourceImage,
  crop: CropState,
  size = 1080,
): Promise<void> {
  await renderCropPreview(canvas, source, crop, 1, size)
}

export async function exportGridTiles(
  source: SourceImage,
  crop: CropState,
  count: 4 | 6 | 9,
  options: { size?: number; format?: 'image/jpeg' | 'image/png' } = {},
): Promise<Blob[]> {
  const { columns, rows } = gridDimensions(count)
  const targetAspect = columns / rows
  const rect = computeCropRect(source.width, source.height, targetAspect, crop)
  const naturalTile = Math.floor(rect.sw / columns)
  const tileSize = Math.max(1, Math.min(options.size ?? 1440, naturalTile))
  const loaded = await loadImage(source.blob)
  const blobs: Blob[] = []

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const canvas = document.createElement('canvas')
      canvas.width = tileSize
      canvas.height = tileSize
      const context = canvas.getContext('2d')
      if (!context) continue
      drawOriented(context, loaded.source, source, {
        sx: rect.sx + rect.sw / columns * column, sy: rect.sy + rect.sh / rows * row,
        sw: rect.sw / columns, sh: rect.sh / rows,
      }, 0, 0, tileSize, tileSize)
      blobs.push(await canvasToBlob(canvas, options.format ?? 'image/jpeg', 0.94))
    }
  }
  loaded.close()
  return blobs
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('浏览器没有生成图片，请降低输出尺寸后重试'))
    }, type, quality)
  })
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 2_000)
}

export interface ImportProgress { current: number; total: number; failures: Array<{ file: File; reason: 'unsupported' | 'decode' | 'plugin' }>; cancelled: boolean }
export async function filesToPhotoBlocks(files: File[], options: {
  signal?: AbortSignal
  onProgress?: (progress: ImportProgress) => void
  onPendingDates?: (dates: Promise<CaptureDates>) => void
  onPartial?: (photos: PhotoBlock[]) => void
} = {}): Promise<PhotoBlock[]> {
  const photos: Array<PhotoBlock | undefined> = []
  const batchId = crypto.randomUUID()
  const importedAt = Date.now()
  const dates = readCaptureDates(files, options.signal)
  const progress: ImportProgress = { current: 0, total: files.length, failures: [], cancelled: false }
  const report = () => options.onProgress?.({ ...progress, failures: [...progress.failures] })
  report()
  let next = 0, cursor = 0, emitted = 0, lastPaint = 0
  let lastReport = 0
  const done = new Set<number>()
  // Workers may finish out of order. Only publish contiguous runs and never mutate published records.
  const publish = () => {
    if (!options.onPartial || files.length < 8) return
    while (done.has(cursor)) cursor++
    if (cursor <= emitted || (emitted && cursor - emitted < 8 && performance.now() - lastPaint < 260)) return
    const group = photos.slice(emitted, cursor).filter((item): item is PhotoBlock => !!item)
    if (!group.length) return
    options.onPartial(group)
    emitted = cursor
    lastPaint = performance.now()
  }
  const worker = async () => {
    while (next < files.length && !options.signal?.aborted) {
      const index = next++, file = files[index]
      try {
        if (!await isImportableImage(file)) {
          progress.failures.push({ file, reason: 'unsupported' })
          continue
        }
        const image = await inspectAndThumbnail(await prepareImageFile(file))
        photos[index] = {
          id: 'photo-' + crypto.randomUUID(), type: 'photo', schemaVersion: 2, name: file.name,
          ...image, originalName: file.name, fileModifiedAt: file.lastModified > 0 ? file.lastModified : undefined,
          importedAt, batchId, importOrder: index,
        }
      } catch (error) {
        progress.failures.push({ file, reason: pluginErrorId(error) ? 'plugin' : 'decode' })
      } finally {
        done.add(index)
        publish()
        progress.current++
        // Avoid reconciling both sidebars on every decoded file in a large batch.
        if (!options.onPartial || files.length < 8 || lastPaint > lastReport || performance.now() - lastReport > 260) {
          report()
          lastReport = performance.now()
        }
      }
    }
  }
  // Keep full-resolution bitmaps bounded, including on memory-constrained phones.
  const memory = typeof navigator !== 'undefined' && (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  const serial = (memory && memory <= 2) || files.some((file) => /hei[cf]/i.test(file.type) || /\.(heic|heif|hif|heics|heifs)$/i.test(file.name))
  await Promise.all(serial ? [worker()] : [worker(), worker()])
  progress.cancelled = !!options.signal?.aborted
  report()
  // Give local EXIF reads a short head start, but never hold the canvas for a slow extension.
  const ready = options.onPendingDates
    ? await Promise.race([dates, new Promise<null>((resolve) => setTimeout(() => resolve(null), 150))])
    : await dates
  if (!ready || (emitted && options.onPendingDates)) options.onPendingDates?.(dates)
  else for (const [index, date] of ready) if (photos[index]) photos[index] = { ...photos[index]!, ...date }
  return photos.filter((photo): photo is PhotoBlock => !!photo)
}

async function inspectAndThumbnail(blob: Blob) {
  const loaded = await loadImage(blob)
  try {
    const { width, height } = loaded
    const thumbnail = await thumbnailFromImage(loaded).catch(() => undefined)
    return { blob, width, height, thumbnail }
  } finally { loaded.close() }
}

async function thumbnailFromImage(loaded: LoadedImage): Promise<Blob> {
  const ratio = Math.min(1, 256 / Math.max(loaded.width, loaded.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(loaded.width * ratio))
  canvas.height = Math.max(1, Math.round(loaded.height * ratio))
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(loaded.source, 0, 0, canvas.width, canvas.height)
  return canvasToBlob(canvas, 'image/jpeg', .8)
}

export async function makeThumbnail(blob: Blob): Promise<Blob> {
  const loaded = await loadImage(blob)
  try { return await thumbnailFromImage(loaded) }
  finally { loaded.close() }
}

export async function fileToSourceImage(file: File): Promise<SourceImage> {
  const blob = await prepareImageFile(file)
  const dimensions = await inspectImage(blob)
  return { name: file.name, blob, ...dimensions }
}
