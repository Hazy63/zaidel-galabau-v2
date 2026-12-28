import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'

export function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    // sofort nach oben, nicht weich durch die ganze alte Seite
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname])
  return null
}

/** Vollbild-Ebenen: Fokus hinein, Tab bleibt drin, Escape schließt, danach zurück zum Auslöser */
export function useDialog(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  useEffect(() => {
    const el = ref.current
    if (!open || !el) return
    const before = document.activeElement as HTMLElement | null
    const items = () => [...el.querySelectorAll<HTMLElement>('a[href], button')].filter((x) => x.offsetParent)
    items()[0]?.focus()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current()
      if (e.key !== 'Tab') return
      const list = items()
      const at = list.indexOf(document.activeElement as HTMLElement)
      e.preventDefault()
      list[(at + (e.shiftKey ? -1 : 1) + list.length) % list.length]?.focus()
    }
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('keydown', key)
      before?.focus()
    }
  }, [open])
  return ref
}

/** Blendet Elemente mit .reveal beim Scrollen ein */
export function useReveal() {
  useEffect(() => {
    const els = document.querySelectorAll('.reveal')
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('is-visible')
            io.unobserve(e.target)
          }
        }),
      { rootMargin: '0px 0px -8% 0px' },
    )
    els.forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [])
}

export const scrollToId = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
