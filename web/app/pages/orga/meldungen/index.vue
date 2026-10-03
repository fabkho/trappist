<script setup lang="ts">
import { firstName, relDay } from '~/components/orga/core/format'
import { orga } from '~/copy/orga'
import type { AdminReport } from '~/data/admin'
import { REPORT_REASON_LABELS } from '~/data/safety'
import { useOrgaStore } from '~/stores/orga'

// Meldungen (spec 4.6, #26; Orga prototype C "Liste"): Offen / Erledigt as a
// segmented choice (in the address, `?status=erledigt`), then one card of rows:
// the reported member's face and name, the reason and who reported her (her
// first name, or "anonym" once her account is gone), and when. Erledigt rows
// say who closed them and when. `?mitglied=<id>` narrows it to the reports
// about one member (from her page). The chats behind them stay private.
definePageMeta({ layout: 'tabs', pageTransition: { name: 'push', mode: 'out-in' } })
useHead({ title: orga.reports.title })

const store = useOrgaStore()
const route = useRoute()
const router = useRouter()

onMounted(() => void store.loadReports())

type Segment = 'open' | 'resolved'
const segment = computed<Segment>({
  get: () => (route.query.status === 'erledigt' ? 'resolved' : 'open'),
  set: (next) => void router.replace({ query: { ...route.query, status: next === 'resolved' ? 'erledigt' : undefined } }),
})

const about = computed(() => (typeof route.query.mitglied === 'string' ? route.query.mitglied : null))
const scoped = computed(() => (about.value ? store.reports.filter((r) => r.reported.id === about.value) : store.reports))
const open = computed(() => scoped.value.filter((r) => !r.resolvedAt))
const resolved = computed(() => scoped.value.filter((r) => r.resolvedAt))
const shown = computed(() => (segment.value === 'open' ? open.value : resolved.value))
const aboutName = computed(() => store.reports.find((r) => r.reported.id === about.value)?.reported.name ?? null)

const options = computed(() => [
  { key: 'open' as const, label: orga.reports.open, count: open.value.length },
  { key: 'resolved' as const, label: orga.reports.resolved, count: resolved.value.length },
])

const now = new Date()
const nameOf = (r: AdminReport) => r.reported.name ?? orga.log.unknownTarget
const reporter = (r: AdminReport) => (r.reporter ? firstName(r.reporter.name) || r.reporter.name || orga.reports.anonymous : orga.reports.anonymous)
const sub = (r: AdminReport) =>
  r.resolvedAt
    ? orga.reports.resolvedBy(firstName(r.resolvedByName) || r.resolvedByName || orga.log.someone, relDay(r.resolvedAt, now))
    : `${REPORT_REASON_LABELS[r.reason]} · ${orga.reports.from(reporter(r))}`

const empty = computed(() => (segment.value === 'open' ? orga.reports.emptyOpen : orga.reports.emptyResolved))
</script>

<template>
  <div data-testid="orgaReports.screen" :data-status="store.reportsStatus" :data-segment="segment">
    <ShellNavBar :title="orga.reports.title" back-to="/orga" :back-label="orga.back" />

    <div class="flex flex-col gap-lg">
      <OrgaCoreSegments v-model="segment" :options="options" :label="orga.reports.segmentsLabel" testid="orgaReports.segment" />

      <div v-if="about" class="flex items-center gap-sm px-xs" data-testid="orgaReports.about">
        <p class="min-w-0 flex-1 truncate text-caption text-ink-muted">{{ orga.reports.about(aboutName ?? '') }}</p>
        <NuxtLink
          :to="{ query: { ...route.query, mitglied: undefined } }"
          replace
          class="flex h-(--size-touch) items-center text-caption font-medium text-accent focus-visible:outline-2 focus-visible:outline-accent"
          data-testid="orgaReports.showAll"
        >
          {{ orga.reports.showAll }}
        </NuxtLink>
      </div>

      <OrgaCoreState
        v-if="store.reportsStatus !== 'ready' && !store.reports.length"
        :status="store.reportsStatus"
        :error="store.reportsError"
        testid="orgaReports"
        @retry="store.loadReports()"
      />

      <div v-else-if="!shown.length" class="flex flex-col items-center gap-sm px-md py-xl text-center" data-testid="orgaReports.empty">
        <span class="text-ink-faint"><OrgaCoreIcon name="flag" size="xl" :stroke="1.3" /></span>
        <h2 class="mt-xs font-serif text-heading font-medium text-ink italic">{{ empty.title }}</h2>
        <p class="text-body text-balance text-ink-muted">{{ empty.text }}</p>
      </div>

      <OrgaCoreGroup v-else :note="orga.reports.privacy" data-testid="orgaReports.list">
        <OrgaCoreRow
          v-for="r in shown"
          :key="r.id"
          :to="`/orga/meldungen/${r.id}`"
          wrap
          data-testid="orgaReports.row"
          :data-report-id="r.id"
        >
          <template #lead>
            <AppAvatar :member-id="r.reported.id" :name="nameOf(r)" :photo="r.reported.avatarUrl ?? undefined" size="md" />
          </template>
          <span class="flex items-baseline gap-sm">
            <span class="min-w-0 flex-1 truncate font-serif text-body font-semibold text-ink italic" data-testid="orgaReports.name">{{ nameOf(r) }}</span>
            <span class="shrink-0 text-caption text-ink-faint" data-testid="orgaReports.when">{{ relDay(r.createdAt, now) }}</span>
          </span>
          <template #sub><span data-testid="orgaReports.sub">{{ sub(r) }}</span></template>
        </OrgaCoreRow>
      </OrgaCoreGroup>
    </div>
  </div>
</template>
