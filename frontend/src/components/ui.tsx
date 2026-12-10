import { useEffect, useState, type ReactNode } from 'react'
import Lightfall from './reactbits/Lightfall'
import SplitText from './reactbits/SplitText'
import SpotlightCard from './reactbits/SpotlightCard'
import { PALETTE, useScheme } from '../lib/useScheme'

/** Shared settings for the React Bits Lightfall background: falling teal and steel streaks with a navy glow. */
export const LIGHTFALL = {
  colors: ['#1282a2', '#034078', '#fefcfb'],
  backgroundColor: '#001f54',
  backgroundGlow: 0.55,
  speed: 0.25,
  streakCount: 3,
  streakWidth: 0.9,
  density: 0.55,
  glow: 1.1,
  bloom: 0.4,
  twinkle: 0.3,
  mouseInteraction: false,
  holdToWarp: true,
}

export const usePalette = () => {
  const scheme = useScheme()
  return { scheme, P: PALETTE[scheme] }
}

/** Flat panel with a hairline border. */
export function Glass({ children, className = '', id }: { children: ReactNode; className?: string; id?: string }) {
  return <section id={id} className={`glass scroll-mt-20 rounded-xl p-6 sm:p-8 ${className}`}>{children}</section>
}

/** Panel with a faint light that follows the cursor (React Bits SpotlightCard), kept very subtle. */
export function GlowCard({ children, className = '', pad = 'p-6' }: { children: ReactNode; className?: string; pad?: string }) {
  const { P, scheme } = usePalette()
  return (
    <SpotlightCard theme={scheme} spotlightColor={P.accent} intensity={scheme === 'dark' ? 0.1 : 0.06} spotlightSize={320} className={`!h-full !rounded-xl !p-0 ${className}`}
      style={{ '--spotlight-card-surface': P.surface, '--spotlight-card-border': P.rule } as React.CSSProperties}>
      <div className={`flex h-full flex-col ${pad}`}>{children}</div>
    </SpotlightCard>
  )
}

/** Small label above a heading. Plain text, no caps tracking. */
export function Kicker({ children }: { children: ReactNode }) {
  return <span className="inline-flex items-center gap-2 text-[13px] font-semibold" style={{ color: 'var(--accent)' }}><span className="h-px w-5" style={{ background: 'var(--accent)' }} aria-hidden="true" />{children}</span>
}

export function SectionHead({ kicker, title, intro, center }: { kicker: string; title: ReactNode; intro?: ReactNode; center?: boolean }) {
  return (
    <div className={center ? 'mx-auto max-w-[760px] text-center' : 'max-w-[760px]'}>
      <Kicker>{kicker}</Kicker>
      <h2 className="mt-3 text-[clamp(26px,3vw,38px)]">{title}</h2>
      {intro && <p className="mb-0 mt-3 text-[17px]" style={{ color: 'var(--muted)' }}>{intro}</p>}
    </div>
  )
}

/**
 * Top of every screen: text and actions on the left, a live "instrument card"
 * on the right that previews what the screen does, and a row of key facts underneath.
 */
export function PageHero({ kicker, title, intro, children, visual, visualTitle, facts }: {
  kicker: string; title: string; intro: ReactNode; children?: ReactNode; rays?: string
  visual?: ReactNode; visualTitle?: string; facts?: [string, string][]
}) {
  return (
    <section className="relative overflow-hidden">
      {/* the falling-light background is page-wide (see PageBackdrop); this only keeps the headline readable */}
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse 60% 75% at 22% 55%, color-mix(in srgb, var(--bg) 85%, transparent), color-mix(in srgb, var(--bg) 25%, transparent) 70%, transparent)' }} />
      </div>
      <div className="relative mx-auto grid max-w-[1280px] items-center gap-10 px-5 pb-12 pt-24 sm:px-8 sm:pt-28 lg:min-h-[640px] lg:grid-cols-[1.1fr_0.9fr] lg:gap-14">
        <div>
          <div><Kicker>{kicker}</Kicker></div>
          <SplitText key={title} tag="h1" text={title} className="mt-4 block text-[clamp(34px,4.8vw,60px)]" splitType="words" effect="rise" delay={35} duration={0.6} trigger="load" textAlign="left" />
          <p className="mb-0 mt-5 max-w-[600px] text-[18px]" style={{ color: 'var(--muted)' }}>{intro}</p>
          {children}
          {facts && (
            <dl className="m-0 mt-9 grid max-w-[600px] grid-cols-3" style={{ borderTop: '1px solid var(--rule)' }}>
              {facts.map(([v, k], i) => (
                <div key={k} className="pt-4" style={{ borderLeft: i ? '1px solid var(--rule)' : undefined, paddingLeft: i ? 16 : 0 }}>
                  <dd className="mono m-0 text-[17px] font-medium leading-tight sm:text-[22px] sm:leading-none">{v}</dd>
                  <dt className="mt-1.5 text-[12px]" style={{ color: 'var(--muted)' }}>{k}</dt>
                </div>
              ))}
            </dl>
          )}
        </div>
        {visual && (
          <div className="overflow-hidden rounded-xl" style={{ border: '1px solid var(--rule-strong)', background: 'color-mix(in srgb, var(--surface) 82%, transparent)', backdropFilter: 'blur(16px)', boxShadow: '0 30px 80px -40px #000' }}>
            <div className="flex items-center gap-2 px-4 py-2.5 text-[12px]" style={{ borderBottom: '1px solid var(--rule)', color: 'var(--muted)' }}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: 'var(--good-fill)', boxShadow: '0 0 8px var(--teal)' }} aria-hidden="true" />
              <span className="font-medium">{visualTitle}</span>
            </div>
            <div className="p-5 sm:p-6">{visual}</div>
          </div>
        )}
      </div>
    </section>
  )
}

/** Small range bar used in hero previews: 0–125 flights, coloured band, alert line at 25. */
export function MiniRange({ lo, hi, fill }: { lo: number; hi: number; fill: string }) {
  return (
    <div className="relative h-1.5 rounded-sm" style={{ background: 'var(--surface-2)' }} aria-hidden="true">
      <div className="absolute inset-y-0 rounded-sm" style={{ left: `${(lo / 125) * 100}%`, width: `${((hi - lo) / 125) * 100}%`, background: fill }} />
      <div className="absolute -top-1 h-3.5 w-px" style={{ left: '20%', background: 'var(--bad-fill)' }} />
    </div>
  )
}

const BTN = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md px-5 text-[15px] font-semibold no-underline transition-colors'
export function PrimaryButton({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} className={`${BTN} hover:opacity-90`} style={{ background: 'var(--ink)', color: 'var(--bg)' }}>{children}</a>
}
export function GhostButton({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} className={BTN} style={{ color: 'var(--ink)', border: '1px solid var(--rule-strong)', background: 'var(--surface)' }}>{children}</a>
}

/** "Next" row at the end of every screen. */
export function NextStep({ href, label, note }: { href: string; label: string; note: string }) {
  return (
    <section className="glass flex flex-col items-start justify-between gap-4 rounded-xl p-6 sm:flex-row sm:items-center sm:p-8">
      <div>
        <div className="text-[13px] font-semibold" style={{ color: 'var(--muted)' }}>Next</div>
        <p className="m-0 mt-1 max-w-[560px] text-[17px]">{note}</p>
      </div>
      <PrimaryButton href={href}>{label} →</PrimaryButton>
    </section>
  )
}

/** Segmented control: exactly one option is on. */
export function Choice<T extends string | number>({ options, value, onPick, label }: { options: [T, string][]; value: T; onPick: (v: T) => void; label: string }) {
  return (
    <div className="inline-flex max-w-full flex-wrap gap-0.5 rounded-lg p-0.5" style={{ background: 'var(--surface-2)', border: '1px solid var(--rule)' }} role="group" aria-label={label}>
      {options.map(([v, text]) => {
        const on = v === value
        return (
          <button key={String(v)} type="button" aria-pressed={on} onClick={() => onPick(v)} className="min-h-[36px] cursor-pointer rounded-md px-3.5 text-[13px] font-semibold transition-colors"
            style={{ background: on ? 'var(--surface)' : 'transparent', color: on ? 'var(--ink)' : 'var(--muted)', border: 0, boxShadow: on ? '0 1px 2px rgb(0 0 0 / .08), 0 0 0 1px var(--rule)' : undefined }}>{text}</button>
        )
      })}
    </div>
  )
}

export function Faq({ items }: { items: [string, string][] }) {
  const [open, setOpen] = useState(0)
  return (
    <div className="glass rounded-xl">
      {items.map(([q, a], i) => (
        <div key={q} style={{ borderTop: i ? '1px solid var(--rule)' : undefined }}>
          <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)} className="flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-4 px-5 text-left text-[15px]" style={{ background: 'transparent', border: 0, color: 'var(--ink)', font: 'inherit', fontWeight: 600 }}>
            {q}<span className="text-[18px] font-normal" style={{ color: 'var(--muted)' }} aria-hidden="true">{open === i ? '−' : '+'}</span>
          </button>
          {open === i && <p className="m-0 px-5 pb-5 text-[15px]" style={{ color: 'var(--muted)' }}>{a}</p>}
        </div>
      ))}
    </div>
  )
}

/** Status words and colours, shared by every screen. Never colour alone: the word is always shown. */
export const STATUS = {
  healthy: { label: 'Healthy', fill: 'var(--good-fill)', text: 'var(--good)' },
  wearing: { label: 'Wearing', fill: 'var(--muted)', text: 'var(--muted)' },
  watch: { label: 'Watch closely', fill: 'var(--warn-fill)', text: 'var(--warn)' },
  alert: { label: 'Send a crew', fill: 'var(--bad-fill)', text: 'var(--bad)' },
  repaired: { label: 'Repaired in time', fill: 'var(--paper)', text: 'var(--paper)' },
  broken: { label: 'Would have broken', fill: 'var(--ink)', text: 'var(--ink)' },
} as const
export type StatusKey = keyof typeof STATUS

export function StatusChip({ s }: { s: StatusKey }) {
  const st = STATUS[s]
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[12px] font-semibold" style={{ background: `color-mix(in srgb, ${st.fill} 13%, transparent)`, color: st.text, border: `1px solid color-mix(in srgb, ${st.fill} 30%, transparent)` }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: st.fill }} aria-hidden="true" />{st.label}
    </span>
  )
}

export const Page = ({ children }: { children: ReactNode }) => <div className="mx-auto flex max-w-[1280px] flex-col gap-20 px-5 pb-24 pt-14">{children}</div>

/**
 * One Lightfall background behind a whole screen, from the hero down through the footer.
 * A navy veil thickens once you scroll past the hero so panels and text stay readable,
 * and thins again near the bottom so the light runs into the footer unbroken.
 */
export function PageBackdrop() {
  const [veil, setVeil] = useState(0)
  useEffect(() => {
    const on = () => {
      const y = window.scrollY, vh = window.innerHeight
      const left = document.documentElement.scrollHeight - (y + vh)
      const down = Math.min(1, y / (vh * 0.7))
      const end = Math.min(1, Math.max(0, left / (vh * 0.9)))
      setVeil(0.62 * down * end)
    }
    on()
    window.addEventListener('scroll', on, { passive: true })
    window.addEventListener('resize', on)
    return () => { window.removeEventListener('scroll', on); window.removeEventListener('resize', on) }
  }, [])
  return (
    <div className="pointer-events-none fixed inset-0 z-0" aria-hidden="true">
      <Lightfall {...LIGHTFALL} />
      <div className="absolute inset-0" style={{ background: 'var(--bg)', opacity: veil }} />
    </div>
  )
}