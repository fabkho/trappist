import { useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Screen } from '@/components/ui/Screen'
import { Button } from '@/components/ui/Button'
import { TextField, FormError } from '@/components/ui/TextField'
import { useSession } from '@/ctx/session'
import { haptic } from '@/hooks/useHaptic'
import { colors, space, type } from '@/theme'

const CODE_LENGTH = 6

/**
 * Shared by signing in and signing up — by the time we are here the account
 * exists either way, and all that is left is proving the address.
 */
export default function Verify() {
  const router = useRouter()
  const { email, mode } = useLocalSearchParams<{ email: string; mode?: string }>()
  const { verifyCode, requestSignInCode } = useSession()

  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [resent, setResent] = useState(false)

  async function submit() {
    if (busy || code.length !== CODE_LENGTH) return
    setBusy(true)
    setError(null)

    const { error: failure } = await verifyCode(email, code)
    setBusy(false)

    if (failure) {
      haptic.error()
      setError(failure)
      setCode('')
      return
    }
    haptic.success()
    // The root navigator swaps groups once the session lands.
  }

  // Six digits is the whole form; making them press a button as well is a step
  // for its own sake.
  useEffect(() => {
    if (code.length === CODE_LENGTH) submit()
  }, [code])

  async function resend() {
    const { error: failure } = await requestSignInCode(email)
    if (failure) {
      haptic.error()
      setError(failure)
      return
    }
    haptic.success()
    setResent(true)
  }

  return (
    <Screen center>
      <View style={{ gap: space.sm }}>
        <Text style={[type.display, { color: colors.ink }]}>Code eingeben</Text>
        <Text style={[type.body, { color: colors.inkMuted }]}>
          Wir haben dir sechs Ziffern an {email} geschickt.
        </Text>
        {mode === 'signup' ? (
          <Text style={[type.caption, { color: colors.inkFaint }]}>
            Damit ist dein Konto fertig — danach geht es zu deinem Profil.
          </Text>
        ) : null}
      </View>

      <TextField
        label="Code"
        value={code}
        onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, CODE_LENGTH))}
        error={error}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        autoFocus
        maxLength={CODE_LENGTH}
        placeholder="000000"
      />

      <View style={{ gap: space.sm }}>
        <Button
          label="Bestätigen"
          onPress={submit}
          loading={busy}
          disabled={code.length !== CODE_LENGTH}
        />
        <Button
          label={resent ? 'Neuer Code ist unterwegs' : 'Code erneut schicken'}
          variant="link"
          onPress={resend}
          disabled={resent}
        />
        <Button label="Andere E-Mail verwenden" variant="link" onPress={() => router.back()} />
      </View>
    </Screen>
  )
}
