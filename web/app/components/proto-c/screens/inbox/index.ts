import type { ScreenGroup } from '../../registry'

/**
 * Inbox und Chat (SPEC.md §4.4). The one screen that keeps prototype B's
 * **Bento** structure — summary tiles at the top, a requests tile with stacked
 * avatars and inline accept/later, conversations as compact tiles — restyled in
 * each variant's language and in the Bookretreats palette (no clay or sage
 * tints). Use `kit/Tile.vue`. Add your screens to `screens`; see
 * `components/proto-c/README.md`.
 */
export const group: ScreenGroup = {
  key: 'inbox',
  title: 'Inbox',
  screens: [],
}

export default group
