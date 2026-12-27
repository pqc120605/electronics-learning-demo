import { useEffect, useRef, useState } from 'react'

export function normalizeCatalogText(text: string) {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replaceAll('đ', 'd').replace(/[^a-z0-9]+/g, ' ').trim()
}

const catalogScroll = new Map<string, number>()

/** Remembers how far a catalog was scrolled, so coming back from a detail page lands on the same card. */
export function keepCatalogScroll(name: string): () => void {
  const root = document.querySelector<HTMLElement>('[data-scroll-root]')
  // On phones the page itself scrolls and the frame does not.
  const scroller = root && getComputedStyle(root).overflowY !== 'visible' ? root : null
  const target: HTMLElement | Window = scroller ?? window
  const read = () => scroller ? scroller.scrollTop : window.scrollY
  const saved = catalogScroll.get(name)
  // Cards and images settle over a few frames, so keep trying briefly unless the learner scrolls first.
  let frame = 0
  let tries = 0
  const settle = () => {
    if (tries < 60) target.scrollTo(0, saved!)
    // The browser may restore its own position a little later, so hold ours for the whole second.
    if (++tries < 60) frame = requestAnimationFrame(settle)
    else target.addEventListener('scroll', remember, { passive: true })
  }
  const giveUp = () => { tries = 60 }
  const remember = () => { catalogScroll.set(name, read()) }
  if (saved) frame = requestAnimationFrame(settle)
  else target.addEventListener('scroll', remember, { passive: true })
  window.addEventListener('wheel', giveUp, { once: true, passive: true })
  window.addEventListener('touchstart', giveUp, { once: true, passive: true })
  return () => { cancelAnimationFrame(frame); window.removeEventListener('wheel', giveUp); window.removeEventListener('touchstart', giveUp); target.removeEventListener('scroll', remember) }
}

export function matchesCatalogSearch(text: string, query: string) {
  const haystack = normalizeCatalogText(text)
  return normalizeCatalogText(query).split(' ').every(word => haystack.includes(word))
}

/** A search box that stays responsive while its text is mirrored into the URL (also safe for Vietnamese input methods). */
export function useUrlText(value: string, write: (text: string) => void): [string, (text: string) => void] {
  const [text, setText] = useState(value)
  const written = useRef(value)
  useEffect(() => {
    if (value === written.current) return
    written.current = value
    setText(value)
  }, [value])
  return [text, next => { setText(next); written.current = next; write(next) }]
}
