import { useEffect, useState } from 'react'
import Counter from '../components/reactbits/Counter'
import { Faq, Glass, NextStep, Page, PageHero, PrimaryButton, SectionHead } from '../components/ui'
import { api, useApiHealth, type Roi } from '../lib/api'

/*
 * Business case. Counts come from replaying each strategy on 249 engines the model never saw:
 * [planned repairs, breakdowns, total cycles flown]. Connected to the API, POST /v1/roi re-runs the
 * full replay (alert line and crew lead time included) on every change.
 */
const REPLAY = { rtf: [0, 249, 61269], fixed: [248, 1, 31768], model: [248, 1, 57253], oracle: [249, 0, 60732] } as const
type K = keyof typeof REPLAY

const STRATS: { k: K; name: string; how: string; fill: string; star?: boolean }[] = [
  { k: 'rtf', name: 'Wait until it breaks', how: 'Every machine fails in service', fill: 'var(--bad-fill)' },
  { k: 'fixed', name: 'Replace on a schedule', how: 'Best fixed interval; 3 in 4 parts go early', fill: 'var(--warn-fill)' },
  { k: 'model', name: 'Borrowed Time', how: 'Replace when the model says so', fill: 'var(--accent-fill)', star: true },
  { k: 'oracle', name: 'Perfect hindsight', how: 'The floor: nothing can beat it', fill: 'var(--rule-strong)' },
]

const PRESETS: { name: string; note: string; cp: number; cu: number }[] = [
  { name: 'Food and drink plant', note: '6 hours down at $39k an hour', cp: 20000, cu: 250000 },
  { name: 'Average US manufacturer', note: '3 hours down at $400k an hour', cp: 30000, cu: 1200000 },
  { name: 'Car assembly line', note: '1 hour of a stopped line', cp: 40000, cu: 2300000 },
  { name: 'Light industry', note: '8 hours down at $10k an hour', cp: 10000, cu: 80000 },
]

const money = (v: number) => (Math.abs(v) >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : `$${Math.round(v / 1000).toLocaleString()}k`)
const per = (k: K) => ({ repairs: REPLAY[k][0] / REPLAY[k][2], breakdowns: REPLAY[k][1] / REPLAY[k][2] }) // per cycle

function model(cp: number, cu: number, fleet: number, cyc: number) {
  const cycles = fleet * cyc
  const rows = STRATS.map(s => {
    const r = per(s.k)
    const repairs = r.repairs * cycles, breakdowns = r.breakdowns * cycles
    return { ...s, repairs, breakdowns, perK: 1000 * (r.repairs * cp + r.breakdowns * cu), year: repairs * cp + breakdowns * cu }
  })
  const by = Object.fromEntries(rows.map(r => [r.k, r])) as Record<K, (typeof rows)[number]>
  const saving = by.fixed.year - by.model.year
  return { rows, by, saving, pct: Math.round((saving / by.fixed.year) * 100), live: false }
}

/** Ask the live API to re-run the full replay with these numbers (300 ms after the last change). */
function useLiveRoi(cp: number, cu: number, fleet: number, cyc: number) {
  const health = useApiHealth()
  const [roi, setRoi] = useState<Roi | null>(null)
  useEffect(() => {
    if (health !== 'live') return
    let current = true
    const t = window.setTimeout(() => {
      api<Roi>('/v1/roi', { method: 'POST', body: JSON.stringify({ c_planned: cp, c_failure: cu, fleet_size: fleet, cycles_per_year: cyc }) })
        .then(r => { if (current) setRoi(r) })
        .catch(() => { if (current) setRoi(null) })
    }, 300)
    return () => { current = false; window.clearTimeout(t) }
  }, [health, cp, cu, fleet, cyc])
  return roi
}

/** Use the API's re-run when there is one: its costs, and its failure rates to split each year's replacements into planned repairs and breakdowns. */
function withLive(m: ReturnType<typeof model>, roi: Roi | null, cycles: number) {
  if (!roi) return m
  const src: Record<K, Roi['model']> = { rtf: roi.run_to_failure, fixed: roi.best_fixed, model: roi.model, oracle: roi.oracle }
  // same number of replacements a year as the stored replay, split into planned and breakdowns by the API's failure rate
  const rows = m.rows.map(r => {
    const events = r.repairs + r.breakdowns, fr = src[r.k].failure_rate
    return { ...r, repairs: events * (1 - fr), breakdowns: events * fr, perK: src[r.k].cost_per_1k, year: (src[r.k].cost_per_1k * cycles) / 1000 }
  })
  const by = Object.fromEntries(rows.map(r => [r.k, r])) as typeof m.by
  const v = roi.annual.vs_best_fixed
  return { rows, by, saving: v.saving_per_year, pct: Math.round(v.saving_pct * 100), live: true }
}

export default function Money() {
  const [preset, setPreset] = useState(0)
  const [cp, setCp] = useState(20000)
  const [cu, setCu] = useState(250000)
  const [fleet, setFleet] = useState(100)
  const [cyc, setCyc] = useState(1000)
  const roi = useLiveRoi(cp, cu, fleet, cyc)
  const m = withLive(model(cp, cu, fleet, cyc), roi, fleet * cyc)

  const pickPreset = (i: number) => { setPreset(i); setCp(PRESETS[i].cp); setCu(PRESETS[i].cu) }
  const inputs = [
    { id: 'cp', label: 'Planned repair', help: 'Parts and labour when you schedule it', min: 5000, max: 100000, step: 1000, v: cp, set: (v: number) => { setCp(v); setPreset(-1) }, fmt: money(cp) },
    { id: 'cu', label: 'Surprise breakdown', help: 'Repair plus lost production', min: 50000, max: 2500000, step: 10000, v: cu, set: (v: number) => { setCu(v); setPreset(-1) }, fmt: money(cu) },
    { id: 'fleet', label: 'Machines monitored', help: 'Assets with sensors and the model', min: 10, max: 1000, step: 10, v: fleet, set: setFleet, fmt: fleet.toLocaleString() },
    { id: 'cyc', label: 'Cycles per machine a year', help: 'A cycle is one run, shift or flight', min: 100, max: 5000, step: 100, v: cyc, set: setCyc, fmt: cyc.toLocaleString() },
  ]

  return (
    <>
      <PageHero kicker="Savings · for plant managers and finance" title="Build your business case in a minute."
        intro="Pick the industry closest to yours, adjust four numbers, and get a yearly saving you can defend: every figure traces back to a replay of 249 engines the model had never seen."
        facts={[['44%', 'cheaper than a schedule'], ['42–46%', '90% confidence range'], ['249', 'engines replayed']]}
        visualTitle={`Your case · ${fleet.toLocaleString()} machines, ${cyc.toLocaleString()} cycles each`}
        visual={<HeroCase m={m} />}>
        <div className="mt-8 flex flex-wrap gap-3"><PrimaryButton href="#calc">Build my case</PrimaryButton></div>
      </PageHero>

      <Page>
        {/* ---------- CALCULATOR: inputs left, live result right ---------- */}
        <section id="calc" className="scroll-mt-20">
          <SectionHead kicker="Calculator" title="Your plant, your numbers." />
          <div className="mt-8 grid items-start gap-5 lg:grid-cols-[1fr_440px]">
            <div className="overflow-hidden rounded-xl" style={{ border: '1px solid var(--rule)', background: 'var(--surface)' }}>
              <fieldset className="m-0 border-0 p-5 sm:p-6" style={{ borderBottom: '1px solid var(--rule)' }}>
                <legend className="float-left mb-3 w-full p-0 text-[13px] font-medium" style={{ color: 'var(--muted)' }}>1 · Start from an industry</legend>
                <div className="clear-both grid gap-2 sm:grid-cols-2">
                  {PRESETS.map((p, i) => {
                    const on = preset === i
                    return (
                      <button key={p.name} type="button" aria-pressed={on} onClick={() => pickPreset(i)} className="cursor-pointer rounded-lg px-4 py-3 text-left transition-colors"
                        style={{ font: 'inherit', background: on ? 'var(--accent-soft)' : 'var(--surface-2)', color: 'var(--ink)', border: `1px solid ${on ? 'var(--accent-fill)' : 'var(--rule)'}` }}>
                        <span className="flex items-center justify-between gap-2"><span className="text-[14px] font-semibold">{p.name}</span><span className="mono text-[12px]" style={{ color: 'var(--muted)' }}>{money(p.cu)}</span></span>
                        <span className="mt-0.5 block text-[12px]" style={{ color: 'var(--muted)' }}>Breakdown: {p.note}</span>
                      </button>
                    )
                  })}
                </div>
              </fieldset>
              <div className="p-5 sm:p-6">
                <div className="mb-4 text-[13px] font-medium" style={{ color: 'var(--muted)' }}>2 · Adjust to your plant {preset < 0 && <span className="ml-2 rounded px-1.5 py-px text-[11px]" style={{ background: 'var(--surface-2)' }}>custom</span>}</div>
                <div className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                  {inputs.map(s => (
                    <div key={s.id}>
                      <label htmlFor={s.id} className="flex items-baseline justify-between gap-3"><span className="text-[14px] font-semibold">{s.label}</span><span className="mono text-[18px]" style={{ color: 'var(--accent)' }}>{s.fmt}</span></label>
                      <input id={s.id} className="knob" type="range" min={s.min} max={s.max} step={s.step} value={s.v} onChange={e => s.set(Number(e.target.value))} />
                      <div className="text-[12px]" style={{ color: 'var(--muted)' }}>{s.help}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* live result */}
            <aside aria-live="polite" className="overflow-hidden rounded-xl lg:sticky lg:top-20" style={{ border: '1px solid var(--rule-strong)', background: 'var(--surface)' }}>
              <div className="p-6" style={{ background: 'linear-gradient(160deg, color-mix(in srgb, var(--teal) 26%, var(--surface)), var(--surface) 70%)' }}>
                <div className="text-[13px] font-medium" style={{ color: 'var(--muted)' }}>Saved every year vs the best fixed schedule</div>
                <div className="mono mt-2 leading-none" style={{ color: 'var(--ink)' }}>
                  {m.saving >= 1e6
                    ? <Counter motionBlur={false} value={Math.round(m.saving / 1e5) / 10} decimals={1} prefix="$" suffix="M" fontSize={64} fontWeight={500} intro={false} duration={0.4} />
                    : <Counter motionBlur={false} value={Math.round(m.saving / 1000)} prefix="$" suffix="k" fontSize={64} fontWeight={500} intro={false} duration={0.4} />}
                </div>
                <div className="mt-2 text-[14px]"><span className="rounded px-1.5 py-0.5 font-semibold" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>{m.pct}% cheaper</span></div>
                <div className="mt-3 inline-flex items-center gap-1.5 text-[12px]" style={{ color: 'var(--muted)' }}>
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: m.live ? 'var(--good-fill)' : 'var(--rule-strong)' }} aria-hidden="true" />
                  {m.live ? 'Live: re-run on the API with your numbers' : 'From the stored replay counts'}
                </div>
              </div>
              <dl className="m-0 grid grid-cols-2" style={{ borderTop: '1px solid var(--rule)' }}>
                <Cell k="Over 5 years" v={money(m.saving * 5)} />
                <Cell k="Per machine a year" v={money(m.saving / fleet)} border />
                <Cell k="Repairs avoided a year" v={(Math.round(m.by.fixed.repairs) - Math.round(m.by.model.repairs)).toLocaleString()} top />
                <Cell k="Breakdowns a year" v={m.by.model.breakdowns.toFixed(1)} note={`schedule: ${m.by.fixed.breakdowns.toFixed(1)}`} border top />
              </dl>
              <div className="p-6" style={{ borderTop: '1px solid var(--rule)' }}>
                <div className="text-[12px] font-medium" style={{ color: 'var(--muted)' }}>Where it comes from</div>
                <p className="m-0 mt-1.5 text-[14px]">Parts are used until they are actually worn, so each one covers {Math.round((per('fixed').repairs / per('model').repairs - 1) * 100)}% more cycles than on a schedule. {m.by.fixed.breakdowns < 0.05 && m.by.model.breakdowns < 0.05 ? 'Neither strategy had a breakdown in the replay.' : `Breakdowns fall too, from ${m.by.fixed.breakdowns.toFixed(1)} to ${m.by.model.breakdowns.toFixed(1)} a year.`}</p>
              </div>
            </aside>
          </div>
        </section>

        {/* ---------- STRATEGY TABLE ---------- */}
        <section>
          <SectionHead kicker="Comparison" title="Four ways to run the same plant for a year." intro="Same machines, same costs. Only the replacement rule changes." />
          <div className="mt-8 overflow-x-auto rounded-xl" style={{ border: '1px solid var(--rule)', background: 'var(--surface)' }}>
            <table className="w-full border-collapse text-left text-[14px] sm:min-w-[760px]">
              <thead>
                <tr style={{ color: 'var(--muted)', borderBottom: '1px solid var(--rule)' }}>
                  <th scope="col" className="px-5 py-3 font-medium">Strategy</th>
                  <th scope="col" className="hidden px-4 py-3 text-right font-medium sm:table-cell">Planned repairs</th>
                  <th scope="col" className="hidden px-4 py-3 text-right font-medium sm:table-cell">Breakdowns</th>
                  <th scope="col" className="hidden w-[26%] px-4 py-3 font-medium md:table-cell"><span className="sr-only">Relative cost</span></th>
                  <th scope="col" className="px-5 py-3 text-right font-medium">Cost a year</th>
                </tr>
              </thead>
              <tbody>
                {m.rows.map(r => (
                  <tr key={r.k} style={{ borderBottom: '1px solid var(--rule)', background: r.star ? 'var(--accent-soft)' : undefined, boxShadow: r.star ? 'inset 3px 0 0 var(--accent-fill)' : undefined }}>
                    <th scope="row" className="px-5 py-3.5 font-normal">
                      <div className="flex items-center gap-2 font-semibold">{r.name}{r.star && <span className="rounded px-1.5 py-px text-[11px]" style={{ background: 'var(--accent-fill)', color: 'var(--ink)' }}>This app</span>}</div>
                      <div className="text-[12px]" style={{ color: 'var(--muted)' }}>{r.how}</div>
                    </th>
                    <td className="mono hidden px-4 py-3.5 text-right sm:table-cell">{Math.round(r.repairs).toLocaleString()}</td>
                    <td className="mono hidden px-4 py-3.5 text-right sm:table-cell">{r.breakdowns.toFixed(1)}</td>
                    <td className="hidden px-4 py-3.5 md:table-cell">
                      <div className="h-2.5 rounded-sm" style={{ background: 'var(--surface-2)' }}><div className="h-2.5 rounded-sm transition-[width] duration-500" style={{ width: `${Math.max(1.5, (r.year / m.by.rtf.year) * 100)}%`, background: r.fill }} /></div>
                    </td>
                    <td className="mono px-5 py-3.5 text-right text-[16px]">{money(r.year)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* ---------- SENSITIVITY ---------- */}
        <section>
          <SectionHead kicker="Sensitivity" title="What if your costs are different?" intro="Sixteen combinations of repair and breakdown cost, with your fleet size and usage. Darker means a bigger saving." />
          <Glass className="mt-8"><Sensitivity cp={cp} cu={cu} fleet={fleet} cyc={cyc} /></Glass>
        </section>

        {/* ---------- ASSUMPTIONS ---------- */}
        <section>
          <SectionHead kicker="Assumptions" title="What the numbers rest on." />
          <div className="mt-8"><Faq items={[
            ['Where do the repair and breakdown counts come from?', 'From replaying each strategy on 249 NASA test engines, each judged by a model trained without it. Borrowed Time and the best fixed schedule both had 248 planned repairs and 1 breakdown; the difference is how many flights each part covered before it was replaced.'],
            ['How sure is the 44%?', 'At $20k per planned repair and $250k per breakdown the measured saving is 44%, with a 90% confidence range of 42% to 46% from resampling engines. This page keeps the replayed counts fixed, so it can differ by a point from the full replay.'],
            ['Where do the industry costs come from?', 'Vendor-run downtime surveys (Siemens 2024, Fluke 2025, ABB 2025). They are useful starting points, not your plant: replace them with your own numbers.'],
            ['What is not included?', 'Sensor hardware, integration work, and staff time to run the system. A real business case nets those off, and the real test is a pilot on your own machines.'],
          ]} /></div>
        </section>

        <NextStep href="#/trust" label="Can you trust these numbers?" note="A saving only counts if the model keeps working after launch day." />
      </Page>
    </>
  )
}

function Cell({ k, v, note, border, top }: { k: string; v: string; note?: string; border?: boolean; top?: boolean }) {
  return (
    <div className="px-6 py-4" style={{ borderLeft: border ? '1px solid var(--rule)' : undefined, borderTop: top ? '1px solid var(--rule)' : undefined }}>
      <dt className="text-[12px]" style={{ color: 'var(--muted)' }}>{k}</dt>
      <dd className="mono m-0 mt-1 text-[20px]">{v}{note && <span className="mt-0.5 block text-[12px]" style={{ color: 'var(--muted)' }}>{note}</span>}</dd>
    </div>
  )
}

/** Hero card: the live case, mirrors the calculator below. */
function HeroCase({ m }: { m: ReturnType<typeof model> }) {
  const top = m.by.fixed.perK
  return (
    <div>
      <div className="text-[13px]" style={{ color: 'var(--muted)' }}>Saved every year vs the best fixed schedule</div>
      <div className="mono mt-1 text-[clamp(44px,5.4vw,66px)] font-medium leading-none" style={{ color: 'var(--accent)' }}>{money(m.saving)}</div>
      <div className="mt-6 text-[12px] font-medium" style={{ color: 'var(--muted)' }}>Cost per 1,000 cycles</div>
      <div className="mt-2 flex flex-col gap-3">
        {m.rows.filter(r => r.k !== 'rtf').map(r => (
          <div key={r.k} className="grid grid-cols-[1fr_64px] items-center gap-3">
            <div><div className="mb-1 text-[13px]">{r.name}</div><div className="h-2 rounded-sm" style={{ background: 'var(--surface-2)' }}><div className="h-2 rounded-sm transition-[width] duration-500" style={{ width: `${(r.perK / top) * 100}%`, background: r.fill }} /></div></div>
            <span className="mono text-right text-[14px]">{money(r.perK)}</span>
          </div>
        ))}
      </div>
      <p className="mb-0 mt-5 text-[12px]" style={{ color: 'var(--muted)' }}>Waiting until it breaks would cost {money(m.by.rtf.perK)} per 1,000 cycles. Change any number below and this card follows.</p>
    </div>
  )
}

/** Two-way sensitivity: yearly saving for a grid of repair and breakdown costs; the rest stays as set. */
function Sensitivity({ cp, cu, fleet, cyc }: { cp: number; cu: number; fleet: number; cyc: number }) {
  const CP = [10000, 20000, 40000, 80000]
  const CU = [80000, 250000, 1200000, 2300000]
  const grid = CP.map(r => CU.map(c => model(r, c, fleet, cyc).saving))
  const max = Math.max(...grid.flat())
  const near = (xs: number[], v: number) => xs.reduce((b, x, i) => (Math.abs(Math.log(x / v)) < Math.abs(Math.log(xs[b] / v)) ? i : b), 0)
  const ri = near(CP, cp), ci = near(CU, cu)
  return (
    <div>
      <p className="mb-3 mt-0 text-[12px]" style={{ color: 'var(--muted)' }}>Yearly saving vs the best fixed schedule, for {fleet.toLocaleString()} machines at {cyc.toLocaleString()} cycles each. Outlined: closest to your plant.<span className="sm:hidden"> Swipe the table sideways to see every column.</span></p>
      <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] border-separate text-[14px]" style={{ borderSpacing: 4 }}>
        <thead>
          <tr>
            <th scope="col" className="w-[150px] px-2 pb-1 text-left text-[12px] font-medium" style={{ color: 'var(--muted)' }}>Planned repair ↓<br />Breakdown →</th>
            {CU.map(c => <th key={c} scope="col" className="mono px-2 pb-1 text-right text-[13px] font-normal" style={{ color: 'var(--muted)' }}>{money(c)}</th>)}
          </tr>
        </thead>
        <tbody>
          {CP.map((r, i) => (
            <tr key={r}>
              <th scope="row" className="mono px-2 text-left text-[13px] font-normal" style={{ color: 'var(--muted)' }}>{money(r)}</th>
              {grid[i].map((v, j) => {
                const me = i === ri && j === ci
                return (
                  <td key={j} className="mono rounded-md px-3 py-3 text-right text-[15px]" style={{ background: `color-mix(in srgb, var(--teal) ${Math.round(12 + (v / max) * 60)}%, var(--surface))`, boxShadow: me ? 'inset 0 0 0 2px var(--ink)' : undefined }}>{money(v)}</td>
                )
              })}
            </tr>
          ))}
        </tbody>
        </table>
      </div>
      <p className="mb-0 mt-3 text-[13px]" style={{ color: 'var(--muted)' }}>Reading it: the saving grows mainly with the cost of a planned repair, because the model's advantage is using each part longer. Breakdown cost matters less here, since both strategies had just one breakdown in the replay.</p>
    </div>
  )
}