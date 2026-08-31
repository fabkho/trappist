import { useState } from 'react'
import { Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Screen } from '@/components/ui/Screen'
import { Button } from '@/components/ui/Button'
import { TextField, FormError } from '@/components/ui/TextField'
import { useSession } from '@/ctx/session'
import { haptic } from '@/hooks/useHaptic'
import { strings } from '@/strings'
import { colors, space, type } from '@/theme'

const t = strings.auth.signUp

export default function SignUp() {
  const router = useRouter()
  const { requestSignUpCode } = useSession()

  const [inviteCode, setInviteCode] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [accepted, setAccepted] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({})
  const [busy, setBusy] = useState(false)

  function validate() {
    const next: Record<string, string | null> = {}
    if (inviteCode.trim().length === 0) next.inviteCode = t.missingInviteCode
    if (name.trim().length < 2) next.name = t.missingName
    if (!email.includes('@')) next.email = t.invalidEmail
    setFieldErrors(next)
    return Object.keys(next).length === 0
  }

  async function submit() {
    if (busy) return
    setError(null)

    if (!validate()) {
      haptic.error()
      return
    }
    if (!accepted) {
      haptic.error()
      setError(t.missingConsent)
      return
    }

    setBusy(true)
    const { error: failure } = await requestSignUpCode({ email, name, inviteCode })
    setBusy(false)

    if (failure) {
      haptic.error()
      setError(failure)
      return
    }
    haptic.medium()
    router.push({ pathname: '/verify', params: { email: email.trim(), mode: 'signup' } })
  }

  return (
    <Screen>
      <View style={{ gap: space.sm }}>
        <Text style={[type.display, { color: colors.ink }]}>{t.title}</Text>
        <Text style={[type.body, { color: colors.inkMuted }]}>{t.subtitle}</Text>
      </View>

      <View style={{ gap: space.md }}>
        <TextField
          label={t.inviteCode}
          value={inviteCode}
          onChangeText={setInviteCode}
          error={fieldErrors.inviteCode}
          autoCapitalize="characters"
          autoCorrect={false}
          hint={t.inviteCodeHint}
        />
        <TextField
          label={t.name}
          value={name}
          onChangeText={setName}
          error={fieldErrors.name}
          autoComplete="name"
          textContentType="name"
        />
        <TextField
          label={t.email}
          value={email}
          onChangeText={setEmail}
          error={fieldErrors.email}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          hint={t.emailHint}
        />
      </View>

      <Consent accepted={accepted} onToggle={() => setAccepted((a) => !a)} />

      <FormError message={error} />

      <View style={{ gap: space.sm }}>
        <Button label={t.submit} onPress={submit} loading={busy} />
        <Button label={t.toSignIn} variant="link" onPress={() => router.push('/sign-in')} />
      </View>
    </Screen>
  )
}

/** Terms + privacy acceptance (spec 4.1 U3). Links land in M4 with the legal pages. */
function Consent({ accepted, onToggle }: { accepted: boolean; onToggle: () => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
      <Button
        label={accepted ? t.consentAccepted : t.consentAccept}
        variant="quiet"
        onPress={onToggle}
      />
      <Text style={[type.caption, { color: colors.inkMuted, flex: 1 }]}>{t.consent}</Text>
    </View>
  )
}
