import { useEffect, useState, useSyncExternalStore } from 'react'
import type { TextAppearance } from '../types'
import { ensureTextFonts, fontFamilies } from '../lib/fonts'
import { pluginSnapshot, subscribePlugins } from '../lib/featurePlugins'
import { artworkPlugin, emojiUrls } from '../lib/emojiArt'

export function useTextFonts(styles: TextAppearance[]) {
  const [state, setState] = useState({ revision: 0, loading: false, error: false })
  const urls = emojiUrls(styles)
  const key = useSyncExternalStore(subscribePlugins, () => JSON.stringify([fontFamilies(styles), urls.map((url) => {
    const plugin = pluginSnapshot()[artworkPlugin(url)]
    return [url, plugin.enabled, !!plugin.downloaded, plugin.retry]
  })]))
  useEffect(() => {
    let active = true
    setState((current) => ({ ...current, loading: true, error: false }))
    void ensureTextFonts(styles).then(() => { if (active) setState((current) => ({ revision: current.revision + 1, loading: false, error: false })) })
      .catch(() => { if (active) setState((current) => ({ ...current, loading: false, error: true })) })
    return () => { active = false }
    // Text changes with the same font reuse cached font files; rich marks may add a family.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return state
}
