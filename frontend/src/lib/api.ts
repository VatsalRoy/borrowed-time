import { useEffect, useSyncExternalStore } from 'react'

/*
 * Connection to the Borrowed Time API (FastAPI on Hugging Face).
 * Set in frontend/.env.local for development and in Vercel's project settings for production:
 *   VITE_API_URL       e.g. https://vatsal-roy-29-borrowed-time.hf.space
 *   VITE_API_READ_KEY  the READ key. It is public by design: it can only read and step the demo fleet.
 * Never put the WRITE key in the frontend.
 * Without these two values every screen runs on its built-in demo data.
 */
export const API_URL = String(import.meta.env.VITE_API_URL ?? '').replace(/\/+$/, '')
const READ_KEY = String(import.meta.env.VITE_API_READ_KEY ?? '')
export const apiConfigured = API_URL !== '' && READ_KEY !== ''
export const API_DOCS_URL = API_URL ? `${API_URL}/docs` : ''

export async function api<T>(path: string, init: RequestInit = {}, timeoutMs = 15000): Promise<T> {
  const ctl = new AbortController()
  const timer = window.setTimeout(() => ctl.abort(), timeoutMs)
  try {
    const res = await fetch(API_URL + path, {
      ...init,
      signal: ctl.signal,
      headers: { 'X-API-Key': READ_KEY, ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...init.headers },
    })
    if (!res.ok) throw new Error(`${res.status}: ${(await res.text()).slice(0, 160)}`)
    return (await res.json()) as T
  } finally {
    window.clearTimeout(timer)
  }
}

/* ---------- shared connection status ---------- */
// off = not configured · checking = waking the server · live = answering · down = not reachable
export type Health = 'off' | 'checking' | 'live' | 'down'
let health: Health = apiConfigured ? 'checking' : 'off'
let started = false
const listeners = new Set<() => void>()
const setHealth = (h: Health) => { health = h; listeners.forEach(l => l()) }

/** Ask /health once. A sleeping free Space can take up to a minute to wake, hence the long timeout. */
export function checkHealth() {
  if (!apiConfigured) return
  setHealth('checking')
  api<{ status: string }>('/health', {}, 90000)
    .then(r => setHealth(r.status === 'ok' ? 'live' : 'down'))
    .catch(() => setHealth('down'))
}

export function useApiHealth(): Health {
  useEffect(() => { if (!started) { started = true; checkHealth() } }, [])
  return useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb) }, () => health)
}

/* ---------- response types ---------- */
export type ApiStatus = 'OK' | 'WATCH' | 'ALERT'
export type Prediction = { cycle: number; q10: number; q50: number; q90: number; lo: number; hi: number; p_fail: number; status: ApiStatus }
export type Asset = {
  asset_id: string; status: ApiStatus; closed: boolean; n_readings: number; last_cycle: number
  alert_cycle: number | null; prediction: Prediction | null; recommendation?: string
  outcome?: { kind: string; cycle: number } | null
  explanation?: { sensor: string; rul_gain_if_healthy: number }[]
}
export type DemoStats = { maintained_in_time: number; failed_after_alert: number; missed_failures: number; stream_ended: number; clock: number }
export type Fleet = {
  counts: Record<ApiStatus, number>; n_assets: number; assets: Asset[]
  config: { theta: number; k: number; lead: number }
  demo?: { fleet_size: number; stats: DemoStats; note: string }
}
export type DemoState = { fleet_size: number; stats: DemoStats; note: string }
export type Strategy = { cost_per_1k: number; failure_rate: number; premature_rate: number; mean_wasted: number; n: number; interval?: number }
export type Roi = {
  run_to_failure: Strategy; best_fixed: Strategy; model: Strategy; oracle: Strategy
  annual: { vs_best_fixed: { baseline_per_year: number; model_per_year: number; saving_per_year: number; saving_pct: number } }
  inputs: { theta: number; k: number; lead: number; n_engines: number }
}

/** NASA C-MAPSS sensor codes in plain words. */
export const SENSOR_NAMES: Record<string, string> = {
  s2: 'Low-pressure compressor outlet temperature', s3: 'High-pressure compressor outlet temperature',
  s4: 'Low-pressure turbine outlet temperature', s7: 'Compressor outlet total pressure', s8: 'Fan speed',
  s9: 'Core speed', s11: 'Compressor outlet static pressure', s12: 'Fuel flow ratio', s13: 'Corrected fan speed',
  s14: 'Corrected core speed', s15: 'Bypass ratio', s17: 'Bleed enthalpy', s20: 'High-pressure turbine coolant bleed',
  s21: 'Low-pressure turbine coolant bleed',
}