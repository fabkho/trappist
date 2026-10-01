/**
 * Every sentence the screens show, German and "du" (docs/DESIGN.md §8). Error
 * sentences are not here: they live in app/data/auth.ts next to the calls that
 * raise them, where the test suite checks their exact wording.
 */
export const de = {
  app: {
    name: 'Trappist',
  },

  signIn: {
    intro: 'Schön, dass du da bist. Gib deine E-Mail-Adresse ein, wir schicken dir einen Code.',
    emailLabel: 'E-Mail-Adresse',
    emailPlaceholder: 'hallo@beispiel.de',
    submit: 'Weiter',
    configMissing: (key: string) => `Fehlt: ${key} (web/.env)`,
    configInvalidUrl: (url: string) => `Ungültige URL: ${url}`,
  },

  signUp: {
    title: 'Neu dabei',
    intro: (email: string) => `Zu ${email} gibt es noch kein Konto.`,
    hint: 'Mit einem Einladungscode bist du gleich dabei.',
    inviteLabel: 'Einladungscode',
    invitePlaceholder: 'z. B. RETREAT26',
    inviteHint: 'Den Code bekommst du von der Organisatorin.',
    // In pieces because the middle one is a link. Trappist has no terms of use
    // yet, so the checkbox covers the privacy policy alone; the terms join it
    // with its own legal pages (#22).
    terms: {
      before: 'Ich habe die ',
      privacy: 'Datenschutzerklärung',
      after: ' gelesen und stimme ihr zu.',
    },
    submit: 'Code anfordern',
    changeEmail: 'Andere E-Mail',
  },

  verify: {
    title: 'Dein Code',
    sentTo: (email: string) => `Wir haben dir einen Code an ${email} geschickt.`,
    codeLabel: 'Sechsstelliger Code',
    resend: 'Code noch einmal senden',
    resendIn: (seconds: number) => `Neuer Code in ${seconds} s`,
    changeEmail: 'Andere E-Mail',
  },

  home: {
    signedInAs: (email: string) => `Angemeldet als ${email}`,
    next: 'Dein Profil richten wir als Nächstes ein.',
    signOut: 'Abmelden',
  },
}
