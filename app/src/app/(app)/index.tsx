import { Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Screen } from '@/components/ui/Screen'
import { Button } from '@/components/ui/Button'
import { useSession } from '@/ctx/session'
import { colors, space, type } from '@/theme'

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
        <Text style={[type.display, { color: colors.ink }]}>Angemeldet</Text>
        <Text style={[type.body, { color: colors.inkMuted }]}>{session?.user.email}</Text>
        <Text style={[type.caption, { color: colors.inkFaint }]}>
          Profil-Assistent und Karte kommen in M1 und M2.
        </Text>
      </View>

      <View style={{ gap: space.sm }}>
        <Button label="Motion-Playground" variant="quiet" onPress={() => router.push('/playground')} />
        <Button label="Abmelden" variant="link" onPress={signOut} />
      </View>
    </Screen>
  )
}
