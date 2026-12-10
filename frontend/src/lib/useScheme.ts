export type Scheme = 'light' | 'dark'

// Canvas/WebGL components need real hex colours, so mirror the CSS tokens here.
const NAVY = { ink: '#fefcfb', muted: '#a9adb9', surface: '#05173f', rule: '#034078', accent: '#1282a2', good: '#1282a2', warn: '#f2b84b', bad: '#e8673a', bg: '#0a1128' }
export const PALETTE = {
  light: NAVY,
  dark: NAVY,
}

// The app uses one navy scheme for every viewer, so components that take a theme always get "dark".
export function useScheme(): Scheme {
  return 'dark'
}