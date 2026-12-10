import { useEffect, useState, type ReactNode } from 'react'
import { Choice, Faq, GhostButton, NextStep, PageHero } from '../components/ui'

/*
 * Learn: the whole project, explained chapter by chapter. Every number here comes from the project's
 * own runs (docs/RESULTS.md); illustrations that are not data are labelled as such.
 */

const CHAPTERS: [string, string][] = [
  ['industry', 'The industry problem'],
  ['data', 'The data'],
  ['prep', 'Preparing the data'],
  ['model', 'Model design'],
  ['honest', 'Honest ranges'],
  ['results', 'How good is it?'],
  ['decision', 'From estimate to decision'],
  ['system', 'System architecture'],
  ['monitor', 'Keeping it working'],
  ['field', 'Taking it to a real plant'],
]

/* ---------- small building blocks ---------- */

function Chapter({ id, n, kicker, title, lead, children }: { id: string; n: number; kicker: string; title: string; lead: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 py-14 first:pt-0" style={{ borderBottom: '1px solid var(--rule)' }}>
      <div className="flex items-center gap-3 text-[13px] font-medium" style={{ color: 'var(--accent)' }}>
        <span className="mono grid h-7 w-7 place-items-center rounded-md text-[12px]" style={{ background: 'var(--accent-soft)' }}>{n}</span>{kicker}
      </div>
      <h2 className="mt-3 text-[clamp(26px,3vw,38px)]">{title}</h2>
      <p className="mb-0 mt-3 max-w-[720px] text-[17px]" style={{ color: 'var(--muted)' }}>{lead}</p>
      <div className="mt-8">{children}</div>
    </section>
  )
}

function Panel({ title, note, children, className = '' }: { title?: string; note?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <figure className={`m-0 rounded-xl p-5 sm:p-6 ${className}`} style={{ background: 'var(--surface)', border: '1px solid var(--rule)' }}>
      {title && <div className="text-[14px] font-semibold">{title}</div>}
      <div className={title ? 'mt-4' : ''}>{children}</div>
      {note && <figcaption className="mt-4 text-[12px]" style={{ color: 'var(--muted)' }}>{note}</figcaption>}
    </figure>
  )
}

function Stat({ v, k, tone }: { v: string; k: string; tone?: string }) {
  return (
    <div className="rounded-lg p-4" style={{ background: 'var(--surface-2)' }}>
      <div className="mono text-[26px] leading-none" style={{ color: tone ?? 'var(--ink)' }}>{v}</div>
      <div className="mt-2 text-[12px]" style={{ color: 'var(--muted)' }}>{k}</div>
    </div>
  )
}

function Takeaway({ children }: { children: ReactNode }) {
  return (
    <div className="mt-6 rounded-lg p-4 text-[15px]" style={{ background: 'var(--accent-soft)', boxShadow: 'inset 3px 0 0 var(--accent-fill)' }}>
      <span className="font-semibold" style={{ color: 'var(--accent)' }}>Takeaway · </span>{children}
    </div>
  )
}

/** Horizontal bars with labels and values; lower or higher is better is stated by the caller. */
function Bars({ rows, max, unit = '' }: { rows: { k: string; v: number; fill: string; note?: string; label?: string }[]; max: number; unit?: string }) {
  return (
    <div className="flex flex-col gap-3">
      {rows.map(r => (
        <div key={r.k} className="grid items-center gap-x-4 gap-y-1 sm:grid-cols-[170px_1fr_80px]">
          <div><div className="text-[13px] font-semibold">{r.k}</div>{r.note && <div className="text-[11px]" style={{ color: 'var(--muted)' }}>{r.note}</div>}</div>
          <div className="h-5 rounded-sm" style={{ background: 'var(--surface-2)' }}><div className="h-5 rounded-sm" style={{ width: `${Math.max(1.5, (r.v / max) * 100)}%`, background: r.fill }} /></div>
          <div className="mono text-right text-[14px]">{r.label ?? `${r.v.toLocaleString()}${unit}`}</div>
        </div>
      ))}
    </div>
  )
}

/* ---------- charts and diagrams ---------- */

/** The P–F curve: condition falls from the first detectable sign (P) to functional failure (F). Illustration, not data. */
function PFCurve() {
  const W = 640, H = 300, L = 60, R = 16, T = 34, B = 56
  const x = (t: number) => L + t * (W - L - R)
  const y = (c: number) => T + (1 - c) * (H - T - B)
  const cond = (t: number) => (t < 0.35 ? 1 : 1 - Math.pow((t - 0.35) / 0.6, 1.8))
  const pts = Array.from({ length: 61 }, (_, i) => i / 60 * 0.95).map(t => `${x(t).toFixed(1)},${y(Math.max(0, cond(t))).toFixed(1)}`).join(' ')
  const P = 0.42, A = 0.72, C = 0.84, F = 0.95
  const mark = (t: number, label: string, color: string, above = true, end = false) => (
    <g>
      <line x1={x(t)} x2={x(t)} y1={T} y2={H - B} stroke={color} strokeDasharray="4 4" strokeOpacity="0.8" />
      <circle cx={x(t)} cy={y(Math.max(0, cond(t)))} r="5" fill={color} stroke="var(--bg)" strokeWidth="2" />
      <text x={x(t) + (end ? -6 : 6)} y={above ? T - 12 : H - B - 10} textAnchor={end ? 'end' : 'start'} fontSize="17" fill={color}>{label}</text>
    </g>
  )
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="P–F curve: condition stays flat, starts to fall at the first detectable sign P, the alert fires later, the crew arrives before functional failure F.">
      <line x1={L} x2={W - R} y1={H - B} y2={H - B} stroke="var(--rule-strong)" />
      <line x1={L} x2={L} y1={T} y2={H - B} stroke="var(--rule-strong)" />
      <text x={L - 10} y={T + 6} textAnchor="end" fontSize="16" fill="var(--muted)">good</text>
      <text x={L - 10} y={H - B} textAnchor="end" fontSize="16" fill="var(--muted)">failed</text>
      <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth="2.5" />
      {mark(P, 'P · first sign of wear', 'var(--accent)', true, true)}
      {mark(A, 'Alert', 'var(--warn-fill)', false, true)}
      {mark(C, 'Crew arrives', 'var(--good)', true, true)}
      {mark(F, 'F · failure', 'var(--bad-fill)', false, true)}
      <line x1={x(P)} x2={x(F)} y1={H - B + 16} y2={H - B + 16} stroke="var(--ink)" strokeOpacity="0.5" />
      <text x={(x(P) + x(F)) / 2} y={H - B + 40} textAnchor="middle" fontSize="16" fill="var(--ink)">P–F interval: the window to act</text>
    </svg>
  )
}

/** The training target: true remaining life vs the same life capped at 125 flights. Exact by construction. */
function TargetChart() {
  const W = 560, H = 260, L = 50, R = 14, T = 16, B = 36, life = 260
  const x = (f: number) => L + (f / life) * (W - L - R)
  const y = (v: number) => T + (1 - v / 260) * (H - T - B)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label="True remaining life falls in a straight line from 260 to 0; the training target stays flat at 125 and then follows the same line down.">
      {[0, 125, 260].map(v => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--rule)" /><text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize="15" fill="var(--muted)">{v}</text></g>)}
      <line x1={x(0)} y1={y(260)} x2={x(life)} y2={y(0)} stroke="var(--muted)" strokeWidth="2" strokeDasharray="5 5" />
      <polyline points={`${x(0)},${y(125)} ${x(life - 125)},${y(125)} ${x(life)},${y(0)}`} fill="none" stroke="var(--accent)" strokeWidth="3" />
      <text x={x(6)} y={y(125) + 24} fontSize="17" fill="var(--accent)">Training target: capped at 125</text>
      <text x={x(95)} y={y(215)} fontSize="17" fill="var(--muted)">True flights left</text>
      <text x={W - R} y={H - 8} textAnchor="end" fontSize="15" fill="var(--muted)">flights flown →</text>
    </svg>
  )
}

/** One input sample: the last 50 flights of every channel, padded on the left when an engine is young. */
function WindowDiagram() {
  const cols = 50, rows = 8
  return (
    <div>
      <div className="flex gap-3">
        <div className="flex flex-col justify-between py-1 text-[11px]" style={{ color: 'var(--muted)' }}>{['sensor', '…', '…', '…', '…', '…', '…', 'setting'].map((t, i) => <span key={i} className="h-3 leading-3">{t}</span>)}</div>
        <div className="grid flex-1 gap-[2px]" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }} aria-hidden="true">
          {Array.from({ length: rows * cols }, (_, i) => {
            const c = i % cols, r = Math.floor(i / cols)
            const pad = c < 8
            const v = 0.35 + 0.5 * (c / cols) * ((r % 3) / 2 + 0.3) + 0.1 * Math.sin(c * 1.3 + r)
            return <span key={i} className="h-3 rounded-[1px]" style={{ background: pad ? 'var(--surface-2)' : `color-mix(in srgb, var(--teal) ${Math.round(Math.min(1, v) * 100)}%, var(--surface-2))` }} />
          })}
        </div>
      </div>
      <div className="mt-2 flex justify-between pl-12 text-[11px]" style={{ color: 'var(--muted)' }}><span>50 flights ago · padding when young</span><span>latest flight →</span></div>
    </div>
  )
}

/** The model, as a flow of boxes. */
function ModelDiagram() {
  const box = (t: string, s: string, tone = 'var(--surface-2)') => (
    <div className="rounded-lg px-4 py-3 text-center" style={{ background: tone, border: '1px solid var(--rule-strong)' }}>
      <div className="text-[14px] font-semibold">{t}</div><div className="mt-0.5 text-[12px]" style={{ color: 'var(--muted)' }}>{s}</div>
    </div>
  )
  const arrow = <div className="text-center text-[16px] leading-none" style={{ color: 'var(--accent)' }} aria-hidden="true">↓</div>
  return (
    <div className="mx-auto flex max-w-[560px] flex-col gap-2">
      {box('Input window', '50 flights × every sensor and setting')}
      {arrow}
      <div className="rounded-lg p-3" style={{ border: '1px dashed var(--rule-strong)' }}>
        <div className="mb-2 text-center text-[12px]" style={{ color: 'var(--muted)' }}>Dilated convolution stack · each layer looks further back</div>
        <div className="flex items-end justify-center gap-1.5" aria-hidden="true">
          {[1, 2, 4, 8].map(d => (
            <div key={d} className="flex flex-col items-center gap-1">
              <div className="flex gap-[3px]">{Array.from({ length: 3 }, (_, i) => <span key={i} className="h-5 w-1.5 rounded-sm" style={{ background: 'var(--teal)', marginRight: i < 2 ? d * 2 : 0 }} />)}</div>
              <span className="mono text-[10px]" style={{ color: 'var(--muted)' }}>gap {d}</span>
            </div>
          ))}
        </div>
        <div className="mt-2 text-center text-[12px]" style={{ color: 'var(--muted)' }}>Group normalisation keeps training stable with small batches</div>
      </div>
      {arrow}
      <div className="grid grid-cols-2 gap-2">
        {box('Range head', 'low, middle and high estimate, kept in order', 'var(--accent-soft)')}
        {box('Risk head', 'chance it fails within 30 flights')}
      </div>
      {arrow}
      {box('× 5 models, averaged', 'each trained without one fifth of the engines')}
      {arrow}
      {box('Calibration', 'stretch the range until it keeps its 80% promise', 'var(--accent-soft)')}
    </div>
  )
}

/** Pinball (quantile) loss: missing on one side costs more than the other. Exact maths. */
function PinballChart() {
  const [q, setQ] = useState(0.1)
  const W = 520, H = 220, L = 30, R = 20, T = 16, B = 30
  const x = (e: number) => L + ((e + 10) / 20) * (W - L - R)
  const y = (v: number) => H - B - (v / 9) * (H - T - B)
  const loss = (e: number) => (e >= 0 ? q * e : (q - 1) * e) // e = truth − estimate
  const pts = Array.from({ length: 41 }, (_, i) => -10 + i / 2).map(e => `${x(e).toFixed(1)},${y(loss(e)).toFixed(1)}`).join(' ')
  return (
    <div>
      <Choice label="Which estimate" value={q} onPick={setQ} options={[[0.1, 'Low estimate (10%)'], [0.5, 'Middle (50%)'], [0.9, 'High estimate (90%)']]} />
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-4 block h-auto w-full" role="img" aria-label={`Pinball loss for the ${q * 100}% estimate: guessing above the truth costs ${(1 - q).toFixed(1)} per flight, below costs ${q.toFixed(1)}.`}>
        <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="var(--rule-strong)" />
        <line x1={x(0)} x2={x(0)} y1={T} y2={y(0)} stroke="var(--rule)" />
        <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth="3" />
        <text x={x(-9.5)} y={T + 12} fontSize="12" fill="var(--muted)">estimate too high</text>
        <text x={x(9.5)} y={T + 12} textAnchor="end" fontSize="12" fill="var(--muted)">estimate too low</text>
        <text x={x(0)} y={H - 10} textAnchor="middle" fontSize="12" fill="var(--muted)">truth</text>
      </svg>
      <p className="mb-0 mt-2 text-[13px]" style={{ color: 'var(--muted)' }}>
        {q === 0.5 ? 'The middle estimate is punished equally on both sides, so it lands on the median.' : q < 0.5 ? 'Guessing too high costs 9× more than too low, so this estimate learns to sit low: below the truth about 90% of the time.' : 'Guessing too low costs 9× more than too high, so this estimate learns to sit high: above the truth about 90% of the time.'}
      </p>
    </div>
  )
}

/** Coverage near end of life: one global correction vs one per life stage. */
function CoverageChart() {
  const rows = [{ k: 'One global correction', v: 65, fill: 'var(--warn-fill)' }, { k: 'One per life stage (Mondrian)', v: 81, fill: 'var(--accent-fill)' }]
  return (
    <div className="flex flex-col gap-4">
      {rows.map(r => (
        <div key={r.k}>
          <div className="flex justify-between text-[13px]"><span className="font-semibold">{r.k}</span><span className="mono">{r.v}%</span></div>
          <div className="relative mt-1.5 h-5 rounded-sm" style={{ background: 'var(--surface-2)' }}>
            <div className="h-5 rounded-sm" style={{ width: `${r.v}%`, background: r.fill }} />
            <div className="absolute -top-1.5 h-8 w-[2px]" style={{ left: '80%', background: 'var(--ink)' }} />
          </div>
        </div>
      ))}
      <div className="text-[12px]" style={{ color: 'var(--muted)' }}>Share of engines whose true life fell inside the 80% range, for engines with 30 or fewer flights left. White mark: the 80% promise.</div>
    </div>
  )
}

/** Toy: how wide should a range be? Errors are a bell curve with a typical miss of 10 flights. */
function RangeToy() {
  const [w, setW] = useState(8)
  const erf = (x: number) => { const a = 1 / (1 + 0.3275911 * Math.abs(x)); const v = 1 - (((((1.061405429 * a - 1.453152027) * a) + 1.421413741) * a - 0.284496736) * a + 0.254829592) * a * Math.exp(-x * x); return x >= 0 ? v : -v }
  const cov = erf(w / (10 * Math.SQRT2))
  const tone = cov < 0.75 ? 'var(--bad-fill)' : cov > 0.9 ? 'var(--warn-fill)' : 'var(--good-fill)'
  return (
    <div>
      <label htmlFor="w" className="flex justify-between text-[14px] font-semibold"><span>Estimate ± {w} flights</span><span className="mono" style={{ color: 'var(--accent)' }}>right {Math.round(cov * 100)}% of the time</span></label>
      <input id="w" className="knob" type="range" min={2} max={25} value={w} onChange={e => setW(Number(e.target.value))} />
      <div className="h-2.5 rounded-sm" style={{ background: 'var(--surface-2)' }}><div className="h-2.5 rounded-sm transition-[width] duration-200" style={{ width: `${cov * 100}%`, background: tone }} /></div>
      <p className="mb-0 mt-2 text-[13px]" aria-live="polite">{cov < 0.75 ? 'Too narrow: confident, but wrong too often. The dangerous kind of wrong.' : cov > 0.9 ? 'Very safe, but too wide to plan with.' : 'About right: honest, and still narrow enough to plan with.'}</p>
      <p className="mb-0 mt-1 text-[11px]" style={{ color: 'var(--muted)' }}>Toy example: errors follow a bell curve with a typical miss of 10 flights.</p>
    </div>
  )
}

/** Toy: how many readings in a row before calling a crew? */
function DebounceToy() {
  const [k, setK] = useState(3)
  const PATTERN = [0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1]
  let run = 0, fire = -1
  PATTERN.forEach((v, j) => { run = v ? run + 1 : 0; if (fire < 0 && run >= k) fire = j })
  const note = k === 1 ? 'Fires at reading 3 on a single noisy spike: a wasted trip.' : k === 2 ? 'Fires at reading 8. Two odd readings in a row can still happen.' : k === 3 ? 'Waits for lasting wear and fires at reading 12. This is what the app uses.' : 'Never fires in these 12 readings: safe from noise, but too late.'
  return (
    <div>
      <Choice label="Readings in a row" value={k} onPick={setK} options={[[1, '1 in a row'], [2, '2'], [3, '3'], [4, '4']]} />
      <div className="mt-4 grid grid-cols-12 gap-1" aria-hidden="true">
        {PATTERN.map((v, j) => <div key={j} className="flex aspect-square items-center justify-center rounded-md text-[8px] font-bold" style={{ background: v ? 'var(--bad-fill)' : 'var(--surface-2)', color: 'var(--bg)', boxShadow: j === fire ? '0 0 0 2px var(--ink)' : undefined }}>{j === fire ? 'CREW' : ''}</div>)}
      </div>
      <p className="mb-0 mt-3 text-[13px]" aria-live="polite">{note}</p>
      <p className="mb-0 mt-1 text-[11px]" style={{ color: 'var(--muted)' }}>Orange: the low end of the range is under 25 flights on that reading.</p>
    </div>
  )
}

/** Toy: five groups of engines, each tested by a model that never saw it. */
function FoldToy() {
  const [fold, setFold] = useState(0)
  return (
    <div>
      <Choice label="Test group" value={fold} onPick={setFold} options={[0, 1, 2, 3, 4].map(f => [f, `Group ${f + 1}`] as [number, string])} />
      <div className="mt-4 grid grid-cols-[repeat(25,1fr)] gap-[3px]" aria-hidden="true">
        {Array.from({ length: 125 }, (_, j) => <div key={j} className="aspect-square rounded-[2px] transition-colors" style={{ background: (j * 37) % 5 === fold ? 'var(--accent-fill)' : 'var(--surface-2)' }} />)}
      </div>
      <p className="mb-0 mt-3 text-[12px]" style={{ color: 'var(--muted)' }}>Blue: engines this model is graded on and never saw. Grey: engines it learned from. Half of the 249 shown.</p>
    </div>
  )
}

/* ---------- page ---------- */

export default function Learn() {
  const [active, setActive] = useState(CHAPTERS[0][0])
  useEffect(() => {
    const io = new IntersectionObserver(entries => {
      const hit = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
      if (hit) setActive(hit.target.id)
    }, { rootMargin: '-30% 0px -60% 0px' })
    CHAPTERS.forEach(([id]) => { const el = document.getElementById(id); if (el) io.observe(el) })
    return () => io.disconnect()
  }, [])
  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <>
      <PageHero kicker="Learn · the project, explained end to end" title="How a model becomes a maintenance decision."
        intro="Ten short chapters, from the problem a plant actually has to the system that runs every day. Each one has the real numbers from this project and a chart or diagram you can read in under a minute."
        facts={[['10', 'chapters'], ['249', 'engines tested'], ['~15 min', 'to read it all']]}
        visualTitle="The project on one page"
        visual={<HeroMap onGo={go} />}>
        <div className="mt-8 flex flex-wrap gap-3">
          <button type="button" onClick={() => go('industry')} className="inline-flex min-h-[44px] cursor-pointer items-center rounded-md px-5 text-[15px] font-semibold" style={{ background: 'var(--ink)', color: 'var(--bg)', border: 0 }}>Start reading</button>
          <GhostButton href="#/control">See it running</GhostButton>
        </div>
      </PageHero>

      <div className="mx-auto max-w-[1280px] px-5 pb-24 pt-14 sm:px-8 lg:grid lg:grid-cols-[220px_1fr] lg:gap-14">
        {/* chapter rail */}
        <nav aria-label="Chapters" className="mb-10 lg:mb-0">
          <div className="lg:sticky lg:top-24">
            <div className="mb-3 text-[12px] font-medium" style={{ color: 'var(--muted)' }}>Chapters</div>
            <ol className="m-0 flex list-none gap-1 overflow-x-auto p-0 lg:flex-col lg:overflow-visible">
              {CHAPTERS.map(([id, t], i) => {
                const on = active === id
                return (
                  <li key={id} className="shrink-0">
                    <button type="button" onClick={() => go(id)} aria-current={on ? 'true' : undefined} className="flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-[13px] transition-colors"
                      style={{ background: on ? 'var(--surface-2)' : 'transparent', color: on ? 'var(--ink)' : 'var(--muted)', border: 0, font: 'inherit', boxShadow: on ? 'inset 2px 0 0 var(--accent-fill)' : undefined }}>
                      <span className="mono w-4 text-[11px]" style={{ color: on ? 'var(--accent)' : 'var(--muted)' }}>{i + 1}</span>{t}
                    </button>
                  </li>
                )
              })}
            </ol>
          </div>
        </nav>

        <article className="min-w-0">
          {/* 1 */}
          <Chapter id="industry" n={1} kicker="The industry problem" title="Every plant chooses when to fix things."
            lead="Maintenance teams have four basic strategies. Most plants mix the first two; this project is about moving to the fourth, where each machine gets its own date from its own sensor data.">
            <div className="grid gap-2 sm:grid-cols-4">
              {[
                ['Reactive', 'Fix it when it breaks', 'Cheap until it isn’t: every failure is a surprise and a stopped line.', false],
                ['Preventive', 'Fix it on a calendar', 'Breakdowns are rare, but most parts go while they still have life.', false],
                ['Condition-based', 'Fix it when a reading crosses a limit', 'Better, but a single threshold ignores trends and noise.', false],
                ['Predictive', 'Fix it when the model says so', 'Estimate life left, with honest doubt, and act at the cheapest moment.', true],
              ].map(([t, s, d, on]) => (
                <div key={t as string} className="rounded-lg p-4" style={{ background: on ? 'var(--accent-soft)' : 'var(--surface)', border: `1px solid ${on ? 'var(--accent-fill)' : 'var(--rule)'}` }}>
                  <div className="text-[15px] font-semibold">{t}</div>
                  <div className="mt-0.5 text-[12px]" style={{ color: 'var(--accent)' }}>{s}</div>
                  <p className="mb-0 mt-2 text-[13px]" style={{ color: 'var(--muted)' }}>{d}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
              <Panel title="The P–F curve, the reliability engineer's map" note="Condition (up) over time in service (right). Illustration of a standard reliability concept, not project data.">
                <PFCurve />
              </Panel>
              <div className="flex flex-col gap-3">
                <Stat v="$20k" k="a planned repair (illustrative price used throughout)" />
                <Stat v="$250k" k="a surprise breakdown: repair plus lost production" tone="var(--bad)" />
                <Stat v="12.5×" k="how much worse a breakdown is than a planned repair" tone="var(--warn)" />
                <Stat v="15 flights" k="for a crew and parts to arrive after an alert" />
              </div>
            </div>
            <Takeaway>Value comes from acting inside the P–F interval with enough lead time for a crew, and the cost gap between planned and unplanned work is what pays for the model.</Takeaway>
          </Chapter>

          {/* 2 */}
          <Chapter id="data" n={2} kicker="The data" title="NASA's simulated jet engines, run until they fail."
            lead="C-MAPSS (Commercial Modular Aero-Propulsion System Simulation) is the standard public benchmark for remaining-useful-life models. Each engine starts healthy with unknown wear, flies until a fault grows to failure, and reports sensors after every flight.">
            <div className="overflow-x-auto rounded-xl" style={{ border: '1px solid var(--rule)', background: 'var(--surface)' }}>
            <table className="w-full min-w-[640px] border-collapse text-left text-[14px]">
                <thead><tr style={{ color: 'var(--muted)', borderBottom: '1px solid var(--rule)' }}><th scope="col" className="px-5 py-3 font-medium">Subset</th><th scope="col" className="px-4 py-3 text-right font-medium">Training engines</th><th scope="col" className="px-4 py-3 text-right font-medium">Test engines</th><th scope="col" className="px-4 py-3 text-right font-medium">Operating conditions</th><th scope="col" className="px-5 py-3 text-right font-medium">Fault types</th></tr></thead>
                <tbody>
                  <tr style={{ borderBottom: '1px solid var(--rule)' }}><th scope="row" className="px-5 py-3 font-semibold">FD001 · the easy one</th><td className="mono px-4 py-3 text-right">100</td><td className="mono px-4 py-3 text-right">100</td><td className="mono px-4 py-3 text-right">1</td><td className="mono px-5 py-3 text-right">1</td></tr>
                  <tr style={{ background: 'var(--accent-soft)' }}><th scope="row" className="px-5 py-3 font-semibold">FD004 · the hard one, used for results</th><td className="mono px-4 py-3 text-right">249</td><td className="mono px-4 py-3 text-right">248</td><td className="mono px-4 py-3 text-right">6</td><td className="mono px-5 py-3 text-right">2</td></tr>
                </tbody>
              </table>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <Stat v="21" k="sensors per flight: temperatures, pressures, speeds, flows" />
              <Stat v="3" k="operating settings: altitude, speed and throttle" />
              <Stat v="1 row" k="per engine per flight; a flight is one cycle" />
            </div>
            <Takeaway>FD004 mixes six flight conditions and two fault types, much closer to a real fleet. Every headline result in this app is on FD004.</Takeaway>
          </Chapter>

          {/* 3 */}
          <Chapter id="prep" n={3} kicker="Preparing the data" title="Four decisions that matter more than the model."
            lead="Most of the accuracy is won or lost before training starts. These are the four preparation steps, and why each one is there.">
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ['Split by engine, never by row', 'Rows from one engine are near-copies of each other. Splitting rows at random lets the model peek at the answer; splitting whole engines is the honest test.'],
                ['Normalise per operating condition', 'Sensor values swing with altitude and throttle. The six flight conditions are found by clustering the settings, and each sensor is scaled within its condition, so wear shows instead of weather.'],
                ['Read a window of 50 flights', 'One reading is noisy; a trend is not. Each sample is the last 50 flights, padded on the left for young engines.'],
                ['Cap the target at 125', 'Early in life nothing in the data says “180 flights left” versus “220”. Capping the target at 125 stops the model chasing what it cannot see.'],
              ].map(([t, d]) => (
                <div key={t} className="rounded-lg p-4" style={{ background: 'var(--surface)', border: '1px solid var(--rule)' }}>
                  <div className="text-[15px] font-semibold">{t}</div>
                  <p className="mb-0 mt-1.5 text-[14px]" style={{ color: 'var(--muted)' }}>{d}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <Panel title="One input sample" note="Shape of one sample; colours illustrate rising wear.">
                <WindowDiagram />
              </Panel>
              <Panel title="What the model is asked to predict" note="Exact by construction for an engine that fails at flight 260.">
                <TargetChart />
              </Panel>
            </div>
          </Chapter>

          {/* 4 */}
          <Chapter id="model" n={4} kicker="Model design" title="A small convolutional network that outputs a range."
            lead="A dilated 1D convolutional neural network (CNN) reads the 50-flight window. Dilation means each layer skips further back in time, so a few layers can see the whole window without many parameters.">
            <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
              <Panel title="RULNet, top to bottom" note="Layer gaps drawn for illustration.">
                <ModelDiagram />
              </Panel>
              <div className="flex flex-col gap-4">
                <Panel title="How a network learns a low and a high estimate" note="Pinball loss, the standard loss for quantile estimates. Exact maths.">
                  <PinballChart />
                </Panel>
                <div className="grid grid-cols-2 gap-3">
                  <Stat v="5" k="models, one per group of engines, averaged" />
                  <Stat v="3 seeds" k="per design choice in the ablation study" />
                </div>
              </div>
            </div>
            <div className="mt-4 rounded-lg p-4 text-[14px]" style={{ background: 'var(--surface)', border: '1px solid var(--rule)' }}>
              <span className="font-semibold">Training recipe · </span><span style={{ color: 'var(--muted)' }}>pinball loss for the three estimates plus a yes/no loss for the risk head; a one-cycle learning-rate schedule; early stopping on engines held out from training. The low, middle and high outputs are built so they can never cross. Exported to ONNX (Open Neural Network Exchange) and checked to match PyTorch within 0.0001.</span>
            </div>
            <Takeaway>Design choices were kept only if they helped across three random seeds. A gradient-boosting baseline was trained alongside, so every gain is measured against a strong simple model.</Takeaway>
          </Chapter>

          {/* 5 */}
          <Chapter id="honest" n={5} kicker="Honest ranges" title="A range is only useful if its promise holds."
            lead="The network's raw range is a starting point. Conformal calibration measures how often it misses on engines held aside, then stretches it just enough to keep an 80% promise. Doing this separately for each stage of life is what made it hold near the end.">
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="Coverage in the last 30 flights" note="From the cross-fitted run on FD004 (249 engines).">
                <CoverageChart />
              </Panel>
              <Panel title="Try it: how wide should a range be?">
                <RangeToy />
              </Panel>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-4">
              {['≤ 30 flights', '30–60', '60–90', '> 90'].map((b, i) => <Stat key={b} v={b} k={['calibrated on its own', 'calibrated on its own', 'calibrated on its own · weakest at ~65%', 'calibrated on its own'][i]} tone={i === 2 ? 'var(--warn)' : undefined} />)}
            </div>
            <Takeaway>Overall coverage can look fine while the last stretch of life, the only part a planner acts on, is badly under-covered. Check coverage where decisions happen.</Takeaway>
          </Chapter>

          {/* 6 */}
          <Chapter id="results" n={6} kicker="How good is it?" title="Accuracy, tested fairly."
            lead="Every engine was graded by a model that never saw it, using five-fold cross-fitting. Lower is better on all three measures; the NASA score punishes late estimates more than early ones, because late is what breaks engines.">
            <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
              <Panel title="5-model ensemble vs gradient boosting (FD004 test set)" note="RMSE: root mean squared error, in flights.">
                <div className="flex flex-col gap-6">
                  <div><div className="mb-2 text-[12px]" style={{ color: 'var(--muted)' }}>NASA score (lower is better)</div><Bars max={4262} rows={[{ k: 'Gradient boosting', v: 4262, fill: 'var(--rule-strong)' }, { k: 'This model', v: 3407, fill: 'var(--accent-fill)' }]} /></div>
                  <div><div className="mb-2 text-[12px]" style={{ color: 'var(--muted)' }}>RMSE, raw target (lower is better)</div><Bars max={25.7} rows={[{ k: 'Gradient boosting', v: 25.7, fill: 'var(--rule-strong)' }, { k: 'This model', v: 23.9, fill: 'var(--accent-fill)' }]} /></div>
                  <div><div className="mb-2 text-[12px]" style={{ color: 'var(--muted)' }}>RMSE, capped at 125 (lower is better)</div><Bars max={13.5} rows={[{ k: 'Gradient boosting', v: 13.5, fill: 'var(--rule-strong)' }, { k: 'This model', v: 13.4, fill: 'var(--accent-fill)' }]} /></div>
                </div>
              </Panel>
              <div className="flex flex-col gap-4">
                <Panel title="Try it: fair testing with five groups"><FoldToy /></Panel>
                <div className="grid grid-cols-2 gap-3">
                  <Stat v="−20%" k="NASA score vs gradient boosting" tone="var(--accent)" />
                  <Stat v="6 flights" k="average miss once failure was known" />
                </div>
              </div>
            </div>
            <Takeaway>On capped RMSE the two models are almost tied; the network wins clearly on the measure that punishes late estimates. On the easy FD001 subset, gradient boosting actually won, and that is reported too.</Takeaway>
          </Chapter>

          {/* 7 */}
          <Chapter id="decision" n={7} kicker="From estimate to decision" title="The alert rule is tuned on dollars."
            lead="An estimate is not a decision. The rule is: book a crew when the low end of the range drops below 25 flights on three readings in a row. The 25 came from searching for the lowest total cost on held-out engines, then moving 5 flights back from the cliff for safety.">
            <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
              <Panel title="Cost per 1,000 flights, the same 249 engines" note="$20k per planned repair, $250k per breakdown. 90% confidence on the 44%: 42% to 46%.">
                <Bars max={1016} rows={[
                  { k: 'Wait until it breaks', v: 1016, fill: 'var(--bad-fill)', label: '$1,016k', note: '249 of 249 fail' },
                  { k: 'Fixed schedule', v: 164, fill: 'var(--warn-fill)', label: '$164k', note: '75% replaced early' },
                  { k: 'Borrowed Time', v: 91, fill: 'var(--accent-fill)', label: '$91k', note: '2.4% replaced early' },
                  { k: 'Perfect hindsight', v: 82, fill: 'var(--rule-strong)', label: '$82k', note: 'the floor' },
                ]} />
              </Panel>
              <Panel title="Try it: readings in a row"><DebounceToy /></Panel>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-4">
              <Stat v="44%" k="cheaper than the best fixed schedule" tone="var(--accent)" />
              <Stat v="1 / 249" k="breakdowns in service" />
              <Stat v="24–39" k="flights of warning in a 5-engine replay" />
              <Stat v="0" k="false alarms in that replay" />
            </div>
            <Takeaway>Judge the model by the decision it drives. A slightly better error score is worth little if the alert rule around it is poorly tuned.</Takeaway>
          </Chapter>

          {/* 8 */}
          <Chapter id="system" n={8} kicker="System architecture" title="From sensor reading to screen in under 6 milliseconds."
            lead="The trained models run inside a small web service. One reading travels left to right; storage and monitoring run alongside every request.">
            <div className="flex flex-col items-stretch gap-2 lg:flex-row lg:items-center">
              {[
                ['Sensors in', 'one reading per flight'],
                ['Web API', 'FastAPI · keys · input checks'],
                ['5 models', 'ONNX Runtime'],
                ['Calibration', '80% range'],
                ['Alert rule', '25 flights · 3 in a row'],
                ['Screens', 'React app'],
              ].map(([t, s], i, a) => (
                <div key={t} className="flex flex-col items-stretch gap-2 lg:flex-1 lg:flex-row lg:items-center">
                  <div className="flex-1 rounded-lg px-3 py-3 text-center" style={{ background: i === 2 ? 'var(--accent-soft)' : 'var(--surface)', border: '1px solid var(--rule-strong)' }}>
                    <div className="text-[14px] font-semibold">{t}</div><div className="mt-0.5 text-[11px]" style={{ color: 'var(--muted)' }}>{s}</div>
                  </div>
                  {i < a.length - 1 && <span className="text-center text-[14px] lg:hidden" style={{ color: 'var(--accent)' }} aria-hidden="true">↓</span>}
                  {i < a.length - 1 && <span className="hidden text-[14px] lg:block" style={{ color: 'var(--accent)' }} aria-hidden="true">→</span>}
                </div>
              ))}
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <div className="rounded-lg px-4 py-3 text-[13px]" style={{ border: '1px dashed var(--rule-strong)' }}><b>Memory</b> <span style={{ color: 'var(--muted)' }}>· SQLite event log. Every reading, outcome and setting is replayed in order on restart, so history never changes.</span></div>
              <div className="rounded-lg px-4 py-3 text-[13px]" style={{ border: '1px dashed var(--rule-strong)' }}><b>Monitoring</b> <span style={{ color: 'var(--muted)' }}>· Prometheus metrics and drift checks on every sensor.</span></div>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-4">
              <Stat v="4.4 ms" k="typical response (p50)" tone="var(--accent)" />
              <Stat v="5.7 ms" k="slow response (p95)" />
              <Stat v="216/s" k="readings per second" />
              <Stat v="172 MB" k="memory, no PyTorch needed" />
            </div>
            <Takeaway>Export the model to a light runtime and test that it matches the original: production stays small, fast and cheap to host.</Takeaway>
          </Chapter>

          {/* 9 */}
          <Chapter id="monitor" n={9} kicker="Keeping it working" title="Models break quietly. Make the breakage loud."
            lead="After launch, sensors get swapped and recalibrated, and machines change. The service compares each new machine's first 30 flights with how healthy engines looked in training, using the population stability index (PSI) per sensor.">
            <div className="grid gap-4 lg:grid-cols-2">
              <Panel title="False alarms on healthy fleets" note="Alarm levels measured from 300 simulated healthy fleets, instead of the textbook rule of thumb, which fired on healthy data.">
                <Bars max={10} unit="%" rows={[{ k: '20-engine fleet', v: 5, fill: 'var(--warn-fill)' }, { k: '50-engine fleet', v: 0, fill: 'var(--good-fill)', label: '0%' }]} />
              </Panel>
              <Panel title="Faults caught">
                <div className="grid grid-cols-5 gap-2" aria-label="5 out of 5 sensor faults caught">
                  {Array.from({ length: 5 }, (_, i) => <div key={i} className="grid aspect-square place-items-center rounded-lg text-[20px]" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }} aria-hidden="true">✓</div>)}
                </div>
                <p className="mb-0 mt-3 text-[13px]" style={{ color: 'var(--muted)' }}>A 1-standard-deviation offset on each of 5 tested sensors was caught and the right sensor named, every time.</p>
              </Panel>
            </div>
            <div className="mt-4 rounded-lg p-4 text-[14px]" style={{ background: 'var(--surface)', border: '1px solid var(--rule)' }}>
              <span className="font-semibold">Retraining is requested when · </span><span style={{ color: 'var(--muted)' }}>the drift alarm stays on for 10 minutes, ranges catch the truth less than 70% of the time, or average error grows 25% above its tested level.</span>
            </div>
          </Chapter>

          {/* 10 */}
          <Chapter id="field" n={10} kicker="Taking it to a real plant" title="What changes outside a benchmark."
            lead="Simulated data is clean in ways real plants are not. These are the gaps a Forward Deployed Engineer plans for before promising a number.">
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                ['Censored histories', 'Most real machines are repaired before they fail, so true failure times are rarely seen. The data-readiness script measures how much of a dataset is censored before any modelling.'],
                ['Maintenance logs', 'Repairs reset the clock. Readings must be joined to work orders, or the model learns from engines that were quietly fixed.'],
                ['Your costs', 'The 44% uses illustrative prices. The calculator on the Savings screen re-runs the business case with a plant’s own numbers.'],
              ].map(([t, d]) => (
                <div key={t} className="rounded-lg p-4" style={{ background: 'var(--surface)', border: '1px solid var(--rule)' }}>
                  <div className="text-[15px] font-semibold">{t}</div>
                  <p className="mb-0 mt-1.5 text-[14px]" style={{ color: 'var(--muted)' }}>{d}</p>
                </div>
              ))}
            </div>
            <Panel title="A pilot plan" className="mt-4">
              <ol className="m-0 grid list-none gap-3 p-0 sm:grid-cols-3">
                {[['Weeks 1–2', 'Data readiness and sensor mapping'], ['Weeks 3–6', 'Shadow mode: alerts logged, not acted on'], ['Then', 'Act on a subset of machines, with success measured against a target agreed up front']].map(([w, d]) => (
                  <li key={w} className="rounded-lg p-4" style={{ background: 'var(--surface-2)' }}><div className="mono text-[13px]" style={{ color: 'var(--accent)' }}>{w}</div><div className="mt-1 text-[14px]">{d}</div></li>
                ))}
              </ol>
            </Panel>
          </Chapter>

          {/* glossary */}
          <section className="pt-14">
            <h2 className="text-[clamp(24px,2.6vw,32px)]">Glossary</h2>
            <div className="mt-6"><Faq items={[
              ['Remaining useful life (RUL)', 'How many cycles a machine has left before it fails. Here, a cycle is one flight.'],
              ['Quantile', 'A value the truth falls below a set share of the time. The 10% quantile is a low estimate; the 90% quantile a high one.'],
              ['Conformal calibration', 'A way to adjust a model’s ranges, using held-out data, so their stated confidence matches how often they are right.'],
              ['Cross-fitting', 'Training several models, each blind to a different group, so every item gets a fair test.'],
              ['Debounce', 'Waiting for several readings in a row before acting, to ignore noise.'],
              ['PSI (population stability index)', 'A number for how different recent data looks from training data. Higher means more different.'],
              ['ONNX', 'Open Neural Network Exchange: a portable model format that runs without the training framework.'],
            ]} /></div>
          </section>

          <div className="mt-14"><NextStep href="#/control" label="See it running" note="You've seen how it works. Now watch it run a fleet." /></div>
        </article>
      </div>
    </>
  )
}

/** Hero card: the whole pipeline with its headline number per stage; each row jumps to its chapter. */
function HeroMap({ onGo }: { onGo: (id: string) => void }) {
  const rows: [string, string, string, string][] = [
    ['data', 'Data', 'NASA C-MAPSS FD004', '249 engines'],
    ['prep', 'Preparation', 'windows of 50 flights', '6 conditions'],
    ['model', 'Model', 'dilated CNN, 5 averaged', 'NASA score 3,407'],
    ['honest', 'Honest range', 'calibrated per life stage', '81% coverage'],
    ['decision', 'Decision', 'alert at 25, 3 in a row', '44% cheaper'],
    ['system', 'Service', 'FastAPI + ONNX Runtime', '4.4 ms'],
    ['monitor', 'Monitoring', 'drift checks per sensor', '5 / 5 caught'],
  ]
  return (
    <ol className="m-0 list-none p-0">
      {rows.map(([id, t, s, v], i) => (
        <li key={id} style={{ borderTop: i ? '1px solid var(--rule)' : undefined }}>
          <button type="button" onClick={() => onGo(id)} className="grid w-full cursor-pointer grid-cols-[20px_1fr_auto] items-center gap-3 py-2.5 text-left transition-colors hover:bg-[var(--surface-2)]" style={{ background: 'transparent', border: 0, color: 'var(--ink)', font: 'inherit' }}>
            <span className="relative flex h-full items-center justify-center" aria-hidden="true">
              <span className="h-2 w-2 rounded-full" style={{ background: 'var(--accent-fill)' }} />
            </span>
            <span><span className="text-[14px] font-semibold">{t}</span><span className="ml-2 text-[12px]" style={{ color: 'var(--muted)' }}>{s}</span></span>
            <span className="mono text-[13px]" style={{ color: 'var(--accent)' }}>{v}</span>
          </button>
        </li>
      ))}
    </ol>
  )
}