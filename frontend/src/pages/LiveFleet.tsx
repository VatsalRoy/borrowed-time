import { useCallback, useEffect, useRef, useState } from 'react'
import Turbofan from '../components/Turbofan'
import { Choice, STATUS, StatusChip, type StatusKey } from '../components/ui'
import { api, SENSOR_NAMES, type Asset, type DemoState, type DemoStats, type Fleet, type Prediction } from '../lib/api'

/*
 * The real fleet: 40 NASA test engines the models never saw, served by the live API in demo mode.
 * Every visitor shares one fleet clock, so the console shows whatever state the fleet is in now.
 *   GET  /v1/fleet              engines, statuses and settings
 *   POST /v1/demo/advance       fly every engine forward n flights
 *   GET  /v1/assets/{id}        one engine, with the sensors driving its estimate (?explain=true)
 *   GET  /v1/assets/{id}/history every estimate it has made
 */
const SAVED_K = 230 // $250k breakdown avoided minus a $20k planned repair
type Ev = { t: number; text: string; kind: StatusKey }

function keyOf(a: Asset): StatusKey {
  if (a.status === 'ALERT') return 'alert'
  if (a.status === 'WATCH') return 'watch'
  return (a.prediction?.q50 ?? 125) < 60 ? 'wearing' : 'healthy'
}
const RANK: Record<StatusKey, number> = { alert: 0, watch: 1, wearing: 2, healthy: 3, repaired: 4, broken: 5 }

export default function LiveFleet() {
  const [fleet, setFleet] = useState<Fleet | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [picked, setPicked] = useState<string | null>(null)
  const [events, setEvents] = useState<Ev[]>([])
  const prev = useRef<{ statuses: Map<string, StatusKey>; stats: DemoStats } | null>(null)

  // compare two snapshots and write what changed into the activity log
  const absorb = useCallback((f: Fleet) => {
    const statuses = new Map(f.assets.map(a => [a.asset_id, keyOf(a)] as const))
    const stats = f.demo?.stats
    const p = prev.current
    if (p && stats) {
      const t = stats.clock, add: Ev[] = []
      statuses.forEach((s, id) => {
        const was = p.statuses.get(id)
        if (s === 'alert' && was !== 'alert') add.push({ t, text: `${id}: 3 readings in a row under the line. Crew booked.`, kind: 'alert' })
        else if (s === 'watch' && was !== 'watch' && was !== 'alert') add.push({ t, text: `${id}: low end of the range reached ${f.config.theta}. Watching.`, kind: 'watch' })
      })
      const fixed = stats.maintained_in_time - p.stats.maintained_in_time
      if (fixed > 0) add.push({ t, text: `${fixed} engine${fixed > 1 ? 's' : ''} repaired before failure. About $${fixed * SAVED_K}k saved.`, kind: 'repaired' })
      const missed = stats.missed_failures + stats.failed_after_alert - p.stats.missed_failures - p.stats.failed_after_alert
      if (missed > 0) add.push({ t, text: `${missed} engine${missed > 1 ? 's' : ''} failed before a crew arrived.`, kind: 'broken' })
      const joined = f.assets.filter(a => !p.statuses.has(a.asset_id)).length
      if (joined > 0) add.push({ t, text: `${joined} fresh test engine${joined > 1 ? 's' : ''} joined the fleet.`, kind: 'healthy' })
      if (add.length) setEvents(e => [...add, ...e].slice(0, 8))
    }
    if (stats) prev.current = { statuses, stats }
    setFleet(f)
  }, [])

  const load = useCallback(async () => {
    try { absorb(await api<Fleet>('/v1/fleet')); setError('') } catch (e) { setError(String(e)); setPlaying(false) }
  }, [absorb])

  const advance = useCallback(async (n: number) => {
    setBusy(true)
    try { await api<DemoState>(`/v1/demo/advance?cycles=${n}`, { method: 'POST' }); await load() }
    catch (e) { setError(String(e)); setPlaying(false) }
    finally { setBusy(false) }
  }, [load])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    if (!playing) return
    const t = window.setInterval(() => { if (!document.hidden) advance(1) }, 1000 / speed)
    return () => window.clearInterval(t)
  }, [playing, speed, advance])

  if (!fleet) {
    return (
      <div className="px-5 py-16 text-center text-[14px]" style={{ color: 'var(--muted)' }}>
        {error ? <>Could not reach the live API. <button type="button" onClick={load} className="cursor-pointer underline" style={{ background: 'none', border: 0, color: 'var(--accent)', font: 'inherit' }}>Try again</button></> : 'Connecting to the live fleet… a sleeping server can take up to a minute to wake.'}
      </div>
    )
  }

  const theta = fleet.config.theta
  const rows = fleet.assets.filter(a => !a.closed && a.prediction).map(a => ({ a, st: keyOf(a), p: a.prediction as Prediction }))
    .sort((x, y) => RANK[x.st] - RANK[y.st] || x.p.lo - y.p.lo)
  const counts = rows.reduce((m, r) => ({ ...m, [r.st]: (m[r.st] ?? 0) + 1 }), {} as Partial<Record<StatusKey, number>>)
  const stats = fleet.demo?.stats
  const sel = rows.find(r => r.a.asset_id === picked) ?? rows[0]

  const pick = (id: string) => {
    setPicked(id)
    if (window.innerWidth < 1024) document.getElementById('live-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <>
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5" style={{ borderBottom: '1px solid var(--rule)', background: 'var(--surface-2)' }}>
        <button type="button" onClick={() => setPlaying(p => !p)} aria-pressed={playing} className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-md px-4 text-[14px] font-semibold"
          style={{ background: playing ? 'var(--ink)' : 'var(--accent-fill)', color: playing ? 'var(--bg)' : 'var(--ink)', border: 0 }}>
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">{playing ? <><rect x="1" y="1" width="3.5" height="10" fill="currentColor" /><rect x="7.5" y="1" width="3.5" height="10" fill="currentColor" /></> : <path d="M2 1 L11 6 L2 11 Z" fill="currentColor" />}</svg>
          {playing ? 'Pause' : 'Play'}
        </button>
        <button type="button" disabled={busy} onClick={() => advance(1)} className="min-h-[40px] cursor-pointer rounded-md px-3 text-[13px] font-semibold disabled:opacity-50" style={{ background: 'transparent', color: 'var(--ink)', border: '1px solid var(--rule-strong)' }}>+1 flight</button>
        <button type="button" disabled={busy} onClick={() => advance(10)} className="min-h-[40px] cursor-pointer rounded-md px-3 text-[13px] font-semibold disabled:opacity-50" style={{ background: 'transparent', color: 'var(--ink)', border: '1px solid var(--rule-strong)' }}>+10 flights</button>
        <Choice label="Speed" value={speed} onPick={setSpeed} options={[[1, '1×'], [2, '2×']]} />
        <div className="ml-auto flex items-center gap-2 text-[13px]" style={{ color: 'var(--muted)' }}>
          <span className="h-2 w-2 rounded-full" style={{ background: error ? 'var(--bad-fill)' : 'var(--good-fill)', boxShadow: error ? undefined : '0 0 8px var(--teal)' }} aria-hidden="true" />
          <span className="mono">{error ? 'Connection lost' : 'Live API'} · fleet clock {stats?.clock ?? 0}</span>
        </div>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]" style={{ borderBottom: '1px solid var(--rule)' }}>
        <div className="col-span-2 p-4 sm:p-5 lg:col-span-1" style={{ borderRight: '1px solid var(--rule)' }}>
          <div className="flex items-baseline justify-between text-[12px] font-medium" style={{ color: 'var(--muted)' }}><span>Fleet health</span><span className="mono">{rows.length} NASA test engines</span></div>
          <div className="mt-2.5 flex h-2.5 gap-0.5 overflow-hidden rounded-sm" aria-hidden="true">
            {(['alert', 'watch', 'wearing', 'healthy'] as StatusKey[]).map(k => counts[k] ? <span key={k} className="h-full transition-all duration-500" style={{ flex: counts[k], background: STATUS[k].fill }} /> : null)}
          </div>
          <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
            {(['alert', 'watch', 'wearing', 'healthy'] as StatusKey[]).map(k => (
              <span key={k} className="inline-flex items-center gap-1.5" style={{ color: 'var(--muted)' }}><span className="h-1.5 w-1.5 rounded-full" style={{ background: STATUS[k].fill }} aria-hidden="true" />{STATUS[k].label} <b className="mono font-medium" style={{ color: 'var(--ink)' }}>{counts[k] ?? 0}</b></span>
            ))}
          </div>
        </div>
        <Kpi label="Crews booked" value={String(counts.alert ?? 0)} tone="var(--bad)" border />
        <Kpi label="Repaired before failure" value={String(stats?.maintained_in_time ?? 0)} note={`missed: ${(stats?.missed_failures ?? 0) + (stats?.failed_after_alert ?? 0)}`} border />
        <Kpi label="Saved so far" value={`$${((stats?.maintained_in_time ?? 0) * SAVED_K).toLocaleString()}k`} tone="var(--accent)" note="vs breaking in service" />
      </div>

      {error && <p className="m-0 px-5 py-2 text-[13px]" style={{ color: 'var(--bad)', borderBottom: '1px solid var(--rule)' }}>Lost the connection to the API. <button type="button" onClick={load} className="cursor-pointer underline" style={{ background: 'none', border: 0, color: 'inherit', font: 'inherit' }}>Reconnect</button></p>}

      {/* table + selected engine */}
      <div className="grid lg:grid-cols-[1fr_400px]">
        <div className="min-w-0" style={{ borderRight: '1px solid var(--rule)' }}>
          <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5"><h2 className="text-[15px]">Live fleet, most urgent first</h2></div>
          <div className="max-h-[560px] overflow-auto">
            <table className="w-full border-collapse whitespace-nowrap text-left text-[13px] sm:min-w-[620px]">
              <thead className="sticky top-0 z-[1]" style={{ background: 'var(--surface)' }}>
                <tr style={{ color: 'var(--muted)', borderTop: '1px solid var(--rule)', borderBottom: '1px solid var(--rule)' }}>
                  <th scope="col" className="py-2 pl-4 pr-3 font-medium sm:pl-5">Engine</th>
                  <th scope="col" className="px-3 py-2 font-medium">Status</th>
                  <th scope="col" className="px-3 py-2 text-right font-medium"><span className="sm:hidden">Left</span><span className="hidden sm:inline">Flights left</span></th>
                  <th scope="col" className="hidden w-[30%] px-3 py-2 font-medium sm:table-cell">80% range <span className="mono" style={{ color: 'var(--bad)' }}>| {theta}</span></th>
                  <th scope="col" className="hidden py-2 pl-3 pr-4 text-right font-medium sm:table-cell sm:pr-5">Flights flown</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ a, st, p }) => {
                  const on = sel?.a.asset_id === a.asset_id
                  return (
                    <tr key={a.asset_id} onClick={() => pick(a.asset_id)} className="cursor-pointer transition-colors hover:bg-[var(--surface-2)]" style={{ background: on ? 'var(--accent-soft)' : undefined, borderBottom: '1px solid var(--rule)', boxShadow: on ? 'inset 3px 0 0 var(--accent-fill)' : undefined }}>
                      <td className="py-2.5 pl-4 pr-3 sm:pl-5"><button type="button" aria-pressed={on} onClick={ev => { ev.stopPropagation(); pick(a.asset_id) }} className="mono cursor-pointer text-[13px] font-medium" style={{ background: 'none', border: 0, padding: 0, color: 'var(--ink)' }}>{a.asset_id}</button></td>
                      <td className="px-3 py-2.5"><StatusChip s={st} /></td>
                      <td className="mono px-3 py-2.5 text-right text-[15px]">{Math.round(p.q50)}</td>
                      <td className="hidden px-3 py-2.5 sm:table-cell">
                        <div className="relative h-2 rounded-sm" style={{ background: 'var(--surface-2)' }} aria-label={`80% range ${Math.round(p.lo)} to ${Math.round(p.hi)} flights`}>
                          <div className="absolute inset-y-0 rounded-sm" style={{ left: `${Math.min(100, (Math.max(0, p.lo) / 125) * 100)}%`, width: `${Math.max(1, (Math.min(125, p.hi) - Math.max(0, p.lo)) / 125 * 100)}%`, background: st === 'alert' ? 'var(--bad-fill)' : st === 'watch' ? 'var(--warn-fill)' : 'var(--accent-fill)' }} />
                          <div className="absolute -top-1 h-4 w-px" style={{ left: `${(theta / 125) * 100}%`, background: 'var(--bad-fill)' }} />
                        </div>
                      </td>
                      <td className="mono hidden py-2.5 pl-3 pr-4 text-right sm:table-cell sm:pr-5" style={{ color: 'var(--muted)' }}>{a.last_cycle}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="m-0 px-4 py-3 text-[12px] sm:px-5" style={{ color: 'var(--muted)' }}>{fleet.demo?.note} Shared demo: everyone visiting moves the same fleet clock.</p>
        </div>
        <aside id="live-detail" aria-label="Selected engine" className="scroll-mt-20" style={{ borderTop: '1px solid var(--rule)' }}>
          {sel && <LiveDetail id={sel.a.asset_id} st={sel.st} theta={theta} clock={stats?.clock ?? 0} />}
        </aside>
      </div>

      {/* activity */}
      <div className="p-4 sm:p-5" style={{ borderTop: '1px solid var(--rule)' }}>
        <h2 className="text-[15px]">Activity since you opened the console</h2>
        <ol className="m-0 mt-3 flex list-none flex-col p-0" aria-live="polite">
          {events.length === 0 && <li className="text-[13px]" style={{ color: 'var(--muted)' }}>Nothing yet. Press Play or +10 flights.</li>}
          {events.map((ev, i) => (
            <li key={ev.t + '-' + i} className="grid grid-cols-[64px_12px_1fr] items-start gap-2 py-1.5 text-[13px]">
              <span className="mono" style={{ color: 'var(--muted)' }}>{ev.t}</span>
              <span className="mt-1.5 h-2 w-2 rounded-full" style={{ background: STATUS[ev.kind].fill }} aria-hidden="true" />
              <span>{ev.text}</span>
            </li>
          ))}
        </ol>
      </div>
    </>
  )
}

function Kpi({ label, value, tone, note, border }: { label: string; value: string; tone?: string; note?: string; border?: boolean }) {
  return (
    <div className="p-4 sm:p-5" style={{ borderRight: border ? '1px solid var(--rule)' : undefined }}>
      <div className="text-[12px] font-medium" style={{ color: 'var(--muted)' }}>{label}</div>
      <div className="mono mt-1.5 text-[30px] font-medium leading-none" style={{ color: tone ?? 'var(--ink)' }}>{value}</div>
      {note && <div className="mt-1 text-[11px]" style={{ color: 'var(--muted)' }}>{note}</div>}
    </div>
  )
}

/** One engine from the API: estimate, range, the API's advice, its estimate history and the sensors behind it. */
function LiveDetail({ id, st, theta, clock }: { id: string; st: StatusKey; theta: number; clock: number }) {
  const [asset, setAsset] = useState<Asset | null>(null)
  const [hist, setHist] = useState<Prediction[]>([])
  useEffect(() => {
    let live = true
    Promise.all([api<Asset>(`/v1/assets/${id}?explain=true`), api<{ history: Prediction[] }>(`/v1/assets/${id}/history`)])
      .then(([a, h]) => { if (live) { setAsset(a); setHist(h.history.slice(-120)) } })
      .catch(() => {})
    return () => { live = false }
  }, [id, clock])

  const p = asset?.asset_id === id ? asset.prediction : null
  if (!p) return <div className="p-5 text-[13px]" style={{ color: 'var(--muted)' }}>Loading {id}…</div>
  const wear = Math.max(0, Math.min(1, (120 - p.q50) / 120))

  const W = 360, CH = 120
  const x = (i: number) => (hist.length < 2 ? 0 : (i / (hist.length - 1)) * W)
  const y = (v: number) => CH - (Math.max(0, Math.min(125, v)) / 125) * CH
  const line = hist.map((h, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(h.q50).toFixed(1)}`).join(' ')
  const band = hist.map((h, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(h.hi).toFixed(1)}`).join(' ') + ' ' + hist.slice().reverse().map((h, i) => `L${x(hist.length - 1 - i).toFixed(1)} ${y(h.lo).toFixed(1)}`).join(' ') + ' Z'
  const gains = (asset?.explanation ?? []).slice(0, 4)
  const top = Math.max(1, ...gains.map(g => g.rul_gain_if_healthy))

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-4 px-5 pt-5">
        <div className="w-[72px] shrink-0"><Turbofan wear={wear} label={`${id} fan`} /></div>
        <div className="min-w-0 flex-1">
          <div className="mono text-[18px] font-medium">{id}</div>
          <div className="mt-1"><StatusChip s={st} /></div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4 px-5 pt-5">
        <div><div className="text-[12px] font-medium" style={{ color: 'var(--muted)' }}>Flights left</div><div className="mono text-[52px] font-medium leading-none">{Math.round(p.q50)}</div></div>
        <div><div className="text-[12px] font-medium" style={{ color: 'var(--muted)' }}>80% range</div><div className="mono mt-2 text-[22px]">{Math.round(p.lo)}–{Math.round(p.hi)}</div></div>
      </div>
      {asset?.recommendation && (
        <div className="mx-5 mt-5 rounded-lg p-4" style={{ background: 'var(--surface-2)', boxShadow: `inset 3px 0 0 ${STATUS[st].fill}` }}>
          <div className="text-[13px] font-semibold" style={{ color: STATUS[st].text }}>From the API</div>
          <p className="m-0 mt-1 text-[14px]">{asset.recommendation}</p>
        </div>
      )}
      {hist.length > 1 && (
        <figure className="m-0 px-5 pt-5">
          <figcaption className="mb-2 flex justify-between text-[12px]" style={{ color: 'var(--muted)' }}><span>Every estimate the model made</span><span className="mono">last {hist.length} flights</span></figcaption>
          <svg viewBox={`0 0 ${W} ${CH}`} className="block h-auto w-full" role="img" aria-label={`${id}: best estimate moved from ${Math.round(hist[0].q50)} to ${Math.round(p.q50)} flights left`}>
            <line x1="0" x2={W} y1={y(theta)} y2={y(theta)} stroke="var(--bad-fill)" strokeDasharray="4 4" />
            <path d={band} fill="var(--accent-fill)" opacity="0.22" />
            <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" />
          </svg>
        </figure>
      )}
      {gains.length > 0 && (
        <div className="px-5 pb-5 pt-5">
          <div className="text-[12px] font-medium" style={{ color: 'var(--muted)' }}>Why: flights it would gain if this sensor looked healthy</div>
          <div className="mt-2.5 flex flex-col gap-2.5">
            {gains.map(g => (
              <div key={g.sensor}>
                <div className="flex justify-between gap-2 text-[13px]"><span>{SENSOR_NAMES[g.sensor] ?? g.sensor}</span><span className="mono">+{g.rul_gain_if_healthy.toFixed(1)}</span></div>
                <div className="mt-1 h-1.5 rounded-full" style={{ background: 'var(--surface-2)' }}><div className="h-1.5 rounded-full" style={{ width: `${(g.rul_gain_if_healthy / top) * 100}%`, background: 'var(--warn-fill)' }} /></div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}