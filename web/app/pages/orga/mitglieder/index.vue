<script setup lang="ts">
import { orga } from '~/copy/orga'
import type { AdminMemberRow, MemberFilter } from '~/data/admin'
import { MEMBER_VIEW_PARAMS, memberViewFromParam, useOrgaStore, type MemberView } from '~/stores/orga'

// Mitglieder (spec 4.6, #25; Orga prototype C "Liste"): a search over name,
// address and city, the four filters as a segmented choice (Alle,
// Unvollständig, Orga, Gesperrt), then one card of rows: face, name in the serif,
// city, and what sets her apart (Gastgeberin, Orga, gesperrt, unvollständig).
// The filter lives in the address (`?ansicht=gesperrt`), so the Übersicht's
// rows lead straight into one and a back tap keeps it. "Neu diese Woche" is
// the Übersicht's view of "Alle": who joined in the last seven days.
definePageMeta({ layout: 'tabs', pageTransition: { name: 'push', mode: 'out-in' } })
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
</script>

<template>
  <div data-testid="orgaMembers.screen" :data-status="store.membersStatus" :data-view="store.view">
    <ShellNavBar :title="orga.members.title" back-to="/orga" :back-label="orga.back" />

    <div class="flex flex-col gap-lg">
      <div class="flex flex-col gap-sm">
        <label
          class="flex h-(--size-field) items-center gap-sm rounded-md bg-surface-container px-sm focus-within:outline-2 focus-within:outline-accent"
        >
          <span class="text-ink-faint"><OrgaCoreIcon name="search" size="sm" /></span>
          <input
            v-model="query"
            type="search"
            enterkeyhint="search"
            autocomplete="off"
            :placeholder="orga.members.search"
            :aria-label="orga.members.searchLabel"
            class="h-full min-w-0 flex-1 bg-transparent text-body text-ink placeholder:text-ink-faint focus:outline-none"
            data-testid="orgaMembers.search"
          />
        </label>
        <OrgaCoreSegments v-model="segment" :options="options" :label="orga.members.filtersLabel" testid="orgaMembers.filter" />
      </div>

      <OrgaCoreState
        v-if="store.membersStatus !== 'ready' && !store.members.length"
        :status="store.membersStatus"
        :error="store.membersError"
        testid="orgaMembers"
        :rows="6"
        @retry="store.loadMembers()"
      />

      <p
        v-else-if="!store.members.length"
        class="px-xs py-lg text-center text-body text-ink-muted"
        data-testid="orgaMembers.empty"
      >
        {{ emptyText }}
      </p>

      <OrgaCoreGroup
        v-else
        :label="label"
        :count="label ? store.members.length : undefined"
        :note="label ? undefined : orga.members.count(store.members.length)"
        data-testid="orgaMembers.list"
      >
        <OrgaCoreRow
          v-for="m in store.members"
          :key="m.id"
          :to="`/orga/mitglieder/${m.id}`"
          :muted="m.banned"
          data-testid="orgaMembers.row"
          :data-member-id="m.id"
        >
          <template #lead>
            <AppAvatar :member-id="m.id" :name="displayName(m)" :photo="m.avatarUrl ?? undefined" size="sm" />
          </template>
          <span
            class="block truncate"
            :class="m.name ? 'font-serif text-body font-semibold text-ink italic' : 'text-body text-ink'"
            data-testid="orgaMembers.name"
          >
            {{ displayName(m) }}
          </span>
          <template #sub>{{ m.city ?? (m.name ? m.email : orga.members.noName) }}</template>
          <template #trail>
            <span class="flex shrink-0 flex-col items-end gap-xs">
              <OrgaCoreBadge v-if="m.isHost" tone="accent" data-testid="orgaMembers.badgeHost">{{ orga.members.badges.host }}</OrgaCoreBadge>
              <OrgaCoreBadge v-else-if="m.role === 'admin'" data-testid="orgaMembers.badgeAdmin">{{ orga.members.badges.admin }}</OrgaCoreBadge>
              <OrgaCoreBadge v-if="m.hidden" data-testid="orgaMembers.badgeHidden">{{ orga.members.badges.hidden }}</OrgaCoreBadge>
              <OrgaCoreBadge v-if="m.banned" tone="error" data-testid="orgaMembers.badgeBanned">{{ orga.members.badges.banned }}</OrgaCoreBadge>
              <OrgaCoreBadge v-else-if="!m.completed && m.role !== 'admin'" data-testid="orgaMembers.badgeIncomplete">
                {{ orga.members.badges.incomplete }}
              </OrgaCoreBadge>
            </span>
          </template>
        </OrgaCoreRow>
      </OrgaCoreGroup>

      <button
        v-if="store.view === 'neu'"
        type="button"
        class="self-center text-label font-medium text-accent h-(--size-touch) px-md focus-visible:outline-2 focus-visible:outline-accent rounded-pill"
        data-testid="orgaMembers.showAll"
        @click="setView('all')"
      >
        {{ orga.members.filters.all }}
      </button>
    </div>
  </div>
</template>
