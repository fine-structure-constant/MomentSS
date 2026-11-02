import { afterEach, expect, it, vi } from 'vitest'
import { cacheDownloads } from './cacheDownloads'
afterEach(() => vi.unstubAllGlobals())
it('bounds concurrency and reports completion of both cached and fetched files', async () => {
  let active = 0, peak = 0
  const data = new Map([['/cached', new Response('cached')]])
  const cache = { match: async (url: string) => data.get(url), put: async (url: string, response: Response) => { data.set(url, response) } } as unknown as Cache
  const fetcher = vi.fn(async () => { peak = Math.max(peak, ++active); await new Promise((resolve) => setTimeout(resolve, 2)); active--; return new Response('asset') })
  vi.stubGlobal('fetch', fetcher)
  const progress: number[] = []
  await cacheDownloads(['/cached', ...Array.from({ length: 20 }, (_, i) => `/asset-${i}`)], () => cache, (n) => progress.push(n))
  expect(peak).toBeLessThanOrEqual(6); expect(peak).toBeGreaterThan(1)
  expect(fetcher).toHaveBeenCalledTimes(20); expect(progress).toEqual(Array.from({ length: 21 }, (_, i) => i + 1))
})
it('settles in-flight work before allowing a failed download to be retried', async () => {
  let active = 0
  vi.stubGlobal('fetch', vi.fn(async (url: string) => { active++; await new Promise((resolve) => setTimeout(resolve, url === '/bad' ? 1 : 8)); active--; return new Response('body', { status: url === '/bad' ? 500 : 200 }) }))
  await expect(cacheDownloads(['/bad', '/pending', '/more'], () => null, () => {})).rejects.toThrow()
  expect(active).toBe(0)
})
it('rejects an HTML fallback returned for a missing static asset', async () => {
  vi.stubGlobal('fetch', async () => new Response('<html>fallback</html>', { headers: { 'Content-Type': 'text/html' } }))
  await expect(cacheDownloads(['/emoji/missing.svg'], () => null, () => {})).rejects.toThrow()
})
it('does not write every asset twice when the service worker cached it during fetch', async () => {
  const data = new Map<string, Response>(), put = vi.fn()
  const cache = { match: async (url: string) => data.get(url), put } as unknown as Cache
  vi.stubGlobal('fetch', async (url: string) => { data.set(url, new Response('worker-cached')); return new Response('asset') })
  await cacheDownloads(['/asset'], () => cache, () => {})
  expect(put).not.toHaveBeenCalled()
})
