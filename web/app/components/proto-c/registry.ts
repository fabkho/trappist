/**
 * The contract between `app/pages/prototype-c.vue` and the screen groups.
 *
 * Every group owns one folder under `screens/<group>/` and one `index.ts` that
 * default-exports a `ScreenGroup`. The page imports the five index files and
 * renders whatever they hold, so two people can add screens to two groups at
 * the same time without ever editing the same file.
 *
 * See `components/proto-c/README.md` for the full how-to.
 */
import type { Component } from 'vue'
import { h } from 'vue'

export interface ScreenEntry {
  /** Unique inside the group; ends up in the URL as `<group>.<key>`. */
  key: string
  /** The screen's name, e.g. "Anmelden". */
  title: string
  /** The state shown in this frame, e.g. "Fehler" or "leer". */
  state: string
  /** Rendered inside a device frame; reads the variant with `useVariant()`. */
  component: Component
}

export interface ScreenGroup {
  /** Folder name, e.g. "anmeldung". */
  key: string
  /** Section title on the page, e.g. "Anmeldung". */
  title: string
  screens: ScreenEntry[]
}

/**
 * Renders one component with fixed props, so a single screen component can
 * appear in the registry in several states:
 *
 * ```ts
 * { key: 'code-falsch', title: 'Code', state: 'falscher Code',
 *   component: withProps(Verify, { state: 'falsch' }) }
 * ```
 */
export function withProps(component: Component, props: Record<string, unknown>): Component {
  return () => h(component, props)
}
