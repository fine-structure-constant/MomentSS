/** Bounded downloads for optional/offline packs. Settle workers before enabling retry. */
export async function cacheDownloads(files: string[], destination: (url: string) => Cache | null, onProgress: (completed: number) => void) {
  let next = 0, completed = 0, failed = false
  const worker = async () => {
    while (!failed && next < files.length) {
      const url = files[next++], cache = destination(url)
      try {
        if (!await cache?.match(url, { ignoreVary: true })) {
          const response = await fetch(url, { signal: AbortSignal.timeout(45000) })
          if (!response.ok || url !== '/' && response.headers.get('Content-Type')?.includes('text/html')) throw new Error('offline-resource-missing')
          // A controlling worker may already have cached the network response.
          if (cache && !await cache.match(url, { ignoreVary: true })) await cache.put(url, response)
        }
        onProgress(++completed)
      } catch (error) { failed = true; throw error }
    }
  }
  const results = await Promise.allSettled(Array.from({ length: Math.min(6, files.length) }, worker))
  const rejected = results.find((result) => result.status === 'rejected')
  if (rejected?.status === 'rejected') throw rejected.reason
}
