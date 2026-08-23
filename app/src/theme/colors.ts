/** Trappist palette — see docs/DESIGN.md §2. Light mode only (v1). */
export const colors = {
  surface: '#F9F7F4',
  surfaceLowest: '#FFFFFF',
  surfaceLow: '#F3F0EC',
  surfaceContainer: '#ECE8E3',
  surfaceHigh: '#E5E0DA',

  ink: '#1C1A18',
  inkMuted: '#504441',
  inkFaint: '#827470',
  outline: '#D4C3BE',

  accent: '#442A22',
  onAccent: '#FFFFFF',
  accentSoft: '#FFDBD0',
  onAccentSoft: '#2C160E',

  success: '#4A6361',
  successSoft: '#CDE8E5',
  error: '#BA1A1A',
  errorSoft: '#FFDAD6',

  mapWater: '#E3E8E7',
} as const

/** Deterministic initials-avatar fills (docs/DESIGN.md §2). */
export const avatarPalette = [
  '#D4ADA1', '#E1C299', '#A0BAB7', '#CFC5B8', '#E7BDB1', '#C9B8A8',
] as const

export const shadow = {
  card: { shadowColor: '#1C1A18', shadowOpacity: 0.06, shadowRadius: 20, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  chrome: { shadowColor: '#1C1A18', shadowOpacity: 0.10, shadowRadius: 24, shadowOffset: { width: 0, height: 6 }, elevation: 6 },
} as const
