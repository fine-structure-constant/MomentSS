import { useEffect, useState, useSyncExternalStore } from 'react'
import { artworkPlugin, artworkSource } from '../lib/emojiArt'
import { pluginSnapshot, subscribePlugins } from '../lib/featurePlugins'

export function useArtworkUrl(path?: string) {
  const [source, setSource] = useState<{ path: string; url: string }>()
  const plugin = useSyncExternalStore(subscribePlugins, () => path ? pluginSnapshot()[artworkPlugin(path)] : null)
  const enabled = plugin?.enabled, downloaded = plugin?.downloaded, retry = plugin?.retry
  useEffect(() => {
    if (!path || !enabled) return
    let disposed = false, release: (() => void) | undefined
    void artworkSource(path).then((result) => {
      if (disposed) return result.release()
      release = result.release
      setSource({ path, url: retry && path === result.url ? path + '?retry=' + retry : result.url })
    })
    return () => { disposed = true; release?.() }
  }, [path, enabled, downloaded, retry])
  return enabled && source?.path === path ? source?.url : undefined
}
