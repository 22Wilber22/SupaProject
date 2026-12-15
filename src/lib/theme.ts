/**
 * Tokens de color de la marca. Única fuente para el código TS/TSX
 * (Leaflet, SVG inline). `src/styles.css` declara los mismos valores
 * en `:root` como `--color-*`; `theme.test.ts` verifica que coincidan.
 */
export const theme = {
  primary: '#0e5e63',
  primaryStrong: '#0a4d52',
  accent: '#f2c14e',
  night: '#102f33',
  bg: '#f7f6f1',
  surface: '#ffffff',
  surfaceAlt: '#e8f0ee',
  text: '#10262a',
  muted: '#4a5b5d',
  chip: '#dcedea',
  border: '#d2dfdc',
  borderInput: '#b9ccc9',
  borderRole: '#a9bfbb',
  borderChip: '#a6cfc9',
  surfaceDark: '#173b40',
  textDark: '#cfe3e0',
  labelDark: '#e1eeec',
  eyebrowDark: '#a8dcd5',
  borderDark: '#2e5a5f',
  btnDark: '#0b4b4f',
  btnDarkSecondary: '#24555a',
  inputDark: '#1a4146',
  placeholderDark: '#a3c2be',
  routeAlt: '#2a8c8f',
  // Pin del usuario y destino: misma tinta que primary
  user: '#0e5e63',
  userText: '#0e5e63',
  focus: '#1f8a8f',
  etaBg: '#f0f5f3',
  etaBgStale: '#eef2f1',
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
