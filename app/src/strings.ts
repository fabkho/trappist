/**
 * Every user-facing word in the app, grouped by screen or feature.
 *
 * The group is German and stays German (SPEC.md §2), so there is no locale
 * lookup, no i18n runtime and no English scaffold — just one file to open when
 * the wording needs a second opinion. Sentences that carry a value are
 * functions, so the whole sentence stays readable here rather than being
 * assembled from fragments at the call site.
 */
export const strings = {
  auth: {
    welcome: {
      title: 'Trappist',
      body: 'Der private Kreis für unsere Buch-Wochenenden. Finde heraus, wer noch dabei ist, wer in deiner Nähe wohnt und was sie gerade lesen.',
      note: 'Du brauchst einen Einladungscode von der Organisatorin.',
      signUp: 'Konto erstellen',
      signIn: 'Ich habe schon ein Konto',
    },

    signIn: {
      title: 'Anmelden',
      subtitle: 'Wir schicken dir einen Code — kein Passwort nötig.',
      email: 'E-Mail',
      submit: 'Code anfordern',
      toSignUp: 'Noch kein Konto? Registrieren',
    },

    signUp: {
      title: 'Konto erstellen',
      subtitle: 'Mit dem Code aus deiner Einladung. Ein Passwort brauchst du nicht.',
      inviteCode: 'Einladungscode',
      inviteCodeHint: 'Steht in der Nachricht von der Organisatorin.',
      name: 'Name',
      email: 'E-Mail',
      emailHint: 'Hierhin schicken wir deinen Anmelde-Code.',
      consent: 'Ich stimme den Nutzungsbedingungen und der Datenschutzerklärung zu.',
      consentAccept: 'Zustimmen',
      consentAccepted: 'Zugestimmt',
      submit: 'Code anfordern',
      toSignIn: 'Ich habe schon ein Konto',
      missingInviteCode: 'Ohne Einladungscode geht es leider nicht.',
      missingName: 'Bitte gib deinen Namen ein.',
      invalidEmail: 'Bitte gib eine gültige E-Mail-Adresse ein.',
      missingConsent: 'Bitte stimme den Nutzungsbedingungen und der Datenschutzerklärung zu.',
    },

    verify: {
      title: 'Code eingeben',
      sentTo: (email: string) => `Wir haben dir sechs Ziffern an ${email} geschickt.`,
      signUpNote: 'Damit ist dein Konto fertig — danach geht es zu deinem Profil.',
      code: 'Code',
      codePlaceholder: '000000',
      submit: 'Bestätigen',
      resend: 'Code erneut schicken',
      resent: 'Neuer Code ist unterwegs',
      changeEmail: 'Andere E-Mail verwenden',
    },

    /** Failures a member can actually hit, resolved in ctx/session.tsx. */
    errors: {
      inviteCodeRequired: 'Bitte gib deinen Einladungscode ein.',
      inviteCodeInvalid: 'Diesen Einladungscode kennen wir nicht.',
      inviteCodeExpired: 'Dieser Einladungscode ist abgelaufen.',
      inviteCodeExhausted: 'Dieser Einladungscode wurde bereits verwendet.',
      noAccount:
        'Zu dieser E-Mail gibt es noch kein Konto. Registriere dich mit deinem Einladungscode.',
      codeInvalidOrExpired: 'Der Code stimmt nicht oder ist nicht mehr gültig. Fordere einen neuen an.',
      rateLimited: 'Zu viele Versuche. Bitte warte einen Moment.',
      unknown: 'Da ist etwas schiefgegangen. Bitte versuch es noch einmal.',
    },
  },

  home: {
    title: 'Angemeldet',
    note: 'Profil-Assistent und Karte kommen in M1 und M2.',
    playground: 'Motion-Playground',
    signOut: 'Abmelden',
  },

  playground: {
    title: 'Trappist',
    caption: 'Settling paper — Motion-Playground.',
  },

  /** Shared form controls (components/ui/TextField.tsx). */
  textField: {
    reveal: 'Anzeigen',
    hide: 'Verbergen',
    revealPassword: 'Passwort anzeigen',
    hidePassword: 'Passwort verbergen',
  },
} as const
