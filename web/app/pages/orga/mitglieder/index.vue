<script setup lang="ts">
import { orga } from '~/copy/orga'
import type { AdminMemberRow, MemberFilter } from '~/data/admin'
import { MEMBER_VIEW_PARAMS, memberViewFromParam, useOrgaStore, type MemberView } from '~/stores/orga'

// Mitglieder (spec 4.6, #25; layout C, docs/design-sketches/orga): how many in
// the circle as a mono eyebrow over the large title, Libellus' round search
// over name, address and city, the four filters as a segmented choice (Alle,
// Unvollständig, Orga, Gesperrt), then one row group: face, name, city in mono,
// and what sets her apart as a mono mark (Gastgeberin, Orga, gesperrt, unvollständig).
// The filter lives in the address (`?ansicht=gesperrt`), so the Übersicht's
// rows lead straight into one and a back tap keeps it. "Neu diese Woche" is
// the Übersicht's view of "Alle": who joined in the last seven days.
definePageMeta({ layout: 'tabs' })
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

const connViews = ['alone', 'single'] as const
const inConnView = computed(() => store.view === 'alone' || store.view === 'single')

// In a connection view none of the four segments is lit (the pill is); a tap on "Alle" then changes the value.
const segment = computed<MemberFilter>({
  get: () => (inConnView.value ? ('' as MemberFilter) : store.view === 'neu' ? 'all' : (store.view as MemberFilter)),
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

const eyebrow = computed(() => {
  if (store.search.trim() || store.membersStatus !== 'ready') return undefined
  if (store.view === 'all') return orga.members.inCircle(store.members.length)
  if (store.view === 'alone' || store.view === 'single') return orga.members.connEyebrow[store.view](store.members.length)
  return undefined
})

/** Her number of connections at the end of a row: only for a member who can have some. */
const hasCount = (m: AdminMemberRow) => m.completed && !m.banned
</script>

<template>
  <div data-testid="orgaMembers.screen" :data-status="store.membersStatus" :data-view="store.view">
    <OrgaScreen :title="orga.members.title" back-to="/orga" :back-label="orga.back" :eyebrow="eyebrow">
      <div class="flex flex-col gap-ms">
        <label
          class="flex h-(--size-button-md) items-center gap-sm rounded-pill bg-fill-strong px-ms focus-within:outline-2 focus-within:outline-accent"
        >
          <UiIcon name="search" :size="16" class="text-ink-faint" />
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
        <OrgaSegments v-model="segment" :options="options" :label="orga.members.filtersLabel" testid="orgaMembers.filter" />
        <div class="flex flex-wrap gap-sm" role="group" :aria-label="orga.members.connFilter.label">
          <UiPill :pressed="!inConnView" data-testid="orgaMembers.connFilter.all" @click="setView('all')">
            {{ orga.members.connFilter.all }}
          </UiPill>
          <UiPill
            v-for="key in connViews"
            :key="key"
            :pressed="store.view === key"
            :data-testid="`orgaMembers.connFilter.${key}`"
            @click="setView(store.view === key ? 'all' : key)"
          >
            <span class="inline-flex items-center gap-xs">
              <UiIcon v-if="key === 'alone'" name="link" :size="14" />{{ orga.members.filters[key] }}
            </span>
          </UiPill>
        </div>
      </div>

      <OrgaState
        v-if="store.membersStatus !== 'ready' && !store.members.length"
        :status="store.membersStatus"
        :error="store.membersError"
        testid="orgaMembers"
        :rows="6"
        @retry="store.loadMembers()"
      />

      <p
        v-else-if="!store.members.length"
        class="py-lg text-center text-body text-ink-muted"
        data-testid="orgaMembers.empty"
      >
        {{ emptyText }}
      </p>

      <OrgaGroup
        v-else
        :label="label"
        :count="label ? store.members.length : undefined"
        data-testid="orgaMembers.list"
      >
        <OrgaRow
          v-for="m in store.members"
          :key="m.id"
          :to="`/orga/mitglieder/${m.id}`"
          :muted="m.banned"
          data-testid="orgaMembers.row"
          :data-member-id="m.id"
        >
          <template #lead>
            <MemberAvatar :member-id="m.id" :name="displayName(m)" :photo="m.avatarUrl" size="sm" />
          </template>
          <span class="block truncate text-body text-ink" data-testid="orgaMembers.name">
            {{ displayName(m) }}
          </span>
          <template #sub>{{ m.city ?? (m.name ? m.email : orga.members.noName) }}</template>
          <template #trail>
            <span
              v-if="hasCount(m)"
              class="figures inline-flex shrink-0 items-center gap-xs text-subhead"
              :class="m.connectionCount === 0 ? 'text-accent-ink' : 'text-ink-muted'"
              :aria-label="orga.members.connCount(m.connectionCount)"
              data-testid="orgaMembers.connections"
            >
              <UiIcon name="link" :size="14" class="text-ink-faint" />{{ m.connectionCount }}
            </span>
            <span class="flex shrink-0 flex-col items-end gap-xxs">
              <OrgaBadge v-if="m.isHost" tone="accent" data-testid="orgaMembers.badgeHost">{{ orga.members.badges.host }}</OrgaBadge>
              <OrgaBadge v-else-if="m.role === 'admin'" data-testid="orgaMembers.badgeAdmin">{{ orga.members.badges.admin }}</OrgaBadge>
              <OrgaBadge v-if="m.hidden" data-testid="orgaMembers.badgeHidden">{{ orga.members.badges.hidden }}</OrgaBadge>
              <OrgaBadge v-if="m.banned" tone="error" data-testid="orgaMembers.badgeBanned">{{ orga.members.badges.banned }}</OrgaBadge>
              <OrgaBadge v-else-if="!m.completed && m.role !== 'admin'" data-testid="orgaMembers.badgeIncomplete">
                {{ orga.members.badges.incomplete }}
              </OrgaBadge>
            </span>
          </template>
        </OrgaRow>
      </OrgaGroup>

      <p v-if="inConnView && store.members.length" class="-mt-sm text-caption text-ink-muted" data-testid="orgaMembers.connCaption">
        {{ orga.members.connCaption }}
      </p>

      <UiButton v-if="store.view === 'neu'" tone="quiet" size="md" class="self-center" data-testid="orgaMembers.showAll" @click="setView('all')">
        {{ orga.members.filters.all }}
      </UiButton>
    </OrgaScreen>
  </div>
</template>
