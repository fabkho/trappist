import { ActivityIndicator, Pressable, Text, View } from 'react-native'
import { MotiView } from 'moti'
import { useState } from 'react'
import { colors, radius, size, space, timing, type } from '@/theme'
import { haptic } from '@/hooks/useHaptic'

type Variant = 'primary' | 'quiet' | 'link'

/**
 * Press feedback is scale 0.97 over `quick` (docs/MOTION.md §Vocabulary).
 * Buttons never bounce — only avatars do — so this stays on timing, not spring.
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
}: {
  label: string
  onPress: () => void
  variant?: Variant
  loading?: boolean
  disabled?: boolean
}) {
  const [pressed, setPressed] = useState(false)
  const inactive = disabled || loading

  if (variant === 'link') {
    return (
      <Pressable
        onPress={() => {
          haptic.light()
          onPress()
        }}
        disabled={inactive}
        hitSlop={space.sm}
        style={{ alignSelf: 'center', paddingVertical: space.sm }}
      >
        <Text style={[type.label, { color: inactive ? colors.inkFaint : colors.accent }]}>{label}</Text>
      </Pressable>
    )
  }

  const isPrimary = variant === 'primary'

  return (
    <Pressable
      onPress={() => {
        haptic.light()
        onPress()
      }}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
    >
      <MotiView
        animate={{ scale: pressed && !inactive ? 0.97 : 1 }}
        transition={{ type: 'timing', ...timing.quick }}
        style={{
          height: size.button,
          borderRadius: radius.pill,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: space.sm,
          backgroundColor: isPrimary
            ? inactive
              ? colors.surfaceHigh
              : colors.accent
            : colors.surfaceLow,
        }}
      >
        {loading ? (
          <ActivityIndicator color={isPrimary ? colors.onAccent : colors.ink} />
        ) : (
          <Text
            style={[
              type.label,
              { color: isPrimary ? (inactive ? colors.inkFaint : colors.onAccent) : colors.ink },
            ]}
          >
            {label}
          </Text>
        )}
      </MotiView>
    </Pressable>
  )
}

/** Hairline rule with a centred caption — "Oder weiter mit". */
export function Divider({ label }: { label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <View style={{ flex: 1, height: 0.5, backgroundColor: colors.outline }} />
      <Text style={[type.caption, { color: colors.inkFaint }]}>{label}</Text>
      <View style={{ flex: 1, height: 0.5, backgroundColor: colors.outline }} />
    </View>
  )
}
