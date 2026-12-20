/**
 * The one-time „Gut zu wissen“ introductions (composables/useFeatureIntro.ts,
 * components/shell/FeatureIntroSheet.vue). A definition is plain data: an id
 * (also the storage key and the release it belongs to), the eyebrow, the
 * serif title, the tips with their art name and the dismiss label.
 *
 * Adding a future release's introduction: add one entry to `featureIntros`
 * with a new `id` (for example `<screen>-<feature>-<yyyy-mm>`), point
 * `currentFeatureIntro` (or the screen's own trigger) at it, and make sure
 * every `art` is a name in `components/shell/featureIntroArt.ts` — an unknown
 * name falls back to the quiet icon. Nothing else is needed: a new id is
 * unseen once per member and device, so it appears even where an older intro
 * was already dismissed.
 */
export type FeatureIntroTip = {
  id: string
  title: string
  /** German, „du“. */
  text: string
  /** A drawing name from `components/shell/featureIntroArt.ts`. */
  art: string
}

export type FeatureIntro = {
  id: string
  eyebrow: string
  title: string
  tips: readonly FeatureIntroTip[]
  /** The full-width primary action at the foot of the sheet („Verstanden“). */
  dismissLabel: string
  /** The round ✕'s accessible name; defaults to „Schließen“. */
  closeLabel?: string
}

export const featureIntros = {
  friendsSelectCommunities: {
    id: 'friends-select-communities-2026-12',
    eyebrow: 'Zwei Tipps',
    title: 'Gut zu wissen',
    tips: [
      {
        id: 'select-chats',
        title: 'Chats auswählen',
        text: 'Halte einen Chat gedrückt. Wähle mehrere aus, um Chats anzupinnen, Einzelchats auszublenden oder Gruppen zu verlassen.',
        art: 'hold-gesture',
      },
      {
        id: 'discover-communities',
        title: 'Communities entdecken',
        text: 'Tippe oben rechts auf den Globus, um Communities zu finden, ihnen beizutreten oder eine eigene zu erstellen.',
        art: 'globe',
      },
    ],
    dismissLabel: 'Verstanden',
    closeLabel: 'Tipps schließen',
  },
} as const satisfies Record<string, FeatureIntro>

/** The introduction Friends shows once when its inbox is ready and has a selectable chat row. */
export const currentFeatureIntro: FeatureIntro = featureIntros.friendsSelectCommunities
