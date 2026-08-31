import { useState } from 'react'
import { Pressable, Text, TextInput, View, type TextInputProps } from 'react-native'
import { MotiView } from 'moti'
import { strings } from '@/strings'
import { colors, radius, space, timing, type } from '@/theme'

const t = strings.textField

/**
 * One field, one rhythm: label, input, message. Spacing comes from `gap` so
 * fields stack identically wherever they are used.
 */
export function TextField({
  label,
  value,
  onChangeText,
  error,
  hint,
  secureToggle = false,
  ...input
}: {
  label: string
  value: string
  onChangeText: (v: string) => void
  error?: string | null
  hint?: string
  /** Show the reveal control for passwords. */
  secureToggle?: boolean
} & Omit<TextInputProps, 'value' | 'onChangeText' | 'style'>) {
  const [focused, setFocused] = useState(false)
  const [revealed, setRevealed] = useState(false)

  const borderColor = error ? colors.error : focused ? colors.accent : colors.outline

  return (
    <View style={{ gap: space.sm }}>
      <Text style={[type.label, { color: colors.inkMuted }]}>{label}</Text>

      {/* Shake is the only negative motion in the app (docs/MOTION.md). */}
      <MotiView
        key={error ? 'error' : 'ok'}
        from={error ? { translateX: -6 } : undefined}
        animate={{ translateX: 0 }}
        transition={{ type: 'timing', duration: 300 }}
      >
        <View style={{ justifyContent: 'center' }}>
          <TextInput
            value={value}
            onChangeText={onChangeText}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            secureTextEntry={secureToggle && !revealed}
            placeholderTextColor={colors.inkFaint}
            style={[
              type.body,
              {
                color: colors.ink,
                backgroundColor: colors.surfaceLowest,
                borderRadius: radius.md,
                borderWidth: 0.5,
                borderColor,
                paddingHorizontal: space.inputH,
                paddingVertical: space.inputV + 2,
                paddingRight: secureToggle ? space.xxl : space.inputH,
              },
            ]}
            {...input}
          />

          {secureToggle ? (
            <Pressable
              onPress={() => setRevealed((r) => !r)}
              hitSlop={space.sm}
              accessibilityRole="button"
              accessibilityLabel={revealed ? t.hidePassword : t.revealPassword}
              style={{ position: 'absolute', right: space.inputH }}
            >
              <Text style={[type.caption, { color: colors.inkMuted }]}>
                {revealed ? t.hide : t.reveal}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </MotiView>

      {error ? (
        <MotiView
          from={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ type: 'timing', ...timing.quick }}
        >
          <Text style={[type.caption, { color: colors.error }]}>{error}</Text>
        </MotiView>
      ) : hint ? (
        <Text style={[type.caption, { color: colors.inkFaint }]}>{hint}</Text>
      ) : null}
    </View>
  )
}

/** Form-level failure, above the submit button. */
export function FormError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <MotiView
      from={{ opacity: 0, translateY: 4 }}
      animate={{ opacity: 1, translateY: 0 }}
      transition={{ type: 'timing', ...timing.standard }}
      style={{
        backgroundColor: colors.errorSoft,
        borderRadius: radius.md,
        padding: space.md,
      }}
    >
      <Text style={[type.caption, { color: colors.error }]}>{message}</Text>
    </MotiView>
  )
}
