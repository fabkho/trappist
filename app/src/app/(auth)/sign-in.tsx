import { useState } from 'react'
import { Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Screen } from '@/components/ui/Screen'
import { Button } from '@/components/ui/Button'
import { TextField, FormError } from '@/components/ui/TextField'
import { useSession } from '@/ctx/session'
import { haptic } from '@/hooks/useHaptic'
import { colors, space, type } from '@/theme'

export default function SignIn() {
  const router = useRouter()
  const { signIn } = useSession()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const canSubmit = email.trim().length > 0 && password.length > 0 && !busy

  async function submit() {
    if (!canSubmit) return
    setBusy(true)
    setError(null)

    const { error: failure } = await signIn(email, password)
    setBusy(false)

    if (failure) {
      haptic.error()
      setError(failure)
    }
    // On success the root navigator swaps groups; no navigation needed here.
  }

  return (
    <Screen center>
      <View style={{ gap: space.sm }}>
        <Text style={[type.display, { color: colors.ink }]}>Anmelden</Text>
        <Text style={[type.body, { color: colors.inkMuted }]}>Schön, dass du wieder da bist.</Text>
      </View>

      <View style={{ gap: space.md }}>
        <TextField
          label="E-Mail"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          returnKeyType="next"
        />
        <TextField
          label="Passwort"
          value={password}
          onChangeText={setPassword}
          secureToggle
          autoCapitalize="none"
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={submit}
        />
      </View>

      <FormError message={error} />

      <View style={{ gap: space.sm }}>
        <Button label="Anmelden" onPress={submit} loading={busy} disabled={!canSubmit} />
        <Button
          label="Passwort vergessen?"
          variant="link"
          onPress={() => router.push('/forgot-password')}
        />
      </View>

      <Button label="Noch kein Konto? Registrieren" variant="link" onPress={() => router.push('/sign-up')} />
    </Screen>
  )
}
