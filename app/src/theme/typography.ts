/** Trappist type scale — docs/DESIGN.md §3, reconciled with docs/stitch-design.md. */
export const fonts = {
  serif: { 500: 'Newsreader_500Medium', 600: 'Newsreader_600SemiBold', italic: 'Newsreader_500Medium_Italic' },
  sans: { 400: 'Manrope_400Regular', 500: 'Manrope_500Medium', 600: 'Manrope_600SemiBold' },
} as const

export const type = {
  display:    { fontFamily: fonts.serif[600], fontSize: 32, lineHeight: 40, letterSpacing: -0.3 },
  title:      { fontFamily: fonts.serif[500], fontSize: 24, lineHeight: 32 },
  heading:    { fontFamily: fonts.serif[500], fontSize: 20, lineHeight: 28 },
  body:       { fontFamily: fonts.sans[400], fontSize: 17, lineHeight: 24 },
  bodyStrong: { fontFamily: fonts.sans[600], fontSize: 17, lineHeight: 24 },
  label:      { fontFamily: fonts.sans[500], fontSize: 15, lineHeight: 20 },
  caption:    { fontFamily: fonts.sans[400], fontSize: 13, lineHeight: 18 },
  overline:   { fontFamily: fonts.sans[600], fontSize: 12, lineHeight: 16, letterSpacing: 1.2, textTransform: 'uppercase' as const },
  /** Numbers: ages, counts, timestamps — tabular figures. */
  stats:      { fontFamily: fonts.sans[400], fontSize: 17, lineHeight: 24, fontVariant: ['tabular-nums'] as const },
} as const
