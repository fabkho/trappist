/**
 * The sentences of blocking and reporting (#19, #20): the "⋯" menu, the
 * confirmation, the report sheet and the list of blocked members. German, "du"
 * (docs/DESIGN.md §9). The sentences the database refuses with come from
 * `app/data/safety.ts` (`translateSafetyError`), not from here.
 *
 * Nothing here ever says that somebody blocked *her*: the app cannot know it
 * and must never hint at it. Everything below speaks of what *she* did.
 */

/** "Clara Wagner" → "Clara": the prototype's `short`, for sentences about her. */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name
}

export const safety = {
  /** The "⋯" button's label (profile sheet head, chat head). */
  menuButton: (name: string) => `Mehr zu ${firstName(name)}`,

  /** The action sheet (prototype "Melden und blockieren"). */
  menu: {
    explain: 'Beim Blockieren verschwindet ihr füreinander von der Karte, und euer Chat endet.',
    block: 'Blockieren',
    report: 'Melden',
  },

  /** The question before a block. */
  confirm: {
    title: (name: string) => `${firstName(name)} blockieren?`,
    text: (name: string) =>
      `Wenn du ${firstName(name)} blockierst, verschwindet ihr füreinander von der Karte, und euer Chat endet. ${firstName(name)} erfährt es nicht. Du kannst es jederzeit in den Einstellungen rückgängig machen.`,
    confirm: 'Blockieren',
  },

  /** The report sheet. */
  report: {
    title: (name: string) => `${firstName(name)} melden`,
    text: (name: string) => `Deine Meldung sieht nur die Organisatorin. ${firstName(name)} erfährt nichts davon.`,
    reasons: 'Worum geht es?',
    reasonsLabel: 'Grund der Meldung',
    pickReason: 'Bitte wähle einen Grund aus.',
    note: 'Möchtest du etwas ergänzen? (freiwillig)',
    notePlaceholder: 'Was ist passiert?',
    noteCounter: (used: number, max: number) => `${used} / ${max}`,
    submit: 'Melden',
  },

  /** One message of a group (D7): the entry in the reaction bar, the sheet, and the line the Orga's hide leaves. */
  message: {
    /** The bar's entry (an icon button named by this). */
    report: 'Melden',
    title: 'Nachricht melden',
    text: 'Die Organisatorin sieht nur diese eine Nachricht, den Grund und deine Notiz, sonst nichts aus der Gruppe. Das Mitglied erfährt nichts davon.',
    /** In place of the message for everybody but its author, and under hers. */
    hidden: 'Von der Orga ausgeblendet.',
    /** „Auch blockieren?“ after the report: the block is per pair, the group stays. */
    offerText: (name: string) =>
      `Dann seht ihr euch nicht mehr auf der Karte, und ihr lest euch auch in Gruppen nicht mehr. ${firstName(name)} erfährt es nicht.`,
  },

  /** After the report: thanks, and the offer to block (#20). */
  thanks: {
    sheetTitle: 'Danke',
    done: 'Fertig',
    title: 'Danke, dass du es uns sagst.',
    text: 'Die Organisatorin schaut sich deine Meldung an.',
    offerTitle: 'Auch blockieren?',
    offerText: (name: string) =>
      `Dann verschwindet ihr füreinander von der Karte, und euer Chat endet. ${firstName(name)} erfährt es nicht.`,
    block: 'Blockieren',
    later: 'Nicht jetzt',
  },

  /** `/profil/einstellungen/blockiert`. */
  list: {
    title: 'Blockierte Mitglieder',
    back: 'Zurück zu den Einstellungen',
    intro: 'Ihr seht euch gegenseitig nicht auf der Karte, und euer Chat ruht. Die Mitglieder erfahren davon nichts.',
    loading: 'Liste wird geladen',
    empty: {
      title: 'Niemand blockiert',
      text: 'Wen du blockierst, findest du hier und kannst es jederzeit rückgängig machen.',
    },
    loadFailed: { retry: 'Erneut laden' },
    unblock: 'Freigeben',
    unblockLabel: (name: string) => `${name} freigeben`,
    /** The confirmation's question. */
    unblockTitle: (name: string) => `${firstName(name)} freigeben?`,
    /** Under the question: what happens. */
    unblockAsk: (name: string) =>
      `Dann seht ihr euch wieder auf der Karte, und euer Chat ist wieder da. ${firstName(name)} erfährt es nicht.`,
    keep: 'Abbrechen',
    unblockConfirm: 'Freigeben',
    listLabel: 'Blockierte Mitglieder',
  },
}
