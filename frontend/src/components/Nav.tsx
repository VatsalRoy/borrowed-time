import { motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { useApiHealth } from '../lib/api'
import type { Route } from '../lib/router'

type Screen = { route: Route; label: string; href: string; hint: string }
export const SCREENS: Screen[] = [
  { route: 'home', label: 'Home', href: '#top', hint: 'The story in one page' },
  { route: 'control', label: 'Control room', href: '#/control', hint: 'Run a 16-engine fleet' },
  { route: 'money', label: 'Savings', href: '#/money', hint: 'Build your business case' },
  { route: 'learn', label: 'Learn', href: '#/learn', hint: 'The project, chapter by chapter' },
  { route: 'trust', label: 'Proof', href: '#/trust', hint: 'Evidence, architecture and the builder' },
]

function Mark({ spin }: { spin: boolean }) {
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true" style={{ color: 'var(--ink)', transition: 'transform 1.2s cubic-bezier(.2,.7,.2,1)', transform: spin ? 'rotate(180deg)' : 'none' }}>
      <circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      {[0, 60, 120, 180, 240, 300].map(a => <path key={a} d="M12 12 C10.5 9 10.6 6 12 3.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" transform={`rotate(${a} 12 12)`} />)}
      <circle cx="12" cy="12" r="2.4" fill="var(--accent-fill)" />
    </svg>
  )
}

/**
 * Floating capsule navigation: brand, the five screens with a sliding active marker, a live-data status and one
 * primary action. It tucks away while you scroll down and comes back as soon as you scroll up.
 * On phones it collapses to the brand and a menu button that opens a card of screens.
 */
export default function Nav({ route }: { route: Route }) {
  const [open, setOpen] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const [hover, setHover] = useState(false)

  useEffect(() => { setOpen(false); setHidden(false) }, [route])
  useEffect(() => {
    let last = window.scrollY
    const on = () => {
      const y = window.scrollY
      setScrolled(y > 24)
      if (Math.abs(y - last) > 6) { setHidden(y > last && y > 160); last = y }
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    const mq = window.matchMedia('(min-width: 900px)')
    const onMq = () => { if (mq.matches) setOpen(false) }
    window.addEventListener('scroll', on, { passive: true })
    window.addEventListener('keydown', onKey)
    mq.addEventListener('change', onMq)
    return () => { window.removeEventListener('scroll', on); window.removeEventListener('keydown', onKey); mq.removeEventListener('change', onMq) }
  }, [])
  useEffect(() => { document.body.style.overflow = open ? 'hidden' : '' }, [open])

  const cta = route === 'control' ? { href: '#/money', label: 'See the savings' } : { href: '#/control', label: 'Open the console' }
  const show = !hidden || open
  // connection badge: live API, waking it up, or the built-in demo data
  const health = useApiHealth()
  const badge = health === 'live' ? { text: 'Live API', dot: 'var(--good-fill)', ping: true }
    : health === 'checking' ? { text: 'Connecting…', dot: 'var(--warn-fill)', ping: true }
    : { text: health === 'down' ? 'Demo data · API offline' : 'Demo data', dot: 'var(--rule-strong)', ping: false }
  // lets sticky bars on a page sit just under the nav, or at the top edge while the nav is tucked away
  useEffect(() => { document.documentElement.style.setProperty('--nav-offset', show ? '84px' : '12px') }, [show])

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-40 px-3 pt-3 transition-transform duration-300 sm:px-5" style={{ transform: show ? 'none' : 'translateY(-120%)' }}>
        <div className="mx-auto flex max-w-[1180px] items-center gap-2 rounded-full py-1.5 pl-3 pr-1.5 transition-[background,box-shadow] duration-300"
          style={{
            background: `color-mix(in srgb, var(--surface) ${scrolled || open ? 88 : 62}%, transparent)`,
            border: '1px solid var(--rule-strong)',
            backdropFilter: 'blur(18px) saturate(1.3)',
            WebkitBackdropFilter: 'blur(18px) saturate(1.3)',
            boxShadow: scrolled ? '0 18px 40px -24px rgb(0 0 0 / .8)' : 'none',
          }}>
          <a href="#top" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} className="flex shrink-0 items-center gap-2.5 rounded-full py-1 pr-3 no-underline" style={{ color: 'var(--ink)' }}>
            <Mark spin={hover} />
            <span className="leading-tight">
              <span className="block text-[15px] font-semibold tracking-tight">Borrowed Time</span>
              <span className="hidden text-[11px] sm:block" style={{ color: 'var(--muted)' }}>Predictive maintenance</span>
            </span>
          </a>

          {/* desktop links with a sliding active marker */}
          <nav aria-label="Screens" className="mx-auto hidden items-center gap-0.5 min-[900px]:flex">
            {SCREENS.map(s => {
              const on = s.route === route
              return (
                <a key={s.route} href={s.href} aria-current={on ? 'page' : undefined} className="group relative rounded-full px-3.5 py-2 text-[14px] font-medium no-underline transition-colors" style={{ color: on ? 'var(--ink)' : 'var(--muted)' }}>
                  {on && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-full" style={{ background: 'var(--accent-soft)', boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--teal) 55%, transparent)' }} transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
                  <span className="absolute inset-0 rounded-full opacity-0 transition-opacity group-hover:opacity-100" style={{ background: on ? 'transparent' : 'color-mix(in srgb, var(--ink) 6%, transparent)' }} aria-hidden="true" />
                  <span className="relative">{s.label}</span>
                </a>
              )
            })}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-2 min-[900px]:ml-0">
            <span className="hidden items-center gap-2 rounded-full px-3 py-1.5 text-[12px] font-medium lg:inline-flex" style={{ color: 'var(--muted)' }}>
              <span className="relative flex h-2 w-2" aria-hidden="true">
                {badge.ping && <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60" style={{ background: badge.dot }} />}
                <span className="relative inline-flex h-2 w-2 rounded-full" style={{ background: badge.dot }} />
              </span>
              {badge.text}
            </span>
            <a href={cta.href} className="hidden min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[14px] font-semibold no-underline transition-opacity hover:opacity-90 sm:inline-flex" style={{ background: 'var(--ink)', color: 'var(--bg)' }}>
              {cta.label}<span aria-hidden="true">→</span>
            </a>
            <button type="button" className="grid h-10 w-10 cursor-pointer place-items-center rounded-full min-[900px]:hidden" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls="mobile-menu" onClick={() => setOpen(o => !o)}
              style={{ border: '1px solid var(--rule-strong)', background: open ? 'var(--ink)' : 'transparent', color: open ? 'var(--bg)' : 'var(--ink)' }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                {open ? <><path d="M6 6l12 12" /><path d="M18 6L6 18" /></> : <><path d="M4 8h16" /><path d="M4 16h16" /></>}
              </svg>
            </button>
          </div>
        </div>

        {/* phone / tablet menu: a card under the capsule */}
        <div id="mobile-menu" hidden={!open} className="mx-auto mt-2 max-w-[1180px] min-[900px]:hidden">
          <nav aria-label="Screens" className="overflow-hidden rounded-3xl p-2" style={{ background: 'var(--surface)', border: '1px solid var(--rule-strong)', boxShadow: '0 30px 60px -30px rgb(0 0 0 / .9)' }}>
            <ul className="m-0 list-none p-0">
              {SCREENS.map((s, i) => {
                const on = s.route === route
                return (
                  <li key={s.route}>
                    <a href={s.href} aria-current={on ? 'page' : undefined} onClick={() => setOpen(false)} className="flex items-center gap-4 rounded-2xl px-4 py-3 no-underline" style={{ background: on ? 'var(--accent-soft)' : 'transparent', color: 'var(--ink)' }}>
                      <span className="mono w-5 text-[12px]" style={{ color: 'var(--accent)' }}>{String(i + 1).padStart(2, '0')}</span>
                      <span className="flex-1"><span className="block text-[17px] font-semibold">{s.label}</span><span className="block text-[13px]" style={{ color: 'var(--muted)' }}>{s.hint}</span></span>
                      <span aria-hidden="true" style={{ color: on ? 'var(--accent)' : 'var(--muted)' }}>{on ? '●' : '→'}</span>
                    </a>
                  </li>
                )
              })}
            </ul>
            <div className="mt-1 flex items-center justify-between gap-3 px-4 pb-2 pt-3" style={{ borderTop: '1px solid var(--rule)' }}>
              <span className="inline-flex items-center gap-2 text-[12px]" style={{ color: 'var(--muted)' }}><span className="h-2 w-2 rounded-full" style={{ background: badge.dot }} aria-hidden="true" />{badge.text}</span>
              <a href={cta.href} onClick={() => setOpen(false)} className="inline-flex min-h-[40px] items-center whitespace-nowrap rounded-full px-4 text-[14px] font-semibold no-underline" style={{ background: 'var(--ink)', color: 'var(--bg)' }}>{cta.label} →</a>
            </div>
          </nav>
        </div>
      </header>
      {open && <div className="fixed inset-0 z-30 min-[900px]:hidden" style={{ background: 'color-mix(in srgb, var(--bg) 70%, transparent)', backdropFilter: 'blur(4px)' }} onClick={() => setOpen(false)} aria-hidden="true" />}
    </>
  )
}