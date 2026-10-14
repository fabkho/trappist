/**
 * Every sentence the screens show, German and "du" (docs/DESIGN.md §8). Error
 * sentences are not here: they live in app/data/auth.ts next to the calls that
 * raise them, where the test suite checks their exact wording.
 */
export const de = {
  // The public name (docs/DESIGN.md §6); "Trappist" is only the repo's.
  app: {
    name: 'Bookretreats',
    tagline: 'with Nina',
  },

  signIn: {
    title: 'Anmelden',
    intro: 'Schön, dass du da bist. Gib deine E-Mail-Adresse ein, wir schicken dir einen Code.',
    emailLabel: 'E-Mail-Adresse',
    emailPlaceholder: 'hallo@beispiel.de',
    submit: 'Weiter',
    // At the foot of the way in, beside the privacy policy: how a stranger gets an account.
    invited: 'Mit dem Einladungscode für dein Wochenende kommst du dazu.',
    configMissing: (key: string) => `Fehlt: ${key} (web/.env)`,
    configInvalidUrl: (url: string) => `Ungültige URL: ${url}`,
  },

  signUp: {
    title: 'Neu dabei',
    intro: (email: string) => `Zu ${email} gibt es noch kein Konto.`,
    hint: 'Mit einem Einladungscode bist du gleich dabei.',
    inviteLabel: 'Einladungscode',
    invitePlaceholder: 'z. B. RETREAT26',
    inviteHint: 'Den Code für dein Wochenende bekommst du von der Organisatorin. Er bringt dein Wochenende gleich mit.',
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
    // Under the resend pill: the codes still land in the spam folder while the sending domain has
    // no reputation, so the line points there. A "Kein Spam" click is the signal that gets them
    // out of it, which is why the sentence asks for exactly that.
    spamHint:
      'Kein Code bekommen? Schau auch im Spam-Ordner nach – und markiere die Mail als „Kein Spam“, dann kommt sie künftig direkt an.',
  },
}
