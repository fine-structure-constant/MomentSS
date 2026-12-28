import { useLayoutEffect, useRef, useState } from 'react'

interface Overview {
  top: number
  page: number
  side: number
  order: string[]
  index: number
  offset: number
  ratio: number
  width: number
}

const layers = (stage: HTMLElement) => Array.from(stage.querySelectorAll<HTMLElement>('[data-preview-layer]'))
const viewportTop = (stage: HTMLElement) => Math.max(0, stage.getBoundingClientRect().top)
const scrollable = (stage: HTMLElement) => ['auto', 'scroll'].includes(getComputedStyle(stage).overflowY)

/** Use the first visible layer as an anchor even if the inspected layer is navigated away from. */
export function usePreviewFocus<T extends HTMLElement>() {
  const stage = useRef<T>(null)
  const sidebar = useRef<HTMLDivElement>(null)
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const overview = useRef<Overview | null>(null)

  const focus = (id: string | null) => {
    const root = stage.current
    if (id && !focusedId && root) {
      const nodes = layers(root), top = viewportTop(root)
      const index = nodes.findIndex((node) => node.getBoundingClientRect().bottom > top)
      const rect = nodes[index]?.getBoundingClientRect()
      const offset = rect ? rect.top - top : 0
      overview.current = {
        top: root.scrollTop, page: window.scrollY, side: sidebar.current?.scrollTop ?? 0,
        order: nodes.map((node) => node.dataset.previewLayer!), index, offset,
        ratio: rect?.height ? offset / rect.height : 0, width: root.clientWidth,
      }
    }
    setFocusedId(id)
  }

  useLayoutEffect(() => {
    const saved = overview.current, root = stage.current
    if (!saved || !root) return
    if (focusedId) {
      root.scrollTo({ top: 0 })
      sidebar.current?.scrollTo({ top: 0 })
      if (window.matchMedia('(max-width: 900px)').matches) root.scrollIntoView({ block: 'start' })
      return
    }
    root.scrollTo({ top: saved.top })
    sidebar.current?.scrollTo({ top: saved.side })
    window.scrollTo({ top: saved.page })
    const nodes = layers(root)
    const byId = new Map(nodes.map((node) => [node.dataset.previewLayer, node]))
    let anchor = byId.get(saved.order[saved.index])
    for (let d = 1; !anchor && d < saved.order.length; d++) {
      anchor = byId.get(saved.order[saved.index + d]) ?? byId.get(saved.order[saved.index - d])
    }
    if (anchor && saved.index >= 0) {
      const rect = anchor.getBoundingClientRect()
      const offset = saved.width !== root.clientWidth && saved.offset < 0 ? saved.ratio * rect.height : saved.offset
      const delta = rect.top - viewportTop(root) - Math.max(offset, 1 - rect.height)
      if (scrollable(root)) root.scrollTop += delta
      else window.scrollBy({ top: delta })
    }
    overview.current = null
  }, [focusedId])

  const reset = () => { overview.current = null; setFocusedId(null) }
  return { stage, sidebar, focusedId, focus, reset }
}
