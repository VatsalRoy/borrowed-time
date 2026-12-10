import { useEffect, useRef, useState } from 'react'
import AnimatedContent from '../components/reactbits/AnimatedContent'
import Counter from '../components/reactbits/Counter'
import LightTunnel from '../components/reactbits/LightTunnel'
import ScrollReveal from '../components/reactbits/ScrollReveal'
import SplitText from '../components/reactbits/SplitText'
import Turbofan from '../components/Turbofan'
import { Choice, Glass, GhostButton, Kicker, Page, PrimaryButton, SectionHead, StatusChip, usePalette } from '../components/ui'
import { ALERT_AT, CREW_AT, FAIL, FIRST, LEAD, TRIGGER, lower, median, stageAt, storyAt, upper } from '../lib/engine'

const KPIS = [
  { value: 44, suffix: '%', label: 'lower cost than the best fixed schedule', note: '90% confidence: 42–46%' },
  { value: 249, suffix: '', label: 'engines replayed', note: 'each judged by a model that never saw it' },
  { value: 2.4, suffix: '%', label: 'of parts replaced too early', note: 'down from 75% on a schedule', decimals: 1 },
  { value: 4.4, suffix: ' ms', label: 'per reading, five models', note: '216 readings a second', decimals: 1 },
]

const JUMPS: [number, string][] = [[150, 'Healthy'], [195, 'Wearing'], [208, 'Watch'], [220, 'Send a crew'], [240, 'Repaired'], [FAIL, 'Failure']]

const STRATEGIES = [
  { name: 'Wait until it breaks', how: 'All 249 engines fail in service', cost: 1016, fill: 'var(--bad-fill)' },
  { name: 'Replace on a schedule', how: 'Best fixed interval: every ~127 flights', cost: 164, fill: 'var(--warn-fill)' },
  { name: 'Borrowed Time', how: 'Replace when the model says so', cost: 91, fill: 'var(--accent-fill)', star: true },
  { name: 'Perfect hindsight', how: 'Knows every failure in advance', cost: 82, fill: 'var(--rule-strong)' },
]

const HABITS = [
  ['Reads trends, not blips', 'After each flight the engine reports temperatures, pressures and fan speeds. The model reads the last 50 flights together, so one odd reading cannot fool it.'],
  ['Estimates the life left', 'A small neural network turns that history into flights left, the remaining useful life (RUL).'],
  ['States its uncertainty', 'Every estimate comes with an 80% range. Near end of life it held 81% of the time on engines it never saw.'],
  ['Waits for three in a row', 'A single noisy reading never sends a crew. The alert needs three consecutive readings below the line.'],
  ['Decides on cost', 'The alert line sits at 25 flights because that gave the lowest total cost: $20k planned versus $250k unplanned.'],
  ['Monitors itself', 'If a sensor drifts or is swapped, it is flagged within the first 30 flights, by name. In testing: 5 faults out of 5.'],
]

const PATHS = [
  { title: 'Control room', who: 'Maintenance planners and technicians', what: 'Run a 16-engine fleet, see which engine needs a crew and why.', href: '#/control' },
  { title: 'Savings', who: 'Plant managers and finance', what: 'Enter your own costs and fleet size, get a yearly figure.', href: '#/money' },
  { title: 'Learn', who: 'Students and first-time visitors', what: 'The whole project in 10 chapters, with charts and hands-on examples.', href: '#/learn' },
  { title: 'Proof', who: 'Engineers, IT teams and hiring managers', what: 'Every claim with its evidence, a drift test you can run, the architecture and the builder.', href: '#/trust' },
]

export default function Home() {
  const [cycle, setCycle] = useState(150)
  const stage = stageAt(cycle)
  const wear = stage === 'repaired' ? 0.05 : Math.min(1, (cycle - FIRST) / (FAIL - FIRST))
  const M = Math.round(median(cycle)), L = lower(cycle), H = Math.round(upper(cycle))
  const pct = (v: number) => `${(v / 125) * 100}%`

  return (
    <div id="top">
      {/* ---------- HERO: a light tunnel converging on a metal fan ---------- */}
      <Hero />

      <Page>
        {/* ---------- PROBLEM ---------- */}
        <section aria-label="The problem" className="max-w-[920px]">
          <Kicker>The problem</Kicker>
          <ScrollReveal baseOpacity={0.18} enableBlur={false} baseRotation={0} effect="fade" textClassName="!text-[clamp(22px,2.8vw,34px)] !leading-[1.35] !font-medium !tracking-[-0.02em]">
            Fix a machine too late and you pay for a breakdown. Fix it too early and you discard a good part. The right moment lies in between, and it is different for every machine.
          </ScrollReveal>
        </section>

        {/* ---------- TRY IT ---------- */}
        <section id="try" className="scroll-mt-20">
          <SectionHead kicker="Interactive" title="Follow one engine through its life." intro="Drag through the flights. The estimate narrows as wear appears, and the alert fires with enough lead time for a crew to arrive." />
          <Glass className="mt-8 !p-0">
            <div className="grid lg:grid-cols-[minmax(260px,400px)_1fr]">
              <div className="flex items-center justify-center p-8" style={{ borderRight: '1px solid var(--rule)' }}>
                <div className="w-full max-w-[340px]"><Turbofan wear={wear} stopped={stage === 'broken'} label={`Jet engine fan seen from the front, ${stage} at flight ${cycle}`} /></div>
              </div>
              <div className="flex flex-col p-6 sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <StatusChip s={stage} />
                  <span className="mono text-[13px]" style={{ color: 'var(--muted)' }}>Flight {cycle} / {FAIL}</span>
                </div>
                <div className="mt-6 grid gap-6 sm:grid-cols-2">
                  <div>
                    <div className="text-[13px] font-medium" style={{ color: 'var(--muted)' }}>Flights left, best estimate</div>
                    <div className="mono mt-1 leading-none"><Counter motionBlur={false} value={M} fontSize={72} fontWeight={500} intro={false} duration={0.4} /></div>
                  </div>
                  <div>
                    <div className="text-[13px] font-medium" style={{ color: 'var(--muted)' }}>80% range</div>
                    <div className="mono mt-1 text-[28px] font-medium">{L} – {H}</div>
                    <div className="relative mt-3 h-2 rounded-sm" style={{ background: 'var(--surface-2)' }} aria-hidden="true">
                      <div className="absolute inset-y-0 rounded-sm transition-all duration-300" style={{ left: pct(L), width: pct(H - L), background: 'color-mix(in srgb, var(--accent-fill) 35%, transparent)' }} />
                      <div className="absolute -top-1 h-4 w-[2px]" style={{ left: pct(median(cycle)), background: 'var(--accent-fill)' }} />
                      <div className="absolute -top-1.5 h-5 w-px" style={{ left: pct(TRIGGER), background: 'var(--bad-fill)' }} />
                    </div>
                    <div className="mt-1.5 flex justify-between text-[11px]" style={{ color: 'var(--muted)' }}><span>0</span><span style={{ color: 'var(--bad)' }}>alert line 25</span><span>125</span></div>
                  </div>
                </div>
                <p className="mb-0 mt-6 text-[16px]" aria-live="polite">{storyAt(cycle)}</p>
                <div className="mt-auto pt-6">
                  <label htmlFor="age" className="sr-only">Engine age in flights</label>
                  <input id="age" className="age" type="range" min={FIRST} max={FAIL} value={cycle} onChange={e => setCycle(Number(e.target.value))} />
                  <div className="mt-2"><Choice label="Jump to a moment" value={JUMPS.find(([c]) => c === cycle)?.[0] ?? -1} onPick={setCycle} options={JUMPS} /></div>
                </div>
              </div>
            </div>
          </Glass>
          <p className="mb-0 mt-3 text-[13px]" style={{ color: 'var(--muted)' }}>Illustrative engine shaped on the model's behaviour on NASA test engines. Alert at flight {ALERT_AT}; a crew needs {LEAD} flights and arrives at {CREW_AT}.</p>
        </section>

        {/* ---------- HOW IT DECIDES ---------- */}
        <section id="how" className="scroll-mt-20">
          <SectionHead kicker="Method" title="How the model decides." />
          <div className="mt-8 grid gap-px overflow-hidden rounded-xl sm:grid-cols-2 lg:grid-cols-3" style={{ background: 'var(--rule)', border: '1px solid var(--rule)' }}>
            {HABITS.map(([t, d], i) => (
              <AnimatedContent key={t} distance={16} duration={0.5} delay={i * 0.04} className="h-full">
                <div className="h-full p-6" style={{ background: 'var(--surface)' }}>
                  <h3 className="text-[18px]">{t}</h3>
                  <p className="mb-0 mt-2 text-[15px]" style={{ color: 'var(--muted)' }}>{d}</p>
                </div>
              </AnimatedContent>
            ))}
          </div>
        </section>

        {/* ---------- PROOF ---------- */}
        <section id="proof" className="scroll-mt-20">
          <SectionHead kicker="Results" title="The same 249 engines, run four ways." intro="Each engine was judged by a model that never saw it during training. Cost per 1,000 flights at $20k per planned repair and $250k per breakdown." />
          <Glass className="mt-8">
            <div className="flex flex-col gap-5">
              {STRATEGIES.map(s => (
                <div key={s.name} className="grid items-center gap-x-6 gap-y-2 sm:grid-cols-[240px_1fr_96px]">
                  <div><div className="flex items-center gap-2 text-[15px] font-semibold">{s.name}{s.star && <span className="rounded px-1.5 py-px text-[11px] font-semibold" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>This app</span>}</div><div className="text-[13px]" style={{ color: 'var(--muted)' }}>{s.how}</div></div>
                  <div className="h-6 rounded-sm" style={{ background: 'var(--surface-2)' }}><div className="h-6 rounded-sm" style={{ width: `${Math.max(1.5, (s.cost / 1016) * 100)}%`, background: s.fill }} /></div>
                  <div className="mono text-right text-[20px] font-medium">${s.cost.toLocaleString()}k</div>
                </div>
              ))}
            </div>
            <div className="mt-8 grid gap-6 pt-6 sm:grid-cols-3" style={{ borderTop: '1px solid var(--rule)' }}>
              <Stat big="44%" label="less than the best fixed schedule" note="90% confidence: 42% to 46%" />
              <Stat big="1 / 249" label="engines broke down in service" note="Same as the schedule: savings without added risk" />
              <Stat big="$9k" label="above perfect hindsight" note="Per 1,000 flights" />
            </div>
            <p className="mb-0 mt-6 text-[13px]" style={{ color: 'var(--muted)' }}>Limits: these are NASA's simulated engines (C-MAPSS, Commercial Modular Aero-Propulsion System Simulation) and prices are illustrative. The definitive test is a pilot on real machines. <a href="#/trust">All limits →</a></p>
          </Glass>
        </section>

        {/* ---------- PATHS ---------- */}
        <section id="paths" className="scroll-mt-20">
          <SectionHead kicker="Explore" title="Go deeper, by role." />
          <ul className="glass m-0 mt-8 list-none overflow-hidden rounded-xl p-0">
            {PATHS.map((p, i) => (
              <li key={p.title} style={{ borderTop: i ? '1px solid var(--rule)' : undefined }}>
                <a href={p.href} className="group grid items-center gap-x-6 gap-y-1 px-6 py-5 no-underline transition-colors hover:bg-[var(--surface-2)] sm:grid-cols-[180px_260px_1fr_auto]" style={{ color: 'var(--ink)' }}>
                  <span className="text-[17px] font-semibold">{p.title}</span>
                  <span className="text-[13px]" style={{ color: 'var(--muted)' }}>{p.who}</span>
                  <span className="text-[15px]">{p.what}</span>
                  <span className="hidden text-[18px] transition-transform group-hover:translate-x-1 sm:block" style={{ color: 'var(--muted)' }} aria-hidden="true">→</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      </Page>
    </div>
  )
}

function Stat({ big, label, note }: { big: string; label: string; note: string }) {
  return (
    <div>
      <div className="mono text-[30px] font-medium leading-none">{big}</div>
      <div className="mt-2 text-[14px] font-semibold">{label}</div>
      <div className="text-[13px]" style={{ color: 'var(--muted)' }}>{note}</div>
    </div>
  )
}


function Hero() {
  const { P } = usePalette()
  const box = useRef<HTMLElement>(null)
  const fan = useRef<HTMLDivElement>(null)
  const [center, setCenter] = useState({ x: 0.3, y: 0, size: 1 })

  // keep the tunnel's vanishing point on the fan, whatever the screen size
  useEffect(() => {
    const place = () => {
      const b = box.current?.getBoundingClientRect(), f = fan.current?.getBoundingClientRect()
      if (!b || !f) return
      const min = Math.min(b.width, b.height)
      setCenter({
        x: (f.left + f.width / 2 - (b.left + b.width / 2)) / min,
        y: (b.top + b.height / 2 - (f.top + f.height / 2)) / min,
        size: (f.width / min) * 1.05,
      })
    }
    place()
    const ro = new ResizeObserver(place)
    if (box.current) ro.observe(box.current)
    return () => ro.disconnect()
  }, [])

  return (
    <section ref={box} className="relative overflow-hidden" style={{ borderBottom: '1px solid var(--rule)' }}>
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        <LightTunnel cableColor="#034078" pulseColor="#1282a2" tunnelColor="#001f54" tunnelOpacity={0.5} cableCount={72} thickness={0.35} speed={0.14} pulseSpeed={1.6} pulseDensity={0.6} glow={1.2} brightness={1.7} fadeNear={0.12} fadeFar={3.2} bend={0.25} sway={0.3} waviness={0.2} centerX={center.x} centerY={center.y} size={center.size} mouseStrength={0.06} clickSurge />
        <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg, color-mix(in srgb, var(--bg) 85%, transparent) 0%, color-mix(in srgb, var(--bg) 45%, transparent) 40%, transparent 60%)' }} />
        <div className="absolute inset-x-0 bottom-0 h-40" style={{ background: 'linear-gradient(transparent, var(--bg))' }} />
      </div>

      <div className="relative mx-auto grid max-w-[1280px] items-center gap-10 px-5 pb-10 pt-28 sm:px-8 sm:pt-32 lg:min-h-[86svh] lg:grid-cols-[1.05fr_1fr]">
        <div className="lg:pb-16">
          <div><Kicker>Predictive maintenance · NASA jet-engine data</Kicker></div>
          <SplitText tag="h1" text="Every machine is on borrowed time." className="mt-5 block text-[clamp(38px,5.6vw,72px)]" splitType="words" effect="rise" delay={40} duration={0.7} trigger="load" textAlign="left" />
          <p className="mb-0 mt-6 max-w-[540px] text-[19px]" style={{ color: 'var(--muted)' }}>
            Borrowed Time estimates how many flights each engine has left, states how sure it is, and tells the planner which week to send a crew: after the wear shows, before the breakdown.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <PrimaryButton href="#/control">Open the control room</PrimaryButton>
            <GhostButton href="#proof">See the results</GhostButton>
          </div>
        </div>

        <div className="relative mx-auto w-full max-w-[460px] lg:pb-16">
          <div ref={fan} style={{ filter: `drop-shadow(0 30px 60px ${P.bg})` }}>
            <Turbofan wear={0} label="Brushed-metal jet engine fan, seen from the front" />
          </div>
          <div className="glass mx-auto mt-3 flex w-fit max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-lg px-4 py-2.5 text-[13px] sm:absolute sm:-bottom-2 sm:left-1/2 sm:mt-0 sm:w-max sm:-translate-x-1/2 lg:bottom-10" style={{ backdropFilter: 'blur(14px)', background: 'color-mix(in srgb, var(--surface) 80%, transparent)' }}>
            <span className="font-semibold">ENG-209</span>
            <span className="mono" style={{ color: 'var(--muted)' }}>46 flights left · 80%: 24–66</span>
            <StatusChip s="watch" />
          </div>
        </div>
      </div>

      <div className="relative mx-auto max-w-[1280px] px-5 pb-12 sm:px-8">
        <div className="grid grid-cols-2 lg:grid-cols-4" style={{ borderTop: '1px solid var(--rule)' }}>
          {KPIS.map((k, i) => (
            <div key={k.label} className="py-6 pr-4 lg:px-6" style={{ borderLeft: i % 4 ? '1px solid var(--rule)' : undefined, paddingLeft: i % 4 ? undefined : 0 }}>
              <div className="mono text-[34px] font-medium leading-none"><Counter motionBlur={false} value={k.value} decimals={k.decimals} suffix={k.suffix} fontSize={34} fontWeight={500} intro={false} /></div>
              <div className="mt-2 text-[14px] font-semibold">{k.label}</div>
              <div className="text-[13px]" style={{ color: 'var(--muted)' }}>{k.note}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}