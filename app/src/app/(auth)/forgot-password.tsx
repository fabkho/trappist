import { useState } from 'react'
import { Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Screen } from '@/components/ui/Screen'
import { Button } from '@/components/ui/Button'
import { TextField, FormError } from '@/components/ui/TextField'
import { useSession } from '@/ctx/session'
import { haptic } from '@/hooks/useHaptic'
import { colors, space, type } from '@/theme'

export default function ForgotPassword() {
  const router = useRouter()
  const { requestPasswordReset } = useSession()

  const [email, setEmail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit() {
    if (busy || email.trim().length === 0) return
    setBusy(true)
    setError(null)

    const { error: failure } = await requestPasswordReset(email)
    setBusy(false)

    if (failure) {
      haptic.error()
      setError(failure)
      return
    }
    haptic.success()
    setSent(true)
  }

  return (
    <Screen center>
      <View style={{ gap: space.sm }}>
        <Text style={[type.display, { color: colors.ink }]}>Passwort vergessen</Text>
        <Text style={[type.body, { color: colors.inkMuted }]}>
          {sent
            ? 'Wenn es ein Konto zu dieser Adresse gibt, ist die E-Mail unterwegs.'
            : 'Wir schicken dir einen Link zum Zurücksetzen.'}
        </Text>
      </View>

      {sent ? null : (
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
      )}

      <FormError message={error} />

      <View style={{ gap: space.sm }}>
        {sent ? null : (
          <Button label="Link schicken" onPress={submit} loading={busy} disabled={email.trim().length === 0} />
        )}
        <Button label="Zurück zum Anmelden" variant="link" onPress={() => router.back()} />
      </View>
    </Screen>
  )
}
