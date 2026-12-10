import { useEffect, useState } from 'react'

// Hash routes work on any static host (Vercel, GitHub Pages, a file) without server rewrites.
// "#/control" is a screen; a plain "#results" is a section on the current screen.
export type Route = 'home' | 'control' | 'money' | 'trust' | 'learn'
export const ROUTES: Route[] = ['home', 'control', 'money', 'trust', 'learn']

// the screen being shown, so a plain "#section" link scrolls within it instead of jumping back to Overview
let current: Route = 'home'

function read(): { route: Route; anchor: string } {
  const h = window.location.hash
  if (h.startsWith('#/')) {
    const raw = h.slice(2)
    const r = (raw === 'builder' || raw === 'about' ? 'trust' : raw) as Route  // About now lives on the Proof screen
    current = ROUTES.includes(r) ? r : 'home'
    return { route: current, anchor: '' }
  }
  const anchor = h.slice(1)
  // "#top" is the Overview link: open the Overview at its very top
  if (!anchor || anchor === 'top') { current = 'home'; return { route: current, anchor: '' } }
  return { route: current, anchor }
}

export function useRoute() {
  const [state, setState] = useState(read)
  useEffect(() => {
    const on = () => setState(read())
    // a link to the address already showing fires no "hashchange", so scroll by hand
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.('a[href^="#"]')
      if (!a || a.getAttribute('href') !== window.location.hash) return
      const { anchor } = read()
      if (anchor) document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      else window.scrollTo({ top: 0, behavior: 'smooth' })
    }
    window.addEventListener('hashchange', on)
    document.addEventListener('click', onClick)
    return () => { window.removeEventListener('hashchange', on); document.removeEventListener('click', onClick) }
  }, [])
  useEffect(() => {
    if (state.anchor) {
      requestAnimationFrame(() => document.getElementById(state.anchor)?.scrollIntoView({ block: 'start' }))
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
    }
  }, [state])
  return state.route
}