<script setup lang="ts">
import { firstName, monthLabel, stamp } from '~/components/orga/core/format'
import { orga } from '~/copy/orga'
import type { LogAction, LogEntry } from '~/data/admin'
import { useOrgaStore } from '~/stores/orga'

// Protokoll (spec 4.6, #26; Orga prototype C): what the Orga changed, newest
// first, grouped by month — "Nina hat Sandra Klein gesperrt", with when. The
// database writes every line (weekends, codes, bans, reports); reading is not
// logged and nothing a member wrote is ever in it. 50 lines a page, "Ältere
// laden" for the page before. A ban, an unban and a closed report lead to the
// member or the report.
definePageMeta({ layout: 'tabs', pageTransition: { name: 'push', mode: 'out-in' } })
useHead({ title: orga.log.title })

const store = useOrgaStore()
onMounted(() => void store.loadLog())

const now = new Date()

const months = computed(() => {
  const groups: { label: string; entries: LogEntry[] }[] = []
  for (const entry of store.log) {
    const label = monthLabel(entry.at)
    const last = groups.at(-1)
    if (last?.label === label) last.entries.push(entry)
    else groups.push({ label, entries: [entry] })
  }
  return groups
})

const ICONS: Record<LogAction, 'calendar' | 'ticket' | 'ban' | 'unlock' | 'checkCircle' | 'eye' | 'eyeOff'> = {
  weekend_created: 'calendar',
  weekend_updated: 'calendar',
  weekend_retired: 'calendar',
  weekend_restored: 'calendar',
  invite_created: 'ticket',
  invite_revoked: 'ticket',
  member_banned: 'ban',
  member_unbanned: 'unlock',
  report_resolved: 'checkCircle',
  profile_hidden: 'eyeOff',
  profile_shown: 'eye',
  member_weekend_added: 'calendar',
  member_weekend_removed: 'calendar',
}

const actor = (e: LogEntry) => firstName(e.actorName) || e.actorName || orga.log.someone
const what = (e: LogEntry) => orga.log.actions[e.action](e.targetLabel ?? orga.log.unknownTarget, e.detail ?? {})
const reason = (e: LogEntry) =>
  e.action === 'member_banned' && typeof e.detail.reason === 'string' && e.detail.reason ? orga.log.reason(e.detail.reason) : null

function linkOf(e: LogEntry): string | undefined {
  if (!e.targetId) return undefined
  if (e.action === 'member_banned' || e.action === 'member_unbanned') return `/orga/mitglieder/${e.targetId}`
  if (e.action === 'profile_hidden' || e.action === 'profile_shown') return `/orga/mitglieder/${e.targetId}`
  if (e.action === 'member_weekend_added' || e.action === 'member_weekend_removed') return `/orga/mitglieder/${e.targetId}`
  if (e.action === 'report_resolved') return `/orga/meldungen/${e.targetId}`
  return undefined
}
</script>

<template>
  <div data-testid="orgaLog.screen" :data-status="store.logStatus">
    <ShellNavBar :title="orga.log.title" back-to="/orga" :back-label="orga.back" />

    <OrgaCoreState
      v-if="store.logStatus !== 'ready' && !store.log.length"
      :status="store.logStatus"
      :error="store.logError"
      testid="orgaLog"
      :rows="5"
      @retry="store.loadLog()"
    />

    <div v-else-if="!store.log.length" class="flex flex-col items-center gap-sm px-md py-xl text-center" data-testid="orgaLog.empty">
      <span class="text-ink-faint"><OrgaCoreIcon name="history" size="xl" :stroke="1.3" /></span>
      <h2 class="mt-xs font-serif text-heading font-medium text-ink italic">{{ orga.log.empty.title }}</h2>
      <p class="text-body text-balance text-ink-muted">{{ orga.log.empty.text }}</p>
    </div>

    <div v-else class="flex flex-col gap-lg" data-testid="orgaLog.list">
      <OrgaCoreGroup v-for="month in months" :key="month.label" :label="month.label" data-testid="orgaLog.month">
        <OrgaCoreRow
          v-for="entry in month.entries"
          :key="entry.id"
          :to="linkOf(entry)"
          wrap
          data-testid="orgaLog.entry"
          :data-action="entry.action"
        >
          <template #lead><OrgaCoreIcon :name="ICONS[entry.action]" /></template>
          <span class="block text-body text-ink" data-testid="orgaLog.text">
            <span class="font-serif font-semibold italic">{{ actor(entry) }}</span> {{ what(entry) }}
          </span>
          <template #sub>
            <span data-testid="orgaLog.when">{{ stamp(entry.at, now) }}</span><template v-if="reason(entry)"> · {{ reason(entry) }}</template>
          </template>
        </OrgaCoreRow>
      </OrgaCoreGroup>

      <AppButton
        v-if="store.logHasMore"
        tone="secondary"
        :busy="store.logMoreStatus === 'loading'"
        data-testid="orgaLog.more"
        @click="store.loadMoreLog()"
      >
        {{ orga.log.more }}
      </AppButton>
      <p v-if="store.logMoreStatus === 'error'" class="text-center text-caption text-error" role="alert" data-testid="orgaLog.moreError">
        {{ orga.loadFailed }}
      </p>

      <p class="px-xs text-caption text-ink-faint" data-testid="orgaLog.caption">{{ orga.log.caption }}</p>
    </div>
  </div>
</template>
