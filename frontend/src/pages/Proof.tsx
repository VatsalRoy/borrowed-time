import { useEffect, useRef, useState, type ReactNode } from 'react'
import Counter from '../components/reactbits/Counter'
import { PROFILE } from '../components/Footer'
import { API_DOCS_URL } from '../lib/api'
import { Choice, Faq, Glass, GlowCard, NextStep, Page, PageHero, SectionHead } from '../components/ui'

// Trust + About in one screen: every claim with its evidence, a live drift test, the architecture,
// the limits and lessons, and the person who built it.

// The live API link is filled in after deployment (Phase 7). An empty link shows as a dashed "link to add" button.
const API_DOCS = API_DOCS_URL

const BTN = 'inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-md px-5 text-[15px] font-semibold no-underline transition-opacity hover:opacity-90'
const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

/* ---------------- in-page chapter bar ---------------- */
const SECTIONS: [string, string][] = [['scorecard', 'Scorecard'], ['break', 'Break a sensor'], ['architecture', 'Architecture'], ['limits', 'Limits and lessons'], ['builder', 'The builder']]

function SectionBar() {
    const [active, setActive] = useState('scorecard')
    const bar = useRef<HTMLElement>(null)
    // the active chip is the last section whose top has passed 40% of the screen (the last one at the very bottom)
    useEffect(() => {
      const on = () => {
        const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4
        let id = SECTIONS[0][0]
        for (const [s] of SECTIONS) {
          const el = document.getElementById(s)
          if (el && el.getBoundingClientRect().top <= window.innerHeight * 0.4) id = s
        }
        setActive(atEnd ? SECTIONS[SECTIONS.length - 1][0] : id)
      }
      on()
      window.addEventListener('scroll', on, { passive: true })
      return () => window.removeEventListener('scroll', on)
    }, [])
    // on narrow screens keep the active chip in view by scrolling the bar sideways only (never the page)
    useEffect(() => {
      const nav = bar.current, chip = document.getElementById(`chip-${active}`)
      if (!nav || !chip) return
      const n = nav.getBoundingClientRect(), c = chip.getBoundingClientRect()
      nav.scrollTo({ left: nav.scrollLeft + (c.left - n.left) - (n.width - c.width) / 2, behavior: 'smooth' })
    }, [active])
  return (
    <div className="sticky z-20 -mb-8 px-3 transition-[top] duration-300" style={{ top: 'var(--nav-offset, 84px)' }}>
      <nav ref={bar} aria-label="On this page" className="mx-auto flex w-fit max-w-full gap-1 overflow-x-auto rounded-full p-1 [scrollbar-width:none]"
        style={{ background: 'color-mix(in srgb, var(--surface) 82%, transparent)', border: '1px solid var(--rule-strong)', backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)' }}>
        {SECTIONS.map(([id, label], i) => {
          const on = id === active
          return (
            <button key={id} id={`chip-${id}`} type="button" onClick={() => go(id)} aria-current={on ? 'true' : undefined}
              className="flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors"
              style={{ background: on ? 'var(--accent-soft)' : 'transparent', color: on ? 'var(--ink)' : 'var(--muted)', border: 0, font: 'inherit', fontSize: 13 }}>
              <span className="mono text-[11px]" style={{ color: 'var(--accent)' }}>{String(i + 1).padStart(2, '0')}</span>{label}
            </button>
          )
        })}
      </nav>
    </div>
  )
}

/* ---------------- scorecard ---------------- */
type Bar = [label: string, value: number, shown: string, ours?: boolean]
type Claim = {
  tag: string; claim: string; value?: number; dec?: number; suf?: string; text?: string; unit?: string
  verdict: string; caption: string; bars: Bar[]; max: number; tick?: [number, string]; note: string
}
const CLAIMS: Claim[] = [
  { tag: 'Cost', claim: 'Cheaper than the best fixed schedule.', value: 44, suf: '%', verdict: '249 unseen engines',
    caption: 'Cost per 1,000 flights', max: 180, bars: [['This model', 91, '$91k', true], ['Best fixed schedule', 164, '$164k'], ['Perfect foresight', 82, '$82k']],
    note: '90% confidence: 42 to 46% cheaper. Running every engine to failure costs $1,016k, far off this scale.' },
  { tag: 'Honest ranges', claim: 'When it says 80% sure, it is.', value: 81, suf: '%', verdict: 'Meets the 80% promise',
    caption: 'Range coverage near end of life', max: 100, tick: [80, '80% promise'], bars: [['Calibrated per stage of life', 81, '81%', true], ['One global correction', 65, '65%']],
    note: 'Measured where it matters, in the last stretch before failure. Across the whole life: 85%.' },
  { tag: 'Accuracy', claim: 'Beats a strong baseline.', value: 13.4, dec: 1, unit: 'flights, average error', verdict: 'Narrow win, reported as such',
    caption: 'NASA score, lower is better (late guesses cost more)', max: 4800, bars: [['5-model network', 3407, '3,407', true], ['Gradient boosting', 4262, '4,262']],
    note: 'Root mean squared error (RMSE) on the hard NASA test set: 13.4 flights against 13.5. On the easy set gradient boosting won, and that is reported too.' },
  { tag: 'Breakdowns', claim: 'Almost no surprise failures.', text: '1 / 249', verdict: 'Without replacing early',
    caption: 'Engines replaced too early', max: 100, bars: [['This model', 2.4, '2.4%', true], ['Fixed schedule', 75, '75%']],
    note: 'One breakdown in 249 engines, the same as the fixed schedule, which got there by replacing 3 engines in 4 too early.' },
  { tag: 'Speed', claim: 'Answers in milliseconds.', value: 4.4, dec: 1, suf: ' ms', verdict: 'One small server',
    caption: 'Time per reading through 5 models', max: 8, bars: [['Typical (p50)', 4.4, '4.4 ms', true], ['Slowest 5% (p95)', 5.7, '5.7 ms']],
    note: '216 readings a second in 172 MB of memory. Models run in ONNX Runtime, so production needs no PyTorch.' },
  { tag: 'Self-monitoring', claim: 'Notices a broken sensor.', text: '5 / 5', verdict: 'Faults caught and named',
    caption: 'False alarms on healthy fleets', max: 20, bars: [['Fleet of 20 engines', 5, '5%'], ['Fleet of 50 engines', 0, '0%', true]],
    note: 'Each of 5 sensors pushed off by 1 standard deviation was caught and named. Try it yourself in the next section.' },
]

function ClaimCard({ c }: { c: Claim }) {
  return (
    <GlowCard pad="p-6">
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px] font-semibold" style={{ color: 'var(--accent)' }}>{c.tag}</span>
          <span className="inline-flex items-center gap-1.5 text-[12px]" style={{ color: 'var(--muted)' }}>
            <Check size={14} />{c.verdict}
          </span>
        </div>
        <h3 className="mt-2 text-[20px] font-bold leading-snug">{c.claim}</h3>
        <div className="mono mt-4 flex flex-wrap items-end text-[44px] font-medium leading-none" style={{ color: 'var(--ink)' }}>
          {c.text ?? <Counter motionBlur={false} value={c.value!} decimals={c.dec} suffix={c.suf} fontSize={44} fontWeight={500} intro={false} />}
          {c.unit && <span className="ml-2 pb-1 font-sans text-[14px] leading-tight" style={{ color: 'var(--muted)' }}>{c.unit}</span>}
        </div>
        <div className="mt-6 text-[12px]" style={{ color: 'var(--muted)' }}>{c.caption}</div>
        <div className="relative mt-2 flex flex-col gap-2">
          {c.bars.map(([label, v, shown, ours]) => (
            <div key={label} className="grid items-center gap-3 [grid-template-columns:1fr_64px]">
              <div>
                <div className="mb-1 text-[12px]" style={{ color: ours ? 'var(--ink)' : 'var(--muted)', fontWeight: ours ? 600 : 400 }}>{label}</div>
                <div className="relative h-2 rounded-full" style={{ background: 'var(--surface-2)' }}>
                  <div className="h-2 rounded-full" style={{ width: `${Math.max(1.5, (v / c.max) * 100)}%`, background: ours ? 'var(--accent-fill)' : 'color-mix(in srgb, var(--steel) 85%, var(--paper) 15%)' }} />
                  {c.tick && <div className="absolute -top-1 h-4 w-[2px] rounded" style={{ left: `${(c.tick[0] / c.max) * 100}%`, background: 'var(--paper)' }} title={c.tick[1]} />}
                </div>
              </div>
              <div className="mono self-end text-right text-[13px]" style={{ color: ours ? 'var(--ink)' : 'var(--muted)' }}>{shown}</div>
            </div>
          ))}
          {c.tick && <div className="text-[11px]" style={{ color: 'var(--muted)' }}>White tick: the {c.tick[1]}.</div>}
        </div>
        <p className="mb-0 mt-auto pt-5 text-[14px]" style={{ color: 'var(--muted)' }}>{c.note}</p>
      </div>
    </GlowCard>
  )
}

function Check({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" className="shrink-0">
      <circle cx="10" cy="10" r="9" fill="color-mix(in srgb, var(--teal) 30%, transparent)" stroke="var(--teal)" strokeWidth="1.2" />
      <path d="M6 10.4l2.6 2.6L14 7.6" fill="none" stroke="var(--paper)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/* ---------------- drift lab ---------------- */
// PSI (population stability index): how different a sensor's recent readings look from training. Higher = more different.
const SENSORS: [string, string, number][] = [
['s2', 'Low-pressure compressor outlet temperature', 0.02], ['s3', 'Compressor outlet temperature', 0.03], ['s4', 'Turbine exhaust temperature', 0.04],
  ['s7', 'Compressor total pressure', 0.01], ['s9', 'Core speed', 0.02], ['s11', 'Compressor static pressure', 0.05],
  ['s12', 'Fuel flow ratio', 0.01], ['s14', 'Corrected core speed', 0.07], ['s15', 'Bypass ratio', 0.02], ['s21', 'Turbine coolant bleed', 0.02],
]
const ALARM = 0.25, SCALE = 1.2

function DriftLab() {
  const [sensor, setSensor] = useState('s11')
  const [off, setOff] = useState(0)
  const psiOf = (id: string, base: number) => (id === sensor ? base + 0.85 * off * off : base)
  const picked = SENSORS.find(x => x[0] === sensor)!
  const psi = psiOf(picked[0], picked[2])
  let verdict = { title: 'All clear', text: 'Every sensor still looks like the fleet the model learned from. Its alerts can be trusted.', tone: 'var(--good-fill)' }
  if (psi > ALARM) verdict = { title: `Drift alarm: ${picked[1].toLowerCase()}`, text: 'This sensor no longer looks like the training data. The planner is told to check the sensor before trusting alerts on these machines.', tone: 'var(--bad-fill)' }
  else if (psi > 0.1) verdict = { title: 'Worth a look', text: 'A small shift. Not enough for an alarm yet.', tone: 'var(--warn-fill)' }
  return (
    <Glass className="mt-10">
      <div className="grid gap-10 lg:grid-cols-[360px_1fr]">
        <div className="flex flex-col gap-6">
          <div>
            <div className="mb-2 text-[14px] font-bold">1 · Choose a sensor</div>
            <Choice label="Sensor" value={sensor} onPick={setSensor} options={[['s11', 'Pressure'], ['s4', 'Exhaust temp'], ['s15', 'Bypass'], ['s21', 'Coolant']]} />
          </div>
          <div>
            <label htmlFor="off" className="flex justify-between text-[14px] font-bold"><span>2 · Push it off by</span><span style={{ color: 'var(--accent)' }}>{off === 0 ? 'nothing' : `${off} standard deviation${off === 1 ? '' : 's'}`}</span></label>
            <input id="off" className="knob" type="range" min={0} max={1.5} step={0.25} value={off} onChange={e => setOff(Number(e.target.value))} />
          </div>
          <div className="rounded-xl p-5 transition-colors" style={{ background: 'var(--surface-2)', boxShadow: `inset 3px 0 0 ${verdict.tone}` }} aria-live="polite">
            <div className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: verdict.tone }} /><span className="text-[18px] font-bold">{verdict.title}</span></div>
            <p className="mb-0 mt-2 text-[15px]">{verdict.text}</p>
          </div>
        </div>
        <div>
          <div className="mb-4 text-[13px]" style={{ color: 'var(--muted)' }}>How different each sensor looks from training, measured as PSI (the population stability index). The coral mark is the alarm level.</div>
          <div className="flex flex-col gap-2.5">
            {SENSORS.map(([id, name, base]) => {
              const v = psiOf(id, base), hit = v > ALARM
              return (
                <div key={id} className="grid items-center gap-3 [grid-template-columns:minmax(110px,210px)_1fr_44px]">
                  <div className="text-[13px] font-semibold" style={{ color: id === sensor ? 'var(--ink)' : 'var(--muted)' }}>{name}</div>
                  <div className="relative h-4 rounded-full" style={{ background: 'var(--surface-2)' }}>
                    <div className="h-4 rounded-full transition-[width] duration-300" style={{ width: `${Math.min(100, (v / SCALE) * 100)}%`, background: hit ? 'var(--bad-fill)' : 'var(--accent-fill)' }} />
                    <div className="absolute -top-1 h-6 w-[3px] rounded" style={{ left: `${(ALARM / SCALE) * 100}%`, background: 'var(--bad-fill)' }} />
                  </div>
                  <div className="mono text-right text-[13px]">{v.toFixed(2)}</div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
      <p className="mb-0 mt-8 text-[14px]" style={{ color: 'var(--muted)' }}>Measured on the real service: a 1-standard-deviation offset on any of 5 tested sensors was caught and named 5 times out of 5. False alarms on healthy fleets: 5% with 20 engines, 0% with 50.</p>
    </Glass>
  )
}

/* ---------------- architecture ---------------- */
type Part = { id: string; name: string; tech: string; what: string; proof: string }
// The path one sensor reading takes, left to right.
const PATH: Part[] = [
  { id: 'in', name: 'Sensors in', tech: 'Replay script or plant gateway', what: 'Readings arrive per machine, one flight at a time, the way a plant historian would send them.', proof: 'The demo replays NASA test engines in flight order.' },
  { id: 'api', name: 'Web API', tech: 'FastAPI · read and write keys', what: 'Checks every reading (exact lengths, no missing values, cycles in order) and rejects bad input with clear errors.', proof: '43 automated tests; bad input returns a clear error, never a guess.' },
  { id: 'models', name: '5 models', tech: 'ONNX Runtime', what: 'Five cross-fitted networks, averaged. Exported from PyTorch to ONNX (Open Neural Network Exchange), so production needs no PyTorch.', proof: 'Matches PyTorch to 0.0001; 4.4 ms per reading, 172 MB of memory.' },
  { id: 'range', name: 'Honest range', tech: 'Mondrian conformal calibration', what: 'Turns raw estimates into an 80% range, calibrated separately for each stage of life so it holds near the end, where it matters.', proof: '81% coverage near end of life, against a promise of 80%.' },
  { id: 'alert', name: 'Alert rule', tech: 'Tuned on dollars', what: 'Alert when the low end is under 25 flights, 3 readings in a row. The trigger was chosen for lowest cost and kept 5 flights back from the cliff.', proof: '44% cheaper than the best fixed schedule on 249 unseen engines.' },
  { id: 'ui', name: 'Screens', tech: 'React · React Bits', what: 'This app: control room, savings, lessons and this proof page, written for planners, managers and first-time visitors.', proof: 'Checked on desktop and phone.' },
]
// Services that run alongside every request.
const SIDE: (Part & { link: string; under: string })[] = [
  { id: 'mem', name: 'Memory', tech: 'SQLite event log', what: 'Every reading, outcome and setting change is an ordered event, replayed on restart so history never changes.', proof: 'A test restarts the server and checks the history is identical.', link: 'writes every event', under: 'lg:col-start-2' },
  { id: 'watch', name: 'Watch itself', tech: 'Prometheus · drift checks', what: 'Coverage, error, response time and sensor drift, with alarm levels measured rather than guessed. Publishes coverage, error and drift so you know when a promise slips.', proof: '5 of 5 sensor faults caught and named; 0% false alarms on 50-engine fleets.', link: 'reads models and ranges · publishes metrics', under: 'lg:col-start-3 lg:col-span-2' },
]

function ArchFlow() {
  const [sel, setSel] = useState('models')
  const all = [...PATH, ...SIDE]
  const part = all.find(p => p.id === sel)!
  const node = (p: Part, side = false) => {
    const on = p.id === sel
    return (
      <button type="button" aria-pressed={on} onClick={() => setSel(p.id)} className={`relative z-[1] block w-full cursor-pointer ${side ? '' : 'h-full'} rounded-lg px-4 py-3 text-left transition-colors`}
        style={{ background: on ? 'var(--accent-fill)' : side ? 'var(--surface)' : 'var(--surface-2)', color: 'var(--ink)', border: `1px ${side ? 'dashed' : 'solid'} ${on ? 'var(--accent-fill)' : 'var(--rule-strong)'}`, font: 'inherit' }}>
        <span className="block text-[15px] font-semibold">{p.name}</span>
        <span className="mt-0.5 block text-[12px]" style={{ color: on ? 'var(--ink)' : 'var(--muted)' }}>{p.tech}</span>
      </button>
    )
  }
  return (
    <Glass className="mt-8">
      <div className="mono text-[11px] uppercase tracking-[0.2em]" style={{ color: 'var(--muted)' }}>Request path</div>
      <div className="relative mt-4">
        {/* the wire: readings travel along it as light pulses (desktop) */}
        <div className="absolute left-[4%] right-[4%] top-1/2 hidden h-[2px] -translate-y-1/2 lg:block" style={{ background: 'var(--rule-strong)' }} aria-hidden="true">
          {[0, 1.3, 2.6].map(d => <span key={d} className="flow-dot" style={{ animationDelay: `${d}s` }} />)}
        </div>
        <ol className="m-0 grid list-none gap-2 p-0 lg:grid-cols-6 lg:gap-6">
          {PATH.map((p, i) => (
            <li key={p.id} className="flex flex-col items-stretch">
              {node(p)}
              {i < PATH.length - 1 && <span className="py-1 text-center text-[14px] lg:hidden" style={{ color: 'var(--accent)' }} aria-hidden="true">↓</span>}
            </li>
          ))}
        </ol>
      </div>

      <div className="mono mt-8 text-[11px] uppercase tracking-[0.2em]" style={{ color: 'var(--muted)' }}>Alongside every request</div>
      <div className="mt-4 grid gap-4 lg:grid-cols-6 lg:gap-6">
        {SIDE.map(p => (
          <div key={p.id} className={`relative ${p.under}`}>
            <div className="mb-2 flex items-center gap-2 text-[12px]" style={{ color: 'var(--muted)' }}>
              <span className="hidden h-6 w-px lg:block" style={{ borderLeft: '1px dashed var(--rule-strong)' }} aria-hidden="true" />↕ {p.link}
            </div>
            {node(p, true)}
          </div>
        ))}
      </div>

      <div className="mt-8 grid gap-4 rounded-lg p-5 sm:grid-cols-[1fr_1fr]" style={{ background: 'var(--surface-2)', border: '1px solid var(--rule)' }} aria-live="polite">
        <div>
          <div className="text-[16px] font-semibold">{part.name} <span className="font-normal" style={{ color: 'var(--accent)' }}>· {part.tech}</span></div>
          <p className="mb-0 mt-1.5 text-[15px]" style={{ color: 'var(--muted)' }}>{part.what}</p>
        </div>
        <div className="sm:pl-5" style={{ borderLeft: '1px solid var(--rule)' }}>
          <div className="mono text-[11px] uppercase tracking-[0.2em]" style={{ color: 'var(--muted)' }}>How it was tested</div>
          <p className="mb-0 mt-1.5 text-[15px]">{part.proof}</p>
        </div>
      </div>
    </Glass>
  )
}


/* ---------------- limits and lessons ---------------- */
const FIXES: [string, string][] = [
  ['History rewritten after a restart.', 'A setting change was being applied to old readings. Fixed with an event log replayed in order; a test restarts the server to prove it.'],
  ['False drift alarms on healthy data.', 'Textbook alarm levels assume independent rows. I measured the chance level from 300 simulated fleets instead.'],
  ['A simple baseline beat my network.', 'Gradient boosting won on the easy dataset. I reported it; then a 5-model ensemble beat it on every measure on the hard one.'],
]
const RETRAIN = ['the drift alarm stays on for 10 minutes;', 'its 80% ranges catch the truth less than 70% of the time;', 'its average error grows 25% above what it was in testing.']
const LIMITS = ["The engines are NASA's simulations (C-MAPSS), not your machines.", 'Prices are illustrative; your own costs change the answer.', 'Real plants have repairs and unfinished histories; this data has neither.', 'When 60 to 90 flights are left, the range is right only about 65% of the time.']

function ListCard({ tag, tone, title, children }: { tag: string; tone: string; title: string; children: ReactNode }) {
  return (
    <GlowCard pad="p-7">
      <p className="m-0 text-[13px] font-semibold" style={{ color: tone }}>{tag}</p>
      <h3 className="mt-2 text-[22px] font-bold">{title}</h3>
      <div className="mt-5">{children}</div>
    </GlowCard>
  )
}
const Dot = ({ c }: { c: string }) => <span className="mt-2 h-2 w-2 shrink-0 rounded-full" style={{ background: c }} aria-hidden="true" />

/* ---------------- builder ---------------- */
function LinkBtn({ href, label, primary }: { href: string; label: string; primary?: boolean }) {
  if (!href) return <span className="inline-flex min-h-[44px] items-center rounded-md px-5 text-[14px] font-semibold" style={{ border: '1.5px dashed var(--rule-strong)', color: 'var(--muted)' }}>{label} · link to add</span>
  return <a href={href} target="_blank" rel="noreferrer" className={BTN} style={primary ? { background: 'var(--ink)', color: 'var(--bg)' } : { color: 'var(--ink)', border: '1px solid var(--rule-strong)', background: 'var(--surface)' }}>{label}</a>
}

function Profile() {
  const ROWS: [string, string][] = [['Role', 'AI/ML and Forward Deployed Engineer'], ['Based in', 'New York, NY'], ['Education', 'M.S. Computer Science, Long Island University'], ['Built', 'Data checks, model, calibration, alert rule, API, monitoring, this app']]
  return (
    <Glass className="h-full">
      <div className="flex items-center gap-4">
        <div className="grid h-16 w-16 shrink-0 place-items-center rounded-full text-[22px] font-semibold" style={{ background: 'linear-gradient(135deg, var(--teal), var(--steel))', color: 'var(--paper)' }} aria-hidden="true">VR</div>
        <div>
          <div className="text-[22px] font-semibold">{PROFILE.name}</div>
          <div className="mt-0.5 text-[14px]" style={{ color: 'var(--muted)' }}>Designed, built and tested end to end</div>
        </div>
      </div>
      <dl className="m-0 mt-6">
        {ROWS.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[96px_1fr] gap-3 py-3 text-[14px]" style={{ borderTop: '1px solid var(--rule)' }}>
            <dt style={{ color: 'var(--muted)' }}>{k}</dt><dd className="m-0">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 flex flex-wrap gap-2">
        <LinkBtn href={PROFILE.github} label="GitHub" primary />
        <LinkBtn href={PROFILE.portfolio} label="Portfolio" />
        <LinkBtn href={PROFILE.linkedin} label="LinkedIn" />
        <LinkBtn href={API_DOCS} label="Live API docs" />
      </div>
      <a href={`mailto:${PROFILE.email}`} className="mono mt-5 inline-block text-[13px]" style={{ color: 'var(--accent)' }}>{PROFILE.email}</a>
    </Glass>
  )
}

/* ---------------- hero preview: a verification report ---------------- */
const REPORT: [string, string][] = [
  ['Cost against the best fixed schedule', '44% lower'],
  ['Range coverage near end of life', '81% · promise 80%'],
  ['Error against gradient boosting', '13.4 vs 13.5'],
  ['Time per reading, 5 models', '4.4 ms'],
  ['Broken sensors caught and named', '5 of 5'],
  ['Automated tests', '43 passing'],
]
function HeroReport() {
  return (
    <div>
      <ul className="m-0 list-none p-0">
        {REPORT.map(([k, v], i) => (
          <li key={k} className="flex items-center gap-3 py-2.5 text-[13px]" style={{ borderTop: i ? '1px solid var(--rule)' : undefined }}>
            <Check /><span className="flex-1" style={{ color: 'var(--muted)' }}>{k}</span><span className="mono text-right" style={{ color: 'var(--ink)' }}>{v}</span>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex items-center gap-3 rounded-lg p-3" style={{ background: 'var(--surface-2)' }}>
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-[14px] font-semibold" style={{ background: 'linear-gradient(135deg, var(--teal), var(--steel))', color: 'var(--paper)' }} aria-hidden="true">VR</div>
        <div className="leading-tight">
          <div className="text-[14px] font-semibold">Built and checked by {PROFILE.name}</div>
          <div className="text-[12px]" style={{ color: 'var(--muted)' }}>AI/ML and Forward Deployed Engineer</div>
        </div>
      </div>
    </div>
  )
}

/* ---------------- page ---------------- */
export default function Proof() {
  return (
    <>
      <PageHero kicker="Proof · for engineers, IT teams and hiring managers" title="Don't take it on trust. Check the work."
        intro="Every claim the project makes and the number behind it, a sensor you can break yourself, how the system fits together, where it falls short, and who built it."
        facts={[['6 / 6', 'claims checked'], ['43', 'automated tests'], ['1', 'builder, end to end']]}
        visualTitle="Verification report · 6 of 6 checks pass"
        visual={<HeroReport />}>
        <div className="mt-8 flex flex-wrap gap-3">
          <button type="button" onClick={() => go('break')} className={BTN} style={{ background: 'var(--ink)', color: 'var(--bg)', border: 0, font: 'inherit', fontWeight: 600 }}>Break a sensor</button>
          <button type="button" onClick={() => go('builder')} className={BTN} style={{ color: 'var(--ink)', border: '1px solid var(--rule-strong)', background: 'var(--surface)', font: 'inherit', fontWeight: 600 }}>Meet the builder</button>
        </div>
      </PageHero>
      <SectionBar />
      <Page>
        <section id="scorecard" className="scroll-mt-40">
          <SectionHead kicker="01 · Scorecard" title="Six claims. Six measurements." intro="Each card states one claim, the number measured on engines the model never saw, and what it was compared with. The teal bar is this project." />
          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {CLAIMS.map(c => <ClaimCard key={c.tag} c={c} />)}
          </div>
        </section>

        <section id="break" className="scroll-mt-40">
          <SectionHead kicker="02 · Try it" title="Break a sensor. Does it notice?" intro="Real plants swap sensors and get calibration wrong. Pick one and push its readings off. The drift check compares each new machine's first 30 flights with how healthy engines looked in training." />
          <DriftLab />
        </section>

        <section id="architecture" className="scroll-mt-40">
          <SectionHead kicker="03 · Architecture" title="From sensor to screen." intro="One reading's journey through the system. Select any part to see what it does and how it was tested." />
          <ArchFlow />
        </section>

        <section id="limits" className="scroll-mt-40">
          <SectionHead kicker="04 · Limits and lessons" title="Where it went wrong, and what it can't promise." />
          <div className="mt-10 grid gap-4 lg:grid-cols-3">
            <ListCard tag="Found and fixed" tone="var(--warn)" title="Three problems I hit.">
              <div className="flex flex-col gap-4">
                {FIXES.map(([t, d]) => <div key={t}><div className="text-[16px] font-semibold">{t}</div><p className="mb-0 mt-1 text-[14px]" style={{ color: 'var(--muted)' }}>{d}</p></div>)}
              </div>
            </ListCard>
            <ListCard tag="Self-check" tone="var(--accent)" title="Retrain it when…">
              <ul className="m-0 flex list-none flex-col gap-3 p-0">{RETRAIN.map(t => <li key={t} className="flex gap-3 text-[15px]"><Dot c="var(--accent-fill)" />{t}</li>)}</ul>
            </ListCard>
            <ListCard tag="Honest limits" tone="var(--warn)" title="What it cannot promise.">
              <ul className="m-0 flex list-none flex-col gap-3 p-0">{LIMITS.map(t => <li key={t} className="flex gap-3 text-[15px]"><Dot c="var(--warn-fill)" />{t}</li>)}</ul>
              <p className="mb-0 mt-5 text-[14px] font-semibold">The real proof is a pilot: a few months on real machines, with real repair costs.</p>
            </ListCard>
          </div>
        </section>

        <section id="builder" className="scroll-mt-40">
          <SectionHead kicker="05 · The builder" title="One person. The whole loop, measured in dollars." intro="The customer problem, data checks, a model trained from scratch, honest uncertainty, an alert tuned on cost, a web API, this app and its monitoring: the full loop a Forward Deployed Engineer owns." />
          <div className="mt-10 grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <Profile />
            <Glass>
              <p className="m-0 text-[13px] font-semibold" style={{ color: 'var(--accent)' }}>Questions you might ask</p>
              <h3 className="mb-5 mt-2 text-[22px] font-bold">Asked and answered.</h3>
              <Faq items={[
                ['Is the data real?', 'It is NASA C-MAPSS, the standard public benchmark of simulated jet engines run to failure. The method carries over; the dollar figure needs a pilot on real machines.'],
                ['What was the hardest part?', 'Making the uncertainty honest where it matters. Overall coverage looked fine while end-of-life coverage was far too low. Calibrating each stage of life separately fixed it.'],
                ['What would you do next at a real plant?', 'Two weeks of data readiness and sensor mapping. Four weeks in shadow mode, with alerts logged but not acted on. Then act on a subset of machines, with a success measure agreed up front.'],
                ['Which parts did you build?', 'All of it: the data checks, the model and its calibration, the cost-tuned alert rule, the web API with its tests, the monitoring and this app.'],
              ]} />
            </Glass>
          </div>
        </section>

        <NextStep href="#/learn" label="Learn the ideas behind it" note="Curious how ranges, drift and the three-in-a-row rule actually work?" />
      </Page>
    </>
  )
}