import { useEffect, useState } from 'react'

/** Only the owner mounts editors/autosave. A second tab cannot silently overwrite it. */
export function useWorkspaceLease() {
  const [state, setState] = useState<'waiting' | 'owned' | 'busy' | 'unsupported'>('waiting')
  useEffect(() => {
    let disposed = false, release: (() => void) | undefined
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const lifetime = new Promise<void>((resolve) => { release = resolve })
    if (navigator.locks) {
      // The previous tab can take a while to release its lock on close. Stay queued
      // while showing the busy notice, and mount editors only after exclusive access.
      timer = setTimeout(() => setState('busy'), 350)
      void navigator.locks.request('momentss-workspace-writer', { signal: controller.signal }, async () => {
        if (disposed) return
        clearTimeout(timer)
        setState('owned')
        await lifetime
      }).catch(() => { clearTimeout(timer); if (!disposed) setState('unsupported') })
    } else {
      // A non-atomic heartbeat fallback could briefly grant two writers. Do not risk it.
      setState('unsupported')
    }
    return () => { disposed = true; controller.abort(); clearTimeout(timer); release?.() }
  }, [])
  return state
}
