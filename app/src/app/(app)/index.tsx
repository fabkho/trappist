import { Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Screen } from '@/components/ui/Screen'
import { Button } from '@/components/ui/Button'
import { useSession } from '@/ctx/session'
import { strings } from '@/strings'
import { colors, space, type } from '@/theme'

const t = strings.home

/**
 * Placeholder home. M1 replaces this with the profile wizard, M2 with the map.
 * It exists so the auth loop can be walked end to end.
 */
export default function Home() {
  const router = useRouter()
  const { session, signOut } = useSession()

  return (
    <Screen center>
      <View style={{ gap: space.sm }}>
        <Text style={[type.display, { color: colors.ink }]}>{t.title}</Text>
        <Text style={[type.body, { color: colors.inkMuted }]}>{session?.user.email}</Text>
        <Text style={[type.caption, { color: colors.inkFaint }]}>{t.note}</Text>
      </View>

      <View style={{ gap: space.sm }}>
        <Button label={t.playground} variant="quiet" onPress={() => router.push('/playground')} />
        <Button label={t.signOut} variant="link" onPress={signOut} />
      </View>
    </Screen>
  )
}
