import { Text, View } from 'react-native'
import { MotiView } from 'moti'
import { useRouter } from 'expo-router'
import { Screen } from '@/components/ui/Screen'
import { Button } from '@/components/ui/Button'
import { strings } from '@/strings'
import { colors, space, timing, type } from '@/theme'

const t = strings.auth.welcome

export default function Welcome() {
  const router = useRouter()

  return (
    <Screen
      center
      scroll={false}
      footer={
        <View style={{ gap: space.sm }}>
          <Button label={t.signUp} onPress={() => router.push('/sign-up')} />
          <Button label={t.signIn} variant="link" onPress={() => router.push('/sign-in')} />
        </View>
      }
    >
      <MotiView
        from={{ opacity: 0, translateY: 12 }}
        animate={{ opacity: 1, translateY: 0 }}
        transition={{ type: 'timing', ...timing.gentle }}
        style={{ gap: space.md }}
      >
        <Text style={[type.display, { color: colors.ink }]}>{t.title}</Text>
        <Text style={[type.body, { color: colors.inkMuted }]}>{t.body}</Text>
        <Text style={[type.caption, { color: colors.inkFaint }]}>{t.note}</Text>
      </MotiView>
    </Screen>
  )
}
