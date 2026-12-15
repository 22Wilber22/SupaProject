/**
 * Tokens de color de la marca. Única fuente para el código TS/TSX
 * (Leaflet, SVG inline). `src/styles.css` declara los mismos valores
 * en `:root` como `--color-*`; `theme.test.ts` verifica que coincidan.
 */
export const theme = {
  primary: '#243bd6',
  primaryStrong: '#2033b2',
  accent: '#ff873d',
  night: '#0c1634',
  bg: '#f5f7ff',
  surface: '#ffffff',
  surfaceAlt: '#e7edfc',
  text: '#101b41',
  muted: '#465273',
  chip: '#e2eaff',
  border: '#d0d9ef',
  borderInput: '#bdc9e5',
  borderRole: '#afbbd9',
  borderChip: '#aebefa',
  surfaceDark: '#19284c',
  textDark: '#cedafb',
  labelDark: '#e3ebff',
  eyebrowDark: '#aecaff',
  borderDark: '#445681',
  btnDark: '#354aab',
  btnDarkSecondary: '#35486e',
  inputDark: '#172347',
  placeholderDark: '#b7c7eb',
  routeAlt: '#2f5fd0',
  user: '#2563eb',
  userText: '#1d4ed8',
  focus: '#0284c7',
  etaBg: '#f3f6ff',
  etaBgStale: '#f1f4ff',
  // Estados (no son marca)
  live: '#36d996',
  off: '#64748b',
  etaIdle: '#94a3b8',
  busStale: '#7784a0',
  simBg: '#fae6a3',
  simText: '#634500',
  okText: '#14532d',
  errorBg: '#fee2e2',
  errorText: '#7f1d1d',
  errorDarkBg: '#3b2a2a',
  errorDarkBorder: '#7f3b3b',
  errorDarkText: '#ffd9d6',
} as const

export type ThemeToken = keyof typeof theme

/** `primaryStrong` → `--color-primary-strong` */
export function cssVarName(token: ThemeToken): string {
  return `--color-${token.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`
}

/** `#0e5e63` → `14, 94, 99` (para `rgba(var(--color-x-rgb), a)`) */
export function hexToRgbTriplet(hex: string): string {
  const clean = hex.replace('#', '')
  return [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16)).join(', ')
}
