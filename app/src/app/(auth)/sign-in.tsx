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
  const { requestSignInCode } = useSession()

  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const canSubmit = email.trim().includes('@') && !busy

  async function submit() {
    if (!canSubmit) return
    setBusy(true)
    setError(null)

    const { error: failure } = await requestSignInCode(email)
    setBusy(false)

    if (failure) {
      haptic.error()
      setError(failure)
      return
    }
    haptic.medium()
    router.push({ pathname: '/verify', params: { email: email.trim(), mode: 'signin' } })
  }

  return (
    <Screen center>
      <View style={{ gap: space.sm }}>
        <Text style={[type.display, { color: colors.ink }]}>Anmelden</Text>
        <Text style={[type.body, { color: colors.inkMuted }]}>
          Wir schicken dir einen Code — kein Passwort nötig.
        </Text>
      </View>

      <TextField
        label="E-Mail"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="go"
        onSubmitEditing={submit}
      />

      <FormError message={error} />

      <View style={{ gap: space.sm }}>
        <Button label="Code anfordern" onPress={submit} loading={busy} disabled={!canSubmit} />
        <Button
          label="Noch kein Konto? Registrieren"
          variant="link"
          onPress={() => router.push('/sign-up')}
        />
      </View>
    </Screen>
  )
}
