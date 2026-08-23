import type { ReactNode } from 'react'
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { colors, size, space } from '@/theme'

/**
 * Every screen's outer frame: safe area, the 20pt screen margin from
 * docs/DESIGN.md §4, and a 600pt content cap so tablets stay intimate.
 * Vertical rhythm belongs to the caller's `gap`, never to stray margins.
 */
export function Screen({
  children,
  center = false,
  scroll = true,
  footer,
}: {
  children: ReactNode
  /** Vertically centre the content — for the short auth screens. */
  center?: boolean
  scroll?: boolean
  /** Pinned to the bottom above the safe area, e.g. a primary action. */
  footer?: ReactNode
}) {
  const insets = useSafeAreaInsets()

  const content = (
    <View style={{ width: '100%', maxWidth: size.maxContent, alignSelf: 'center', gap: space.lg }}>
      {children}
    </View>
  )

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.surface }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {scroll ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: center ? 'center' : 'flex-start',
            paddingHorizontal: space.screen,
            paddingTop: insets.top + space.lg,
            paddingBottom: space.xl,
          }}
        >
          {content}
        </ScrollView>
      ) : (
        <View
          style={{
            flex: 1,
            justifyContent: center ? 'center' : 'flex-start',
            paddingHorizontal: space.screen,
            paddingTop: insets.top + space.lg,
          }}
        >
          {content}
        </View>
      )}

      {footer ? (
        <View
          style={{
            paddingHorizontal: space.screen,
            paddingBottom: insets.bottom + space.md,
            paddingTop: space.md,
            width: '100%',
            maxWidth: size.maxContent,
            alignSelf: 'center',
          }}
        >
          {footer}
        </View>
      ) : null}
    </KeyboardAvoidingView>
  )
}
