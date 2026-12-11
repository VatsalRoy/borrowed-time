import { useEffect, useRef, useState } from 'react'
import Counter from '../components/reactbits/Counter'
import Turbofan from '../components/Turbofan'
import { Choice, Faq, GhostButton, Glass, MiniRange, NextStep, Page, PageHero, PrimaryButton, SectionHead, STATUS, StatusChip, type StatusKey } from '../components/ui'
import { apiConfigured, useApiHealth } from '../lib/api'
import LiveFleet from './LiveFleet'
import { ALERT_AT, CREW_AT, FAIL, FIRST, LEAD, TRIGGER, lower, median, stageAt, upper } from '../lib/engine'

/** True while the screen matches the media query (for example a phone-width screen). */
function useMedia(query: string) {
  const [hit, setHit] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setHit(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return hit
}

/*
 * Operations console. A simulated fleet that follows the app's real rules: an 80% range around the best
 * estimate, an alert line at 25 flights, 3 readings in a row before a crew is booked, and a 15-flight crew
 * lead time. When the API is connected, the "Live NASA fleet" switch shows the real models on unseen NASA test engines (LiveFleet).
 */
type Snap = { med: number; lo: number; hi: number }
type Eng = { id: string; life: number; age: number; bias: number; run: number; alertAge: number | null; doneAt: number | null; hist: Snap[] }
type Ev = { t: number; text: string; kind: StatusKey }
type Fleet = { t: number; eng: Eng[]; events: Ev[]; repairs: number; next: number }

const SAVED_K = 230, HIST = 60

function make(seed: number, seeded: boolean): Eng {
  const r = (k: number) => { const x = Math.sin(seed * 9301 + k * 49297) * 233280; return x - Math.floor(x) }
  const life = 190 + Math.round(r(1) * 110)
  return { id: 'ENG-' + String(100 + (seed % 900)).padStart(3, '0'), life, age: seeded ? Math.round(life * (0.35 + r(2) * 0.55)) : 0, bias: Math.round(r(3) * 26 - 8), run: 0, alertAge: null, doneAt: null, hist: [] }
}
const est = (e: Eng): Snap => {
  const med = Math.max(0, Math.min(120, e.life - e.age + e.bias))
  return { med, lo: Math.max(0, med - 22), hi: Math.min(125, med + 20) }
}
const withHist = (e: Eng) => { e.hist = [est(e)]; return e }
const fresh = (): Fleet => ({ t: 0, eng: Array.from({ length: 16 }, (_, i) => withHist(make(i * 37 + 11, true))), events: [], repairs: 0, next: 16 })

function statusOf(e: Eng): StatusKey {
  if (e.doneAt !== null) return 'repaired'
  if (e.alertAge !== null) return 'alert'
  const s = est(e)
  // below the alert line but not yet 3 readings in a row (including engines that start the demo there)
  if (e.run > 0 || s.lo <= TRIGGER) return 'watch'
  return s.med < 60 ? 'wearing' : 'healthy'
}
const RANK: Record<StatusKey, number> = { alert: 0, watch: 1, wearing: 2, healthy: 3, repaired: 4, broken: 5 }

function step(prev: Fleet, n: number): Fleet {
  const events = prev.events.slice()
  let { repairs, next } = prev
  const eng = prev.eng.map(e => ({ ...e, hist: e.hist.slice() }))
  for (let k = 0; k < n; k++) {
    const t = prev.t + k + 1
    eng.forEach((e, i) => {
      if (e.doneAt !== null) { if (t - e.doneAt > 12) { eng[i] = withHist(make(next * 53 + 7, false)); next++ } return }
      e.age += 1
      const snap = est(e)
      e.hist.push(snap); if (e.hist.length > HIST) e.hist.shift()
      if (e.alertAge === null) {
        e.run = snap.lo <= TRIGGER ? e.run + 1 : 0
        if (e.run === 1) events.unshift({ t, text: `${e.id}: low end of the range reached ${TRIGGER}. Watching.`, kind: 'watch' })
        if (e.run >= 3) { e.alertAge = e.age; events.unshift({ t, text: `${e.id}: 3 readings in a row. Crew booked, arriving in ${LEAD} flights.`, kind: 'alert' }) }
      } else if (e.age >= e.alertAge + LEAD) {
        e.doneAt = t; repairs++
        events.unshift({ t, text: `${e.id}: part replaced with ${e.life - e.age} flights to spare. About $${SAVED_K}k saved.`, kind: 'repaired' })
      }
    })
  }
  return { t: prev.t + n, eng, events: events.slice(0, 8), repairs, next }
}

const SENSORS: [string, number][] = [
  ['Compressor outlet static pressure', 14.2],
  ['Turbine exhaust temperature', 9.8],
  ['Bypass ratio', 6.1],
  ['Compressor outlet total pressure', 4.3],
]

export default function Control() {
  const [s, setS] = useState(fresh)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [view, setView] = useState<'all' | 'act' | 'ok'>('all')
  const health = useApiHealth()
  const [source, setSource] = useState<'sim' | 'live'>('sim')
  // open on the real fleet once the API answers (unless the visitor already picked)
  const chose = useRef(false)
  useEffect(() => { if (health === 'live' && !chose.current) { chose.current = true; setSource('live') } }, [health])
  const [picked, setPicked] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const advance = (n: number) => setS(prev => step(prev, n))

  useEffect(() => {
    if (!playing) return
    timer.current = window.setInterval(() => advance(1), 360 / speed)
    return () => window.clearInterval(timer.current)
  }, [playing, speed])

  const rows = s.eng.map(e => ({ e, st: statusOf(e), ...est(e) }))
    .sort((a, b) => RANK[a.st] - RANK[b.st] || a.lo - b.lo)
  const counts = rows.reduce((m, r) => ({ ...m, [r.st]: (m[r.st] ?? 0) + 1 }), {} as Partial<Record<StatusKey, number>>)
  const act = (st: StatusKey) => st === 'alert' || st === 'watch'
  const shown = rows.filter(r => view === 'all' || (view === 'act' ? act(r.st) : !act(r.st)))
  const sel = rows.find(r => r.e.id === picked) ?? rows[0]
  const queue = rows.filter(r => r.st === 'alert').map(r => ({ id: r.e.id, left: (r.e.alertAge ?? 0) + LEAD - r.e.age }))

  const pick = (id: string) => {
    setPicked(id)
    if (window.innerWidth < 1024) document.getElementById('eng-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <>
      <PageHero kicker="Control room · for planners and technicians" title="One console for the whole fleet."
        intro="Sixteen engines, sorted by how soon they need you. Press Play to fly them, pick any row to see what the model sees, and watch crews get booked before anything breaks."
        facts={[['16', 'engines in the fleet'], ['3 in a row', 'readings before a crew'], ['15', 'flights for a crew to arrive']]}
        visualTitle="Fleet snapshot · this week"
        visual={<HeroFleet />}>
        <div className="mt-8 flex flex-wrap gap-3"><PrimaryButton href="#console">Open the console</PrimaryButton><GhostButton href="#audit">Audit an engine</GhostButton></div>
      </PageHero>
      <Page>
        {/* ---------- CONSOLE ---------- */}
        <section id="console" aria-label="Fleet console" className="scroll-mt-20 overflow-hidden rounded-xl" style={{ border: '1px solid var(--rule)', background: 'var(--surface)' }}>
          {/* where the engines come from: the built-in simulation, or the real API */}
          {apiConfigured && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5" style={{ borderBottom: '1px solid var(--rule)' }}>
              <Choice label="Fleet source" value={source} onPick={v => { chose.current = true; setPlaying(false); setSource(v) }} options={[['sim', 'Simulated fleet'], ['live', 'Live NASA fleet']]} />
              <span className="text-[12px]" style={{ color: 'var(--muted)' }}>{source === 'live' ? 'Real models on the live API, 40 unseen NASA test engines' : 'Runs in your browser with the app\'s real alert rules'}</span>
            </div>
          )}
          {source === 'live' ? <LiveFleet /> : <>
          {/* toolbar */}
          <div className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5" style={{ borderBottom: '1px solid var(--rule)', background: 'var(--surface-2)' }}>
            <button type="button" onClick={() => setPlaying(p => !p)} aria-pressed={playing} className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-md px-4 text-[14px] font-semibold"
              style={{ background: playing ? 'var(--ink)' : 'var(--accent-fill)', color: playing ? 'var(--bg)' : 'var(--ink)', border: 0 }}>
              <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">{playing ? <><rect x="1" y="1" width="3.5" height="10" fill="currentColor" /><rect x="7.5" y="1" width="3.5" height="10" fill="currentColor" /></> : <path d="M2 1 L11 6 L2 11 Z" fill="currentColor" />}</svg>
              {playing ? 'Pause' : 'Play'}
            </button>
            <button type="button" onClick={() => advance(1)} className="min-h-[40px] cursor-pointer rounded-md px-3 text-[13px] font-semibold" style={{ background: 'transparent', color: 'var(--ink)', border: '1px solid var(--rule-strong)' }}>+1 flight</button>
            <button type="button" onClick={() => advance(10)} className="min-h-[40px] cursor-pointer rounded-md px-3 text-[13px] font-semibold" style={{ background: 'transparent', color: 'var(--ink)', border: '1px solid var(--rule-strong)' }}>+10 flights</button>
            <Choice label="Speed" value={speed} onPick={setSpeed} options={[[1, '1×'], [2, '2×'], [4, '4×']]} />
            <button type="button" onClick={() => { setPlaying(false); setS(fresh()); setPicked(null) }} className="min-h-[40px] cursor-pointer rounded-md px-3 text-[13px] font-medium" style={{ background: 'transparent', color: 'var(--muted)', border: 0 }}>Reset</button>
            <div className="ml-auto flex items-center gap-2 text-[13px]" style={{ color: 'var(--muted)' }}>
              <span className="h-2 w-2 rounded-full" style={{ background: playing ? 'var(--good-fill)' : 'var(--rule-strong)', boxShadow: playing ? '0 0 8px var(--teal)' : undefined }} aria-hidden="true" />
              <span className="mono">{playing ? 'Live' : 'Paused'} · flight +{s.t}</span>
            </div>
          </div>

          {/* KPI strip */}
          <div className="grid grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]" style={{ borderBottom: '1px solid var(--rule)' }}>
            <div className="col-span-2 p-4 sm:p-5 lg:col-span-1" style={{ borderRight: '1px solid var(--rule)' }}>
              <div className="flex items-baseline justify-between text-[12px] font-medium" style={{ color: 'var(--muted)' }}><span>Fleet health</span><span className="mono">16 engines</span></div>
              <div className="mt-2.5 flex h-2.5 gap-0.5 overflow-hidden rounded-sm" aria-hidden="true">
                {(['alert', 'watch', 'wearing', 'healthy', 'repaired'] as StatusKey[]).map(k => counts[k] ? <span key={k} className="h-full transition-all duration-500" style={{ flex: counts[k], background: STATUS[k].fill }} /> : null)}
              </div>
              <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
                {(['alert', 'watch', 'wearing', 'healthy', 'repaired'] as StatusKey[]).map(k => (
                  <span key={k} className="inline-flex items-center gap-1.5" style={{ color: 'var(--muted)' }}><span className="h-1.5 w-1.5 rounded-full" style={{ background: STATUS[k].fill }} aria-hidden="true" />{STATUS[k].label} <b className="mono font-medium" style={{ color: 'var(--ink)' }}>{counts[k] ?? 0}</b></span>
                ))}
              </div>
            </div>
            <Kpi label="Crews on the way" value={queue.length} tone="var(--bad)" border />
            <Kpi label="Planned repairs" value={s.repairs} border />
            <Kpi label="Saved so far" value={s.repairs * SAVED_K} prefix="$" suffix="k" tone="var(--accent)" note="vs breaking in service" />
          </div>

          {/* main: fleet table + selected engine */}
          <div className="grid lg:grid-cols-[1fr_400px]">
            <div className="min-w-0" style={{ borderRight: '1px solid var(--rule)' }}>
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
                <h2 className="text-[15px]">Fleet, most urgent first</h2>
                <Choice label="Show" value={view} onPick={setView} options={[['all', 'All'], ['act', `Needs attention · ${(counts.alert ?? 0) + (counts.watch ?? 0)}`], ['ok', 'Fine for now']]} />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse whitespace-nowrap text-left text-[13px] sm:min-w-[620px]">
                  <thead>
                    <tr style={{ color: 'var(--muted)', borderTop: '1px solid var(--rule)', borderBottom: '1px solid var(--rule)' }}>
                      <th scope="col" className="py-2 pl-4 pr-3 font-medium sm:pl-5">Engine</th>
                      <th scope="col" className="px-3 py-2 font-medium">Status</th>
                      <th scope="col" className="px-3 py-2 text-right font-medium"><span className="sm:hidden">Left</span><span className="hidden sm:inline">Flights left</span></th>
                      <th scope="col" className="hidden w-[30%] px-3 py-2 font-medium sm:table-cell">80% range <span className="mono" style={{ color: 'var(--bad)' }}>| {TRIGGER}</span></th>
                      <th scope="col" className="hidden py-2 pl-3 pr-4 font-medium sm:table-cell sm:pr-5">Trend</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map(({ e, st, med, lo, hi }) => {
                      const on = sel.e.id === e.id
                      return (
                        <tr key={e.id} onClick={() => pick(e.id)} className="cursor-pointer transition-colors hover:bg-[var(--surface-2)]" style={{ background: on ? 'var(--accent-soft)' : undefined, borderBottom: '1px solid var(--rule)', boxShadow: on ? 'inset 3px 0 0 var(--accent-fill)' : undefined }}>
                          <td className="py-2.5 pl-4 pr-3 sm:pl-5">
                            <button type="button" aria-pressed={on} onClick={ev => { ev.stopPropagation(); pick(e.id) }} className="mono cursor-pointer text-[13px] font-medium" style={{ background: 'none', border: 0, padding: 0, color: 'var(--ink)' }}>{e.id}</button>
                          </td>
                          <td className="px-3 py-2.5"><StatusChip s={st} /></td>
                          <td className="mono px-3 py-2.5 text-right text-[15px]">{st === 'repaired' ? '—' : med}</td>
                          <td className="hidden px-3 py-2.5 sm:table-cell">
                            <div className="relative h-2 rounded-sm" style={{ background: 'var(--surface-2)' }} aria-label={st === 'repaired' ? 'New part fitted' : `80% range ${lo} to ${hi} flights`}>
                              {st !== 'repaired' && <div className="absolute inset-y-0 rounded-sm transition-all duration-300" style={{ left: `${(lo / 125) * 100}%`, width: `${((hi - lo) / 125) * 100}%`, background: st === 'alert' ? 'var(--bad-fill)' : st === 'watch' ? 'var(--warn-fill)' : 'var(--accent-fill)' }} />}
                              <div className="absolute -top-1 h-4 w-px" style={{ left: `${(TRIGGER / 125) * 100}%`, background: 'var(--bad-fill)' }} />
                            </div>
                          </td>
                          <td className="hidden py-2.5 pl-3 pr-4 sm:table-cell sm:pr-5"><Spark h={e.hist} st={st} /></td>
                        </tr>
                      )
                    })}
                    {shown.length === 0 && <tr><td colSpan={5} className="px-5 py-6" style={{ color: 'var(--muted)' }}>No engines in this view right now.</td></tr>}
                  </tbody>
                </table>
              </div>
              <p className="m-0 px-4 py-3 text-[12px] sm:px-5" style={{ color: 'var(--muted)' }}>Simulated with the app's real alert rules. Switch to the live NASA fleet when the API is connected.</p>
            </div>

            {/* selected engine */}
            <aside id="eng-detail" aria-label="Selected engine" className="scroll-mt-20" style={{ borderTop: '1px solid var(--rule)' }}>
              <Detail e={sel.e} st={sel.st} med={sel.med} lo={sel.lo} hi={sel.hi} />
            </aside>
          </div>

          {/* bottom: dispatch queue + activity log */}
          <div className="grid lg:grid-cols-[1fr_400px]" style={{ borderTop: '1px solid var(--rule)' }}>
            <div className="p-4 sm:p-5" style={{ borderRight: '1px solid var(--rule)' }}>
              <h2 className="text-[15px]">Activity</h2>
              <ol className="m-0 mt-3 flex list-none flex-col p-0" aria-live="polite">
                {s.events.length === 0 && <li className="text-[13px]" style={{ color: 'var(--muted)' }}>Nothing yet. Press Play.</li>}
                {s.events.map((ev, i) => (
                  <li key={ev.t + '-' + i} className="grid grid-cols-[64px_12px_1fr] items-start gap-2 py-1.5 text-[13px]">
                    <span className="mono" style={{ color: 'var(--muted)' }}>+{ev.t}</span>
                    <span className="mt-1.5 h-2 w-2 rounded-full" style={{ background: STATUS[ev.kind].fill }} aria-hidden="true" />
                    <span>{ev.text}</span>
                  </li>
                ))}
              </ol>
            </div>
            <div className="p-4 sm:p-5" style={{ borderTop: '1px solid var(--rule)' }}>
              <h2 className="text-[15px]">Dispatch queue</h2>
              <p className="m-0 mt-1 text-[12px]" style={{ color: 'var(--muted)' }}>Crews need {LEAD} flights to arrive.</p>
              <ul className="m-0 mt-3 flex list-none flex-col gap-3 p-0">
                {queue.length === 0 && <li className="text-[13px]" style={{ color: 'var(--muted)' }}>No crews booked.</li>}
                {queue.map(q => (
                  <li key={q.id}>
                    <div className="flex justify-between text-[13px]"><button type="button" onClick={() => pick(q.id)} className="mono cursor-pointer" style={{ background: 'none', border: 0, padding: 0, color: 'var(--ink)' }}>{q.id}</button><span style={{ color: 'var(--muted)' }}>arrives in <b className="mono font-medium" style={{ color: 'var(--ink)' }}>{q.left}</b></span></div>
                    <div className="mt-1.5 h-1.5 rounded-full" style={{ background: 'var(--surface-2)' }}><div className="h-1.5 rounded-full transition-all duration-300" style={{ width: `${((LEAD - q.left) / LEAD) * 100}%`, background: 'var(--bad-fill)' }} /></div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          </>}
        </section>

        <Audit />

        <section>
          <SectionHead kicker="Questions planners ask" title="Before you trust an alert." />
          <div className="mt-8"><Faq items={[
            ['Why a range and not one number?', 'Because an honest model knows when it is unsure. The range was checked on engines it never saw: in the last stretch of life it contained the truth 81% of the time, close to the 80% it promises.'],
            ['Why wait for 3 readings in a row?', 'Sensors are noisy. Waiting for three in a row stops one strange reading from sending a crew out for nothing. The cost is a slightly later warning, which the 15-flight crew lead time already allows for.'],
            ['Why 25 flights, and who chose it?', 'It was tuned to the lowest total cost on engines kept aside for that purpose. Lower, and engines break before the crew arrives. Higher, and good parts get thrown away.'],
          ]} /></div>
        </section>

        <NextStep href="#/money" label="What would this save you?" note="One fleet, one planner, a handful of saved breakdowns. Now put your own costs in." />
      </Page>
    </>
  )
}

function Kpi({ label, value, prefix, suffix, tone, note, border }: { label: string; value: number; prefix?: string; suffix?: string; tone?: string; note?: string; border?: boolean }) {
  return (
    <div className="p-4 sm:p-5" style={{ borderRight: border ? '1px solid var(--rule)' : undefined }}>
      <div className="text-[12px] font-medium" style={{ color: 'var(--muted)' }}>{label}</div>
      <div className="mono mt-1.5 leading-none" style={{ color: tone ?? 'var(--ink)' }}><Counter motionBlur={false} value={value} prefix={prefix} suffix={suffix} fontSize={30} fontWeight={500} intro={false} duration={0.4} /></div>
      {note && <div className="mt-1 text-[11px]" style={{ color: 'var(--muted)' }}>{note}</div>}
    </div>
  )
}

/** Tiny best-estimate trend for the table: last 30 flights. */
function Spark({ h, st }: { h: Snap[]; st: StatusKey }) {
  const pts = h.slice(-30)
  if (pts.length < 2 || st === 'repaired') return <span className="text-[12px]" style={{ color: 'var(--muted)' }}>—</span>
  const W = 80, H = 22
  const d = pts.map((p, i) => `${(i / (pts.length - 1)) * W},${H - (p.med / 125) * H}`).join(' ')
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" style={{ display: 'block', overflow: 'visible' }}>
      <line x1="0" x2={W} y1={H - (TRIGGER / 125) * H} y2={H - (TRIGGER / 125) * H} stroke="var(--bad-fill)" strokeOpacity="0.5" strokeDasharray="2 2" />
      <polyline points={d} fill="none" stroke={STATUS[st].fill} strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  )
}

function Detail({ e, st, med, lo, hi }: Snap & { e: Eng; st: StatusKey }) {
  const wear = Math.max(0, (120 - med) / 120)
  const eta = (e.alertAge ?? 0) + LEAD - e.age
  const ACTION: Record<StatusKey, [string, string]> = {
    healthy: ['No action', 'Healthy. Check back next week.'],
    wearing: ['Plan ahead', 'Wear is showing but there is time. A good moment to order parts.'],
    watch: ['Watch closely', `The low end of the range reached the alert line. A crew is booked after ${3 - e.run} more reading${3 - e.run === 1 ? '' : 's'} below it.`],
    alert: ['Crew booked', `The crew arrives in ${eta} flight${eta === 1 ? '' : 's'}. Start with the first sensor listed below.`],
    repaired: ['Done', 'Worn part replaced before failure. A fresh engine joins the fleet soon.'],
    broken: ['Failed', 'This engine failed in service.'],
  }
  const [title, text] = ACTION[st]

  // history chart: band + best estimate since the console opened
  const H = e.hist, W = 360, CH = 120
  const x = (i: number) => (H.length < 2 ? 0 : (i / (H.length - 1)) * W)
  const y = (v: number) => CH - (v / 125) * CH
  const line = H.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.med).toFixed(1)}`).join(' ')
  const band = H.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.hi).toFixed(1)}`).join(' ') + ' ' + H.slice().reverse().map((p, i) => `L${x(H.length - 1 - i).toFixed(1)} ${y(p.lo).toFixed(1)}`).join(' ') + ' Z'

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-4 px-5 pt-5">
        <div className="w-[72px] shrink-0"><Turbofan wear={st === 'repaired' ? 0 : wear} label={`${e.id} fan`} /></div>
        <div className="min-w-0 flex-1">
          <div className="mono text-[18px] font-medium">{e.id}</div>
          <div className="mt-1"><StatusChip s={st} /></div>
        </div>
      </div>

      {st !== 'repaired' ? (
        <div className="grid grid-cols-2 gap-4 px-5 pt-5">
          <div>
            <div className="text-[12px] font-medium" style={{ color: 'var(--muted)' }}>Flights left</div>
            <div className="mono leading-none"><Counter motionBlur={false} value={med} fontSize={52} fontWeight={500} intro={false} duration={0.4} /></div>
          </div>
          <div>
            <div className="text-[12px] font-medium" style={{ color: 'var(--muted)' }}>80% range</div>
            <div className="mono mt-2 text-[22px]">{lo}–{hi}</div>
          </div>
        </div>
      ) : null}

      <div className="mx-5 mt-5 rounded-lg p-4" style={{ background: 'var(--surface-2)', boxShadow: `inset 3px 0 0 ${STATUS[st].fill}` }}>
        <div className="text-[13px] font-semibold" style={{ color: STATUS[st].text }}>{title}</div>
        <p className="m-0 mt-1 text-[14px]">{text}</p>
      </div>

      {H.length > 1 && st !== 'repaired' && (
        <figure className="m-0 px-5 pt-5">
          <figcaption className="mb-2 flex justify-between text-[12px]" style={{ color: 'var(--muted)' }}><span>Estimate since you opened the console</span><span className="mono">{H.length} flights</span></figcaption>
          <svg viewBox={`0 0 ${W} ${CH}`} className="block h-auto w-full" role="img" aria-label={`${e.id}: best estimate moved from ${H[0].med} to ${H[H.length - 1].med} flights left`}>
            <line x1="0" x2={W} y1={y(TRIGGER)} y2={y(TRIGGER)} stroke="var(--bad-fill)" strokeDasharray="4 4" />
            <path d={band} fill="var(--accent-fill)" opacity="0.22" />
            <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" />
            <circle cx={x(H.length - 1)} cy={y(med)} r="4" fill="var(--accent)" />
          </svg>
        </figure>
      )}

      {st !== 'repaired' && wear > 0.05 && (
        <div className="px-5 pb-5 pt-5">
          <div className="text-[12px] font-medium" style={{ color: 'var(--muted)' }}>Why: flights it would gain if this sensor looked healthy</div>
          <div className="mt-2.5 flex flex-col gap-2.5">
            {SENSORS.map(([name, g]) => (
              <div key={name}>
                <div className="flex justify-between gap-2 text-[13px]"><span>{name}</span><span className="mono">+{(g * wear).toFixed(1)}</span></div>
                <div className="mt-1 h-1.5 rounded-full" style={{ background: 'var(--surface-2)' }}><div className="h-1.5 rounded-full transition-all duration-300" style={{ width: `${((g * wear) / 14.2) * 100}%`, background: 'var(--warn-fill)' }} /></div>
              </div>
            ))}
          </div>
        </div>
      )}
      {(st === 'repaired' || wear <= 0.05) && <div className="pb-5" />}
    </div>
  )
}

/* ---------- Audit one engine: what the model knew vs what really happened ---------- */
const truth = (c: number) => Math.max(0, Math.min(125, FAIL - c))
const CHT = 300, Y0 = 20, Y1 = 260
const Y = (r: number) => Y1 - (r / 125) * (Y1 - Y0)

function Audit() {
  // phones get a narrower drawing with bigger labels, so the text stays readable
  const narrow = useMedia('(max-width: 640px)')
  const CW = narrow ? 600 : 1160, FS = narrow ? 22 : 14, X0 = narrow ? 56 : 48, X1 = CW - 20
  const X = (c: number) => X0 + ((c - FIRST) / (FAIL - FIRST)) * (X1 - X0)
  const path = (f: (c: number) => number, xs: number[]) => xs.map((c, i) => `${i ? 'L' : 'M'}${X(c).toFixed(1)} ${Y(f(c)).toFixed(1)}`).join(' ')
  const [c, setC] = useState(205)
  const [reveal, setReveal] = useState(false)
  const st = stageAt(c)
  const M = Math.round(median(c)), L = lower(c), H = Math.round(upper(c)), T = FAIL - c
  const xs: number[] = []; for (let x = FIRST; x <= c; x += 2) xs.push(x); if (xs[xs.length - 1] !== c) xs.push(c)
  const all: number[] = []; for (let x = FIRST; x <= FAIL; x += 2) all.push(x)
  const band = path(upper, xs) + ' ' + xs.slice().reverse().map(x => `L${X(x).toFixed(1)} ${Y(lower(x)).toFixed(1)}`).join(' ') + ' Z'
  const inside = T >= L && T <= H
  const verdict = c >= CREW_AT ? `Without the repair it would have failed at flight ${FAIL}.` : inside ? 'Inside the 80% range: the model was right.' : 'Outside the range. About 1 time in 5, that is expected.'

  return (
    <section id="audit" className="scroll-mt-20">
      <SectionHead kicker="Audit" title="Check the model against the truth." intro="ENG-209 has flown its whole life. Scrub back through it to see what the model knew at each moment, then reveal when it would really have failed." />
      <Glass className="mt-8 !p-0">
        <div className="grid lg:grid-cols-[1fr_300px]">
          <div className="p-5 sm:p-6" style={{ borderRight: '1px solid var(--rule)' }}>
            <figure className="m-0">
              <svg viewBox={`0 0 ${CW} ${CHT}`} className="block h-auto w-full" role="img" aria-label={`Flights left over ENG-209's life up to flight ${c}: best estimate ${M}, 80% range ${L} to ${H}.`}>
                {[0, 25, 62, 125].map(v => (
                  <g key={v}>
                    <line x1={X0} x2={X1} y1={Y(v)} y2={Y(v)} stroke={v === TRIGGER ? 'var(--bad-fill)' : 'var(--rule)'} strokeWidth={v === TRIGGER ? 1.5 : 1} strokeDasharray={v === TRIGGER ? '6 5' : undefined} />
                    <text x={X0 - 10} y={Y(v) + FS / 3} textAnchor="end" fontSize={FS} fill="var(--muted)">{v}</text>
                  </g>
                ))}
                <text x={X1} y={Y(TRIGGER) - 9} textAnchor="end" fontSize={FS} fill="var(--bad)">alert line · {TRIGGER}</text>
                <path d={band} fill="var(--accent-fill)" opacity="0.25" />
                <path d={path(median, xs)} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" />
                {reveal && <path d={path(truth, all)} fill="none" stroke="var(--ink)" strokeWidth="2" strokeDasharray="3 6" strokeLinecap="round" />}
                <line x1={X(ALERT_AT)} x2={X(ALERT_AT)} y1={Y0} y2={Y1} stroke="var(--bad-fill)" strokeOpacity="0.45" />
                <line x1={X(c)} x2={X(c)} y1={Y0} y2={Y1} stroke="var(--ink)" strokeOpacity="0.6" />
                <circle cx={X(c)} cy={Y(median(c))} r="7" fill="var(--accent-fill)" stroke="var(--bg)" strokeWidth="3" />
                {[FIRST, 150, 200, FAIL].map(v => <text key={v} x={X(v)} y={CHT - 10} textAnchor={v === FAIL ? 'end' : v === FIRST ? 'start' : 'middle'} fontSize={FS} fill="var(--muted)">{narrow ? v : `flight ${v}`}</text>)}
              </svg>
              <figcaption className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[12px]" style={{ color: 'var(--muted)' }}>
                <span><span className="mr-1.5 inline-block h-[2px] w-4 align-middle" style={{ background: 'var(--accent)' }} />Best estimate</span>
                <span><span className="mr-1.5 inline-block h-2.5 w-4 rounded-sm align-middle" style={{ background: 'color-mix(in srgb, var(--accent-fill) 35%, transparent)' }} />80% range</span>
                {reveal && <span><span className="mr-1.5 inline-block w-4 align-middle" style={{ borderTop: '2px dotted var(--ink)' }} />What really happened</span>}
              </figcaption>
            </figure>
            <label htmlFor="rw" className="sr-only">ENG-209 age in flights</label>
            <input id="rw" className="age mt-3" type="range" min={FIRST} max={FAIL} value={c} onChange={ev => setC(Number(ev.target.value))} />
          </div>
          <div className="flex flex-col gap-5 p-5 sm:p-6" style={{ borderTop: '1px solid var(--rule)' }}>
            <div className="flex items-center justify-between"><StatusChip s={st} /><span className="mono text-[12px]" style={{ color: 'var(--muted)' }}>flight {c} / {FAIL}</span></div>
            <div>
              <div className="text-[12px] font-medium" style={{ color: 'var(--muted)' }}>The model said</div>
              <div className="mono mt-1 text-[40px] leading-none">{M}</div>
              <div className="text-[13px]" style={{ color: 'var(--muted)' }}>flights left · 80%: {L}–{H}</div>
            </div>
            <div style={{ borderTop: '1px solid var(--rule)', paddingTop: 20 }}>
              <div className="text-[12px] font-medium" style={{ color: 'var(--muted)' }}>What really happened</div>
              {reveal ? <>
                <div className="mono mt-1 text-[40px] leading-none">{Math.max(0, T)}</div>
                <div className="text-[13px]">{verdict}</div>
              </> : <p className="m-0 mt-1 text-[13px]" style={{ color: 'var(--muted)' }}>Hidden. The model never sees the future.</p>}
            </div>
            <button type="button" onClick={() => setReveal(r => !r)} aria-pressed={reveal} className="mt-auto min-h-[42px] cursor-pointer rounded-md px-4 text-[14px] font-semibold" style={{ background: reveal ? 'transparent' : 'var(--ink)', color: reveal ? 'var(--ink)' : 'var(--bg)', border: '1px solid var(--ink)' }}>{reveal ? 'Hide the truth' : 'Reveal what happened'}</button>
          </div>
        </div>
      </Glass>
    </section>
  )
}

/** Hero preview: what a planner sees on a Monday morning. */
function HeroFleet() {
  const MIX: [StatusKey, number][] = [['alert', 1], ['watch', 2], ['wearing', 3], ['healthy', 10]]
  const ROWS: [string, StatusKey, number, number, number][] = [['ENG-185', 'alert', 18, 0, 38], ['ENG-402', 'watch', 41, 19, 61], ['ENG-226', 'watch', 46, 24, 66], ['ENG-518', 'healthy', 96, 74, 116]]
  return (
    <div>
      <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-sm" aria-hidden="true">{MIX.map(([k, n]) => <span key={k} style={{ flex: n, background: STATUS[k].fill }} />)}</div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px]" style={{ color: 'var(--muted)' }}>
        {MIX.map(([k, n]) => <span key={k} className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full" style={{ background: STATUS[k].fill }} />{STATUS[k].label} <b className="mono font-medium" style={{ color: 'var(--ink)' }}>{n}</b></span>)}
      </div>
      <ul className="m-0 mt-5 list-none p-0">
        {ROWS.map(([id, st, med, lo, hi], i) => (
          <li key={id} className="grid grid-cols-[72px_1fr_40px] items-center gap-3 py-2.5 sm:grid-cols-[72px_118px_1fr_40px]" style={{ borderTop: i ? '1px solid var(--rule)' : undefined }}>
            <span className="mono text-[13px]">{id}</span>
            <span className="hidden sm:block"><StatusChip s={st} /></span>
            <MiniRange lo={lo} hi={hi} fill={st === 'alert' ? 'var(--bad-fill)' : st === 'watch' ? 'var(--warn-fill)' : 'var(--accent-fill)'} />
            <span className="mono text-right text-[15px]">{med}</span>
          </li>
        ))}
      </ul>
      <div className="mt-4 rounded-lg px-4 py-3 text-[13px]" style={{ background: 'var(--surface-2)', boxShadow: 'inset 3px 0 0 var(--bad-fill)' }}>
        <b style={{ color: 'var(--bad)' }}>Crew booked for ENG-185</b> · arrives in 9 flights, before the low end of its range runs out.
      </div>
    </div>
  )
}