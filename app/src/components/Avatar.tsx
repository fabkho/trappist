import { Pressable, Text, View, type ViewStyle } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring } from 'react-native-reanimated'
import { avatarPalette, colors, fonts, move, size } from '@/theme'
import { useMotion } from '@/hooks/useMotion'
import { haptic } from '@/hooks/useHaptic'

type Props = {
  name: string
  id: string
  size?: keyof typeof size.avatar
  own?: boolean
  onPress?: () => void
  style?: ViewStyle
}

function fillFor(id: string) {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return avatarPalette[h % avatarPalette.length]
}

/** Circle avatar with initials fallback and the "Pop" move on press (the only spring in the app). */
export function Avatar({ name, id, size: s = 'md', own, onPress, style }: Props) {
  const d = size.avatar[s]
  const scale = useSharedValue(1)
  const motion = useMotion()
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }))

  const pop = () => {
    haptic.light()
    const peak = 1 + (move.pop.scale - 1) * motion.scale
    scale.value = withSequence(withSpring(peak, motion.spring.avatar), withSpring(1, motion.spring.avatar))
    onPress?.()
  }

  const initials = name.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase()

  return (
    <Pressable onPress={onPress ? pop : undefined} hitSlop={8}>
      <Animated.View
        style={[
          {
            width: d, height: d, borderRadius: d / 2,
            backgroundColor: fillFor(id),
            alignItems: 'center', justifyContent: 'center',
            borderWidth: 2, borderColor: colors.surfaceLowest,
          },
          own && { outlineWidth: 2, outlineColor: colors.accent, outlineStyle: 'solid' },
          animated,
          style,
        ]}
      >
        <Text style={{ fontFamily: fonts.serif[500], fontSize: d * 0.38, color: colors.ink }}>{initials}</Text>
      </Animated.View>
    </Pressable>
  )
}
