import { useState } from 'react'
import { Text, View } from 'react-native'
import { useRouter } from 'expo-router'
import { Screen } from '@/components/ui/Screen'
import { Button } from '@/components/ui/Button'
import { TextField, FormError } from '@/components/ui/TextField'
import { useSession } from '@/ctx/session'
import { haptic } from '@/hooks/useHaptic'
import { colors, space, type } from '@/theme'

const MIN_PASSWORD = 8

export default function SignUp() {
  const router = useRouter()
  const { signUp, resendConfirmation } = useSession()

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [accepted, setAccepted] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false)
  const [resent, setResent] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({})
  const [busy, setBusy] = useState(false)

  function validate() {
    const next: Record<string, string | null> = {}
    if (name.trim().length < 2) next.name = 'Bitte gib deinen Namen ein.'
    if (!email.includes('@')) next.email = 'Bitte gib eine gültige E-Mail-Adresse ein.'
    if (password.length < MIN_PASSWORD) next.password = `Mindestens ${MIN_PASSWORD} Zeichen.`
    if (inviteCode.trim().length === 0) next.inviteCode = 'Ohne Einladungscode geht es leider nicht.'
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
      setError('Bitte stimme den Nutzungsbedingungen und der Datenschutzerklärung zu.')
      return
    }

    setBusy(true)
    const { error: failure, needsConfirmation } = await signUp({ email, password, name, inviteCode })
    setBusy(false)

    if (failure) {
      haptic.error()
      setError(failure)
      return
    }
    haptic.success()

    // With confirmation enabled the account exists but there is no session, so
    // nothing else on screen would change. Say so explicitly.
    if (needsConfirmation) setAwaitingConfirmation(true)
  }

  async function resend() {
    const { error: failure } = await resendConfirmation(email)
    if (failure) {
      haptic.error()
      setError(failure)
      return
    }
    haptic.success()
    setResent(true)
  }

  if (awaitingConfirmation) {
    return (
      <Screen center>
        <View style={{ gap: space.sm }}>
          <Text style={[type.display, { color: colors.ink }]}>Fast geschafft</Text>
          <Text style={[type.body, { color: colors.inkMuted }]}>
            Wir haben dir eine E-Mail an {email.trim()} geschickt. Bestätige den Link darin und melde
            dich dann an.
          </Text>
          <Text style={[type.caption, { color: colors.inkFaint }]}>
            Nichts angekommen? Sieh auch im Spam-Ordner nach.
          </Text>
        </View>

        <FormError message={error} />

        <View style={{ gap: space.sm }}>
          <Button label="Zur Anmeldung" onPress={() => router.replace('/sign-in')} />
          <Button
            label={resent ? 'E-Mail erneut geschickt' : 'E-Mail erneut schicken'}
            variant="link"
            onPress={resend}
            disabled={resent}
          />
        </View>
      </Screen>
    )
  }

  return (
    <Screen>
      <View style={{ gap: space.sm }}>
        <Text style={[type.display, { color: colors.ink }]}>Konto erstellen</Text>
        <Text style={[type.body, { color: colors.inkMuted }]}>
          Mit dem Code aus deiner Einladung.
        </Text>
      </View>

      <View style={{ gap: space.md }}>
        <TextField
          label="Einladungscode"
          value={inviteCode}
          onChangeText={setInviteCode}
          error={fieldErrors.inviteCode}
          autoCapitalize="characters"
          autoCorrect={false}
          hint="Steht in der Nachricht von der Organisatorin."
        />
        <TextField
          label="Name"
          value={name}
          onChangeText={setName}
          error={fieldErrors.name}
          autoComplete="name"
          textContentType="name"
        />
        <TextField
          label="E-Mail"
          value={email}
          onChangeText={setEmail}
          error={fieldErrors.email}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
        />
        <TextField
          label="Passwort"
          value={password}
          onChangeText={setPassword}
          error={fieldErrors.password}
          secureToggle
          autoCapitalize="none"
          autoComplete="new-password"
          textContentType="newPassword"
          hint={`Mindestens ${MIN_PASSWORD} Zeichen.`}
        />
      </View>

      <Consent accepted={accepted} onToggle={() => setAccepted((a) => !a)} />

      <FormError message={error} />

      <View style={{ gap: space.sm }}>
        <Button label="Konto erstellen" onPress={submit} loading={busy} />
        <Button label="Ich habe schon ein Konto" variant="link" onPress={() => router.push('/sign-in')} />
      </View>
    </Screen>
  )
}

/** Terms + privacy acceptance (spec 4.1 U3). Links land in M4 with the legal pages. */
function Consent({ accepted, onToggle }: { accepted: boolean; onToggle: () => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
      <Button label={accepted ? 'Zugestimmt' : 'Zustimmen'} variant="quiet" onPress={onToggle} />
      <Text style={[type.caption, { color: colors.inkMuted, flex: 1 }]}>
        Ich stimme den Nutzungsbedingungen und der Datenschutzerklärung zu.
      </Text>
    </View>
  )
}
