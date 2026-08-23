/** Trappist type scale — see docs/DESIGN.md §3. Fonts loaded via @expo-google-fonts. */
export const fonts = {
  serif: { 500: 'Newsreader_500Medium', 600: 'Newsreader_600SemiBold', italic: 'Newsreader_500Medium_Italic' },
  sans: { 400: 'Manrope_400Regular', 500: 'Manrope_500Medium', 600: 'Manrope_600SemiBold' },
} as const

export const type = {
  display:    { fontFamily: fonts.serif[500], fontSize: 34, lineHeight: 38, letterSpacing: -0.5 },
  title:      { fontFamily: fonts.serif[500], fontSize: 26, lineHeight: 30, letterSpacing: -0.3 },
  heading:    { fontFamily: fonts.serif[600], fontSize: 20, lineHeight: 24 },
  body:       { fontFamily: fonts.sans[400], fontSize: 17, lineHeight: 24 },
  bodyStrong: { fontFamily: fonts.sans[600], fontSize: 17, lineHeight: 24 },
  label:      { fontFamily: fonts.sans[500], fontSize: 15, lineHeight: 20 },
  caption:    { fontFamily: fonts.sans[500], fontSize: 13, lineHeight: 18, letterSpacing: 0.1 },
  overline:   { fontFamily: fonts.sans[600], fontSize: 12, lineHeight: 16, letterSpacing: 0.8, textTransform: 'uppercase' as const },
} as const
