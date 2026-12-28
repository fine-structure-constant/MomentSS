import type { ResourceMetadata } from '../types'
import { loadFeature } from './featurePlugins'

export function parseCaptureTime(value: unknown, offset: unknown): Pick<ResourceMetadata, 'capturedAt' | 'capturedLocalTime' | 'capturedOffsetMinutes'> {
  if (typeof value !== 'string') return {}
  const match = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(value)
  if (!match) return {}
  const [, y, m, d, h, min, s] = match
  const parts = [y, m, d, h, min, s].map(Number)
  const utc = Date.UTC(parts[0], parts[1] - 1, parts[2], parts[3], parts[4], parts[5])
  const check = new Date(utc)
  if (check.getUTCFullYear() !== parts[0] || check.getUTCMonth() !== parts[1] - 1 || check.getUTCDate() !== parts[2] || Number(h) > 23 || Number(min) > 59 || Number(s) > 59) return {}
  const capturedLocalTime = `${y}-${m}-${d}T${h}:${min}:${s}`
  const zone = typeof offset === 'string' ? /^([+-])(\d{2}):(\d{2})$/.exec(offset) : null
  if (!zone || Number(zone[2]) > 14 || Number(zone[3]) > 59) return { capturedLocalTime }
  const capturedOffsetMinutes = (Number(zone[2]) * 60 + Number(zone[3])) * (zone[1] === '-' ? -1 : 1)
  return { capturedLocalTime, capturedOffsetMinutes, capturedAt: utc - capturedOffsetMinutes * 60000 }
}

export type CaptureDates = Map<number, ReturnType<typeof parseCaptureTime>>

/** Load the optional parser once per batch. Limit EXIF reads independently of image decoding. */
export async function readCaptureDates(files: File[], signal?: AbortSignal): Promise<CaptureDates> {
  const dates: CaptureDates = new Map()
  const candidates = files.map((file, index) => ({ file, index })).filter(({ file }) =>
    /\.(jpe?g|heic|heif|hif|png|avif)$/i.test(file.name) || /^image\/(jpeg|heic|heif|png|avif)$/.test(file.type))
  if (!candidates.length || signal?.aborted) return dates
  const parser = await loadFeature('photo-metadata', () => import('exifr')).catch(() => null)
  if (!parser) return dates
  for (const { file, index } of candidates) {
    if (signal?.aborted) break
    try {
      const exif = await parser.parse(file, { pick: ['DateTimeOriginal', 'OffsetTimeOriginal', 'CreateDate'], reviveValues: false, gps: false })
      const time = parseCaptureTime(exif?.DateTimeOriginal ?? exif?.CreateDate, exif?.OffsetTimeOriginal)
      if (time.capturedLocalTime) dates.set(index, time)
    } catch { /* A missing or malformed date should not prevent photo import. */ }
  }
  return dates
}
