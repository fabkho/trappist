<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, watch } from 'vue'
import { orga } from '~/copy/orga'
import type { AdminMemberRow, MemberFilter } from '~/data/admin'
import { MEMBER_VIEW_PARAMS, memberViewFromParam, useOrgaStore, type MemberView } from '~/stores/orga'
import BHead from '../kit/BHead.vue'
import BLabel from '../kit/BLabel.vue'
import BRow from '../kit/BRow.vue'

// Mitglieder in language B (layout-sketches/b-3-orga.png, 4th column): the search as a pill, the
// four views as chips with their count, and the list as rows under letter eyebrows — no box
// around it, the name in Lora italic, the city as a caption, what sets her apart as small
// marks. The logic is pages/orga/mitglieder/index.vue's, unchanged.
useHead({ title: orga.members.title })

const store = useOrgaStore()
const route = useRoute()
const router = useRouter()

watch(
  () => route.query.ansicht,
  (value) => {
    store.view = memberViewFromParam(value)
    void store.loadMembers()
  },
  { immediate: true },
)

const options = (['all', 'incomplete', 'admin', 'banned'] as const).map((key) => ({ key, label: orga.members.filters[key] }))

const segment = computed<MemberFilter>({
  get: () => (store.view === 'neu' ? 'all' : store.view),
  set: (next) => setView(next),
})

function setView(next: MemberView) {
  void router.replace({ query: next === 'all' ? {} : { ansicht: MEMBER_VIEW_PARAMS[next] } })
}

// The search asks the database a quarter second after the last keystroke.
const query = computed({ get: () => store.search, set: (v: string) => (store.search = v) })
let typing: ReturnType<typeof setTimeout> | undefined
watch(query, () => {
  clearTimeout(typing)
  typing = setTimeout(() => void store.loadMembers(), 250)
})
onBeforeUnmount(() => clearTimeout(typing))

const label = computed(() => {
  if (store.search.trim()) return orga.members.hits
  if (store.view === 'neu') return orga.members.newThisWeek
  return undefined
})

const emptyText = computed(() => {
  const q = store.search.trim()
  if (q) return orga.members.empty.search(q)
  return orga.members.empty[store.view]
})

const displayName = (m: AdminMemberRow) => m.name ?? m.email

// The chips carry a count. What a list without a search says is kept, so every chip knows its
// number as soon as it has been seen once; "Alle" also knows the other three from its own list.
const counts = reactive<Partial<Record<MemberFilter, number>>>({})
watch(
  () => [store.members, store.membersStatus, store.search] as const,
  () => {
    if (store.membersStatus !== 'ready' || store.search.trim()) return
    const rows = store.members
    if (store.view === 'neu') return
    counts[store.view] = rows.length
    if (store.view === 'all') {
      counts.incomplete = rows.filter((m) => !m.completed && m.role === 'member').length
      counts.admin = rows.filter((m) => m.role === 'admin').length
    }
  },
  { immediate: true, deep: true },
)
const countOf = (key: MemberFilter) => counts[key] ?? (key === 'banned' ? store.overview?.membersBanned : undefined)

/**
 * The rows under their first letter, in the database's order. A letter with one or two names
 * joins the one before it — "C · D", "G · H · I" in the sketch — so the eyebrows stay rare.
 */
const letters = computed(() => {
  const buckets: { letters: string[]; rows: AdminMemberRow[] }[] = []
  for (const m of store.members) {
    const first = displayName(m).trim().charAt(0).toLocaleUpperCase('de-DE')
    const letter = /\p{L}/u.test(first) ? first : '#'
    const last = buckets.at(-1)
    if (last && last.letters.at(-1) === letter) last.rows.push(m)
    else if (last && last.rows.length < 3 && last.letters.length < 3) {
      last.letters.push(letter)
      last.rows.push(m)
    } else buckets.push({ letters: [letter], rows: [m] })
  }
  return buckets.map((b) => ({ key: b.letters.join(''), label: b.letters.join(' · '), rows: b.rows }))
})

const badges = (m: AdminMemberRow) => {
  const out: { key: string; text: string; tone: 'accent' | 'plain' | 'error' }[] = []
  if (m.isHost) out.push({ key: 'host', text: orga.members.badges.host, tone: 'accent' })
  else if (m.role === 'admin') out.push({ key: 'admin', text: orga.members.badges.admin, tone: 'plain' })
  if (m.hidden) out.push({ key: 'hidden', text: orga.members.badges.hidden, tone: 'plain' })
  if (m.banned) out.push({ key: 'banned', text: orga.members.badges.banned, tone: 'error' })
  else if (!m.completed && m.role !== 'admin') out.push({ key: 'incomplete', text: orga.members.badges.incomplete, tone: 'plain' })
  return out
}
const testid: Record<string, string> = {
  host: 'orgaMembers.badgeHost',
  admin: 'orgaMembers.badgeAdmin',
  hidden: 'orgaMembers.badgeHidden',
  banned: 'orgaMembers.badgeBanned',
  incomplete: 'orgaMembers.badgeIncomplete',
}
</script>

<template>
  <div data-testid="orgaMembers.screen" :data-status="store.membersStatus" :data-view="store.view">
    <BHead :title="orga.members.title" :eyebrow="orga.tab" back="/orga" :back-label="orga.back" />

    <label class="b-mt__search">
      <span class="b-mt__searchIcon"><OrgaCoreIcon name="search" size="sm" /></span>
      <input
        v-model="query"
        type="search"
        enterkeyhint="search"
        autocomplete="off"
        :placeholder="orga.members.search"
        :aria-label="orga.members.searchLabel"
        class="b-mt__input"
        data-testid="orgaMembers.search"
      />
    </label>

    <div class="b-mt__chips" role="group" :aria-label="orga.members.filtersLabel" data-testid="orgaMembers.filter">
      <button
        v-for="option in options"
        :key="option.key"
        type="button"
        class="b-mt__chip"
        :class="{ 'b-mt__chip--on': segment === option.key && store.view !== 'neu' }"
        :aria-pressed="segment === option.key && store.view !== 'neu'"
        :data-testid="`orgaMembers.filter.${option.key}`"
        @click="segment = option.key"
      >
        {{ option.label }}
        <span v-if="countOf(option.key) != null" class="b-mt__chipCount">{{ countOf(option.key) }}</span>
      </button>
    </div>

    <OrgaCoreState
      v-if="store.membersStatus !== 'ready' && !store.members.length"
      :status="store.membersStatus"
      :error="store.membersError"
      testid="orgaMembers"
      :rows="6"
      @retry="store.loadMembers()"
    />

    <p v-else-if="!store.members.length" class="b-mt__empty" data-testid="orgaMembers.empty">{{ emptyText }}</p>

    <div v-else data-testid="orgaMembers.list">
      <BLabel v-if="label" :count="store.members.length">{{ label }}</BLabel>

      <template v-for="group in letters" :key="group.key">
        <p class="b-mt__letter">{{ group.label }}</p>
        <BRow
          v-for="(m, index) in group.rows"
          :key="m.id"
          :to="`/orga/mitglieder/${m.id}`"
          chevron
          :last="index === group.rows.length - 1"
          data-testid="orgaMembers.row"
          :data-member-id="m.id"
        >
          <template #lead>
            <AppAvatar :member-id="m.id" :name="displayName(m)" :photo="m.avatarUrl ?? undefined" size="md" />
          </template>
          <span class="b-mt__name" :class="{ 'b-mt__name--plain': !m.name, 'b-mt__name--off': m.banned }" data-testid="orgaMembers.name">
            {{ displayName(m) }}
            <span
              v-for="badge in badges(m)"
              :key="badge.key"
              class="b-mt__badge"
              :class="`b-mt__badge--${badge.tone}`"
              :data-testid="testid[badge.key]"
            >
              {{ badge.text }}
            </span>
          </span>
          <span class="b-mt__city">{{ m.city ?? (m.name ? m.email : orga.members.noName) }}</span>
        </BRow>
      </template>
    </div>

    <p v-if="store.members.length && !label" class="b-mt__total">{{ orga.members.count(store.members.length) }}</p>

    <button v-if="store.view === 'neu'" type="button" class="b-mt__all" data-testid="orgaMembers.showAll" @click="setView('all')">
      {{ orga.members.filters.all }}
    </button>
  </div>
</template>

<style scoped>
.b-mt__search {
  display: flex;
  height: var(--size-touch);
  margin-top: var(--spacing-sm);
  align-items: center;
  gap: var(--spacing-sm);
  padding: 0 var(--spacing-md);
  border-radius: var(--radius-pill);
  background: var(--color-surface-low);
  color: var(--color-ink-faint);
}
.b-mt__search:focus-within {
  outline: var(--stroke-focus) solid var(--color-accent);
}
.b-mt__searchIcon {
  display: flex;
  flex-shrink: 0;
}
.b-mt__input {
  min-width: 0;
  height: 100%;
  flex: 1;
  border: 0;
  background: transparent;
  font: inherit;
  font-size: var(--text-body);
  color: var(--color-ink);
  outline: none;
  -webkit-appearance: none;
  appearance: none;
}
.b-mt__input::placeholder {
  color: var(--color-ink-faint);
}
.b-mt__input::-webkit-search-cancel-button {
  display: none;
}
.b-mt__chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--spacing-sm);
  margin-top: var(--spacing-rule);
}
.b-mt__chip {
  all: unset;
  box-sizing: border-box;
  display: inline-flex;
  height: 36px;
  align-items: center;
  gap: var(--spacing-xs);
  padding: 0 var(--spacing-md);
  border-radius: var(--radius-pill);
  background: var(--color-surface-low);
  font-size: var(--text-label);
  font-weight: 500;
  color: var(--color-ink-muted);
  white-space: nowrap;
  cursor: pointer;
}
.b-mt__chip:focus-visible {
  outline: var(--stroke-focus) solid var(--color-accent);
  outline-offset: 2px;
}
.b-mt__chip--on {
  background: var(--color-accent-soft);
  color: var(--color-on-accent-soft);
}
.b-mt__chipCount {
  color: var(--color-ink-faint);
  font-variant-numeric: tabular-nums;
}
.b-mt__chip--on .b-mt__chipCount {
  color: var(--color-on-accent-soft);
  opacity: 0.7;
}
.b-mt__letter {
  margin: var(--spacing-md) 0 var(--spacing-xs);
  font-size: var(--text-overline);
  line-height: var(--text-overline--line-height);
  font-weight: 600;
  letter-spacing: var(--tracking-overline);
  text-transform: uppercase;
  color: var(--color-ink-faint);
}
.b-mt__name {
  overflow: hidden;
  font-family: var(--font-serif);
  font-style: italic;
  font-weight: 500;
  font-size: var(--text-body);
  line-height: var(--text-body--line-height);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.b-mt__name--plain {
  font-family: var(--font-sans);
  font-style: normal;
  font-weight: 400;
}
.b-mt__name--off {
  color: var(--color-ink-muted);
}
.b-mt__badge {
  display: inline-flex;
  align-items: center;
  margin-left: var(--spacing-xs);
  padding: 3px 7px;
  border-radius: var(--radius-pill);
  background: var(--color-surface-low);
  font-family: var(--font-sans);
  font-style: normal;
  font-size: 10px;
  line-height: 1;
  font-weight: 500;
  letter-spacing: 1px;
  text-transform: uppercase;
  color: var(--color-ink-muted);
  vertical-align: 2px;
}
.b-mt__badge--accent {
  background: var(--color-accent-soft);
  color: var(--color-accent);
}
.b-mt__badge--error {
  background: var(--color-error-soft);
  color: var(--color-error);
}
.b-mt__city {
  overflow: hidden;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--color-ink-faint);
}
.b-mt__total {
  margin: var(--spacing-md) 0 0;
  font-size: var(--text-caption);
  color: var(--color-ink-faint);
}
.b-mt__empty {
  padding: var(--spacing-lg) var(--spacing-xs);
  text-align: center;
  font-size: var(--text-body);
  color: var(--color-ink-muted);
}
.b-mt__all {
  all: unset;
  display: block;
  margin: var(--spacing-md) auto 0;
  min-height: var(--size-touch);
  padding: 0 var(--spacing-md);
  border-radius: var(--radius-pill);
  font-size: var(--text-label);
  font-weight: 500;
  color: var(--color-accent);
  cursor: pointer;
}
</style>
