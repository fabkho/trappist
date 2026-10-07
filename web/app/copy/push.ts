/**
 * Push notifications on this device (#18): the row in Einstellungen and the
 * one gentle prompt in the Inbox, and the offer at the end of sign-up. German, "du" (docs/DESIGN.md §9). What the
 * notifications themselves say is the push function's
 * (supabase/functions/push/payload.ts); docs/parity.md lists both.
 */
export const push = {
  device: {
    title: 'Auf diesem Gerät',
    on: 'Benachrichtigungen sind an.',
    off: 'Erfahre gleich, wenn dir jemand schreibt oder sich mit dir verbinden möchte, auch wenn die App zu ist.',
    enable: 'Benachrichtigungen aktivieren',
    disable: 'Auf diesem Gerät ausschalten',
    install: 'Auf dem iPhone geht das nur in der App vom Home-Bildschirm.',
    installHow:
      'Öffne Bookretreats in Safari, tippe auf „Teilen“ und dann auf „Zum Home-Bildschirm“. In der App schaltest du Benachrichtigungen dann hier ein.',
    unsupported: 'Dieser Browser kann keine Benachrichtigungen empfangen.',
    blocked: 'Benachrichtigungen sind für Bookretreats in den Einstellungen ausgeschaltet.',
    blockedHowIos: 'Erlauben kannst du sie wieder in den Einstellungen deines iPhones unter „Mitteilungen“ › „Bookretreats“.',
    blockedHowOther:
      'Erlauben kannst du sie wieder in den Einstellungen deines Browsers: Tippe auf das Symbol links neben der Adresse und dann auf „Berechtigungen“ › „Benachrichtigungen“.',
    loading: 'Benachrichtigungen auf diesem Gerät',
    /** The row's own value in Einstellungen (layout C); the sentence above stands under the group. */
    state: {
      on: 'An',
      off: 'Aus',
      install: 'Nur in der App',
      unsupported: 'Nicht möglich',
      blocked: 'Blockiert',
    },
    /** The row's one action, beside its value. */
    turnOn: 'Einschalten',
    turnOff: 'Ausschalten',
  },

  /** Under the three switches. */
  hintOn: 'Die Schalter gelten für alle Geräte, auf denen du Benachrichtigungen eingeschaltet hast.',

  /** The card in the Inbox after her first request or message. */
  prompt: {
    title: 'Benachrichtigungen einschalten?',
    text: 'Dann erfährst du gleich, wenn dir jemand antwortet, auch wenn die App zu ist.',
    enable: 'Benachrichtigungen aktivieren',
    dismiss: 'Nicht jetzt',
  },

  /** The offer at the end of sign-up (the wizard's done screen); in an iPhone's Safari `device.install` is its one line. */
  offer: {
    title: 'Nichts verpassen',
    text: 'Erfahre gleich, wenn dir jemand schreibt oder sich mit dir verbinden möchte, auch wenn die App zu ist.',
    enable: 'Benachrichtigungen aktivieren',
    later: 'Später',
  },
} as const
