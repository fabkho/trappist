import { Text, View } from 'react-native'
import { MotiView } from 'moti'
import { useRouter } from 'expo-router'
import { Screen } from '@/components/ui/Screen'
import { Button } from '@/components/ui/Button'
import { colors, space, timing, type } from '@/theme'

export default function Welcome() {
  const router = useRouter()

  return (
    <Screen
      center
      scroll={false}
      footer={
        <View style={{ gap: space.sm }}>
          <Button label="Konto erstellen" onPress={() => router.push('/sign-up')} />
          <Button label="Ich habe schon ein Konto" variant="link" onPress={() => router.push('/sign-in')} />
        </View>
      }
    >
      <MotiView
        from={{ opacity: 0, translateY: 12 }}
        animate={{ opacity: 1, translateY: 0 }}
        transition={{ type: 'timing', ...timing.gentle }}
        style={{ gap: space.md }}
      >
        <Text style={[type.display, { color: colors.ink }]}>Trappist</Text>
        <Text style={[type.body, { color: colors.inkMuted }]}>
          Der private Kreis für unsere Buch-Wochenenden. Finde heraus, wer noch dabei ist, wer in
          deiner Nähe wohnt und was sie gerade lesen.
        </Text>
        <Text style={[type.caption, { color: colors.inkFaint }]}>
          Du brauchst einen Einladungscode von der Organisatorin.
        </Text>
      </MotiView>
    </Screen>
  )
}
