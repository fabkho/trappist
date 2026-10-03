import type { ComputedRef, InjectionKey, Ref } from 'vue'

/**
 * The three ideas for the Orga tab's information architecture. A frame provides
 * one, so the Vergleich view can draw the same screen three times on one page;
 * screens read it with `useVariant()` and never from a global.
 */
export type VariantKey = 'A' | 'B' | 'C'

export const VARIANTS: { key: VariantKey; name: string; idea: string }[] = [
  {
    key: 'A',
    name: 'Kacheln',
    idea: 'Die Übersicht ist ein Bento-Hub wie Inbox und Profil: große Zahlen, Gesichter, jede Kachel schiebt ihren Bereich auf. Listen sind Kacheln.',
  },
  {
    key: 'B',
    name: 'Abschnitte',
    idea: 'Ein Reiter-Streifen oben im Tab wechselt Übersicht · Mitglieder · Einladungen · Wochenenden · Meldungen. Listen zuerst, offen, ohne Kästen.',
  },
  {
    key: 'C',
    name: 'Liste',
    idea: 'Gruppierte Zeilen wie in den Einstellungen: ruhig, dicht, Zahlen als Badges am Zeilenende. Alles ist eine Zeile, die etwas aufschiebt.',
  },
]

export type SegmentKey = 'uebersicht' | 'mitglieder' | 'einladungen' | 'wochenenden' | 'meldungen'

export type Device = 'phone' | 'desktop'

export type TabConfig = { label: string }

const VARIANT: InjectionKey<Ref<VariantKey>> = Symbol('orga-variant')
const DEVICE: InjectionKey<Ref<Device>> = Symbol('orga-device')
const TAB: InjectionKey<Ref<TabConfig>> = Symbol('orga-tab')

export function provideFrame(variant: Ref<VariantKey>, device: Ref<Device>) {
  provide(VARIANT, variant)
  provide(DEVICE, device)
}
export function provideTab(tab: Ref<TabConfig>) {
  provide(TAB, tab)
}

export function useVariant(): ComputedRef<VariantKey> {
  const v = inject(VARIANT, null)
  return computed(() => v?.value ?? 'A')
}
export function useDevice(): ComputedRef<Device> {
  const d = inject(DEVICE, null)
  return computed(() => d?.value ?? 'phone')
}
export function useTab(): ComputedRef<TabConfig> {
  const t = inject(TAB, null)
  return computed(() => t?.value ?? { label: 'Orga' })
}

/** Names proposed for the fourth tab; the first is the recommendation. */
export const TAB_NAMES = ['Orga', 'Kreis', 'Verwalten'] as const
