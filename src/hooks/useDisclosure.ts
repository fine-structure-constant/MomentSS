import { useEffect, useId, useRef, useState } from 'react'

/** Keep the trigger and its disclosure together even when they have separate parents. */
export function useDisclosure() {
  const [open, setOpen] = useState(false)
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (event: Event) => {
      // React may already have replaced the clicked button (e.g. with a rename form).
      const inside = event.composedPath().some(node => node === trigger.current ||
        (node instanceof Element && (node.id === id || node.classList.contains('modal-backdrop'))))
      if (!inside) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('.modal-backdrop')) return
      event.stopPropagation()
      setOpen(false)
      trigger.current?.focus({ preventScroll: true })
    }
    // Click after pointer-up so collapsing an inline panel cannot move a sibling under the pointer.
    document.addEventListener('click', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('click', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open, id])
  return {
    id, open, setOpen,
    toggle: {
      ref: trigger,
      'aria-expanded': open,
      'aria-controls': open ? id : undefined,
      onClick: () => setOpen(value => !value),
    },
  }
}
