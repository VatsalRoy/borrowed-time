import { useEffect, useState } from 'react'
import Lightfall from './reactbits/Lightfall'
import { LIGHTFALL } from './ui'

/*
 * Footer in the style of vatsal-roy-portfolio.vercel.app: one rounded panel with the brand,
 * a short line and round social buttons; a numbered Navigate column; a Projects column in mono;
 * a bottom bar with copyright, the live New York time and "Back to top"; then a huge wordmark
 * that fades out downwards.
 */
export const PROFILE = {
  name: 'Vatsal Roy',
  email: 'vatsal.roy2429@gmail.com',
  linkedin: 'https://www.linkedin.com/in/vatsal-roy/',
  github: 'https://github.com/VatsalRoy',
  portfolio: 'https://vatsal-roy-portfolio.vercel.app/',
}

const NAV: [string, string][] = [['Home', '#top'], ['Control room', '#/control'], ['Savings', '#/money'], ['Learn', '#/learn'], ['Proof', '#/trust']]
const PROJECTS = ['fill-the-gap','lakehouse-sql-eval', 'agent-reliability-bench', 'keep-it-warm', 'quant-gate']

function nyTime() {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' }).format(new Date())
}

const ICON = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }

/** `ownBackground`: draw the footer's own falling light (Overview only; other screens share one page-wide backdrop). */
export default function Footer({ ownBackground = true }: { ownBackground?: boolean }) {
  const [time, setTime] = useState(nyTime)
  useEffect(() => {
    const t = window.setInterval(() => setTime(nyTime()), 30000)
    return () => window.clearInterval(t)
  }, [])
  const round = 'grid h-11 w-11 place-items-center rounded-full transition-colors hover:bg-[var(--surface-2)]'
  const label = 'mono mb-4 text-[11px] uppercase tracking-[0.25em]'

  return (
    <footer className="relative z-10 mt-10 overflow-hidden px-4 pb-6 pt-24 sm:px-6">
      {/* falling light behind the footer, fading in from the page above */}
      {ownBackground && (
        <div className="pointer-events-none absolute inset-0 [mask-image:linear-gradient(to_bottom,transparent,black_35%)]" aria-hidden="true">
          <Lightfall {...LIGHTFALL} backgroundGlow={0} />
        </div>
      )}
      <div className="relative">
        <div className="mx-auto max-w-[1280px]">
          <div className="rounded-3xl p-8 md:p-10" style={{ background: 'color-mix(in srgb, var(--surface) 80%, transparent)', border: '1px solid var(--rule)', backdropFilter: 'blur(20px)' }}>
            <div className="grid gap-10 md:grid-cols-12">
              <div className="md:col-span-5">
                <a href="#top" className="mb-3 flex items-center gap-2 text-[20px] font-medium no-underline" style={{ color: 'var(--ink)' }}>
                  <svg {...ICON} width={22} height={22} style={{ color: 'var(--accent)' }}><circle cx="12" cy="12" r="10" /><path d="M12 12 C10.5 9 10.6 6 12 3" /><path d="M12 12 C15 10.5 18 10.6 20.5 12" /><path d="M12 12 C13.5 15 13.4 18 12 20.5" /><path d="M12 12 C9 13.5 6 13.4 3.5 12" /></svg>
                  Borrowed Time
                </a>
                <p className="mb-6 max-w-xs text-[14px] leading-relaxed" style={{ color: 'var(--muted)' }}>
                  Predictive maintenance on NASA jet-engine data, built end to end by <a href={PROFILE.portfolio} target="_blank" rel="noreferrer">Vatsal Roy</a>, AI/ML and Forward Deployed Engineer.
                </p>
                <div className="flex gap-2">
                  <a href={PROFILE.github} target="_blank" rel="noreferrer" aria-label="GitHub" className={round} style={{ border: '1px solid var(--rule)', color: 'var(--ink)' }}>
                    <svg {...ICON}><path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.440-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.910 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22" /></svg>
                  </a>
                  <a href={PROFILE.linkedin} target="_blank" rel="noreferrer" aria-label="LinkedIn" className={round} style={{ border: '1px solid var(--rule)', color: 'var(--ink)' }}>
                    <svg {...ICON}><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" /><rect x="2" y="9" width="4" height="12" /><circle cx="4" cy="4" r="2" /></svg>
                  </a>
                  <a href={`mailto:${PROFILE.email}`} aria-label="Email" className={round} style={{ border: '1px solid var(--rule)', color: 'var(--ink)' }}>
                    <svg {...ICON}><path d="m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7" /><rect x="2" y="4" width="20" height="16" rx="2" /></svg>
                  </a>
                </div>
              </div>

              <nav className="md:col-span-3" aria-label="Footer">
                <h4 className={label} style={{ color: 'var(--muted)', fontWeight: 400 }}>Navigate</h4>
                <ul className="m-0 list-none space-y-2.5 p-0 text-[14px]">
                  {NAV.map(([t, href], i) => (
                    <li key={t}><a href={href} className="inline-flex items-center gap-3 no-underline transition-colors hover:!text-[var(--ink)]" style={{ color: 'var(--muted)' }}><span className="mono text-[10px]" style={{ color: 'var(--accent)' }}>{String(i + 1).padStart(2, '0')}</span>{t}</a></li>
                  ))}
                </ul>
              </nav>

              <div className="md:col-span-4">
                <h4 className={label} style={{ color: 'var(--muted)', fontWeight: 400 }}>More projects</h4>
                <ul className="m-0 list-none space-y-2.5 p-0">
                  {PROJECTS.map(p => (
                    <li key={p}>
                      <a href={`${PROFILE.github}/${p}`} target="_blank" rel="noreferrer" className="group mono inline-flex items-center gap-1.5 text-[13px] no-underline transition-colors hover:!text-[var(--ink)]" style={{ color: 'var(--muted)' }}>
                        {p}
                        <svg {...ICON} width={13} height={13} className="-translate-x-1 opacity-0 transition-all group-hover:translate-x-0 group-hover:opacity-100"><path d="M7 7h10v10" /><path d="M7 17 17 7" /></svg>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="mt-10 flex flex-col items-center justify-between gap-4 pt-6 text-[12px] sm:flex-row" style={{ borderTop: '1px solid var(--rule)', color: 'var(--muted)' }}>
              <span>© 2026 Vatsal Roy · NASA C-MAPSS data · prices illustrative</span>
              <span className="mono inline-flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--good-fill)' }} aria-hidden="true" />New York · {time} ET</span>
              <button type="button" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} className="group inline-flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 transition-colors hover:bg-[var(--surface-2)]" style={{ border: '1px solid var(--rule)', background: 'transparent', color: 'var(--ink)', font: 'inherit' }}>
                Back to top
                <svg {...ICON} width={14} height={14} className="transition-transform group-hover:-translate-y-0.5"><path d="m5 12 7-7 7 7" /><path d="M12 19V5" /></svg>
              </button>
            </div>
          </div>

          {/* giant wordmark that fades out downwards */}
          <div className="pointer-events-none relative mt-8 select-none" aria-hidden="true">
          <svg viewBox="0 0 1000 116" className="h-auto w-full">
              <defs>
                <linearGradient id="wordmark-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--ink)" stopOpacity="0.85" />
                  <stop offset="100%" stopColor="var(--ink)" stopOpacity="0.03" />
                </linearGradient>
              </defs>
              {/* sized so the word is its natural width: only the letter spacing is adjusted to fill the line, never the letter shapes */}
              <text x="0" y="98" textLength="1000" lengthAdjust="spacing" fill="url(#wordmark-fill)" style={{ fontSize: 126, fontWeight: 600, fontFamily: 'Geist, system-ui, sans-serif', letterSpacing: '-0.04em' }}>BORROWED TIME</text>
            </svg>
          </div>
        </div>
      </div>
    </footer>
  )
}