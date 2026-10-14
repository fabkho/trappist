<script setup lang="ts">
import { firstName, fmtDate } from '~/components/orga/format'
import { orga } from '~/copy/orga'
import { MAIL_LOG_ACTIONS, type LogEntry } from '~/data/admin'
import { useOrgaStore } from '~/stores/orga'

// Protokoll (spec 4.6, #26; layout C, docs/design-sketches/orga): what the Orga
// changed, newest first, as a quiet timeline by day — the time in mono on the
// left, "Nina hat Sandra Klein gesperrt" on the right (who did it in medium), a
// hairline between the lines, a ban's reason in mono under it. The database
// writes every line (weekends, codes, bans, reports); reading is not logged and
// nothing a member wrote is ever in it. 50 lines a page, "Ältere laden" for the
// page before. A ban, an unban, a weekend change and a closed report lead to the
// member or the report, a change in Profil-Auswahl to its list: the whole line is the link.
definePageMeta({ layout: 'tabs' })
useHead({ title: orga.log.title })

const store = useOrgaStore()
onMounted(() => void store.loadLog())

const now = new Date()

const pad = (n: number) => String(n).padStart(2, '0')
const DAY_MS = 24 * 60 * 60 * 1000
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/** "heute · 7. Okt.", "gestern · 6. Okt.", "3. Okt. 2025": the day's heading, the eyebrow sets it in capitals. */
function dayLabel(iso: string): string {
  const d = new Date(iso)
  const n = Math.round((startOfDay(now) - startOfDay(d)) / DAY_MS)
  const date = fmtDate(iso, { short: true, year: d.getFullYear() !== now.getFullYear() })
  if (n === 0) return `${orga.time.today} · ${date}`
  if (n === 1) return `${orga.time.yesterday} · ${date}`
  return date
}

const timeOf = (iso: string) => {
  const d = new Date(iso)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const days = computed(() => {
  const groups: { key: string; label: string; entries: LogEntry[] }[] = []
  for (const entry of store.log) {
    const d = new Date(entry.at)
    const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
    const last = groups.at(-1)
    if (last?.key === key) last.entries.push(entry)
    else groups.push({ key, label: dayLabel(entry.at), entries: [entry] })
  }
  return groups
})

const NuxtLink = resolveComponent('NuxtLink')

const isMail = (e: LogEntry) => MAIL_LOG_ACTIONS.includes(e.action)
// A mail line has no actor: the sign-in mail itself is its subject.
const actor = (e: LogEntry) => (isMail(e) ? orga.log.system : firstName(e.actorName) || e.actorName || orga.log.someone)
const what = (e: LogEntry) => orga.log.actions[e.action](e.targetLabel ?? orga.log.unknownTarget, e.detail ?? {})
const reason = (e: LogEntry) =>
  isMail(e)
    ? orga.log.mailAttempts(e.detail) || null
    : e.action === 'member_banned' && typeof e.detail.reason === 'string' && e.detail.reason ? orga.log.reason(e.detail.reason) : null

function linkOf(e: LogEntry): string | undefined {
  // Profil-Auswahl: to the list the line is about.
  if (e.action.startsWith('option')) {
    const kind = typeof e.detail.kind === 'string' ? e.detail.kind : 'genre'
    return `/orga/auswahl?liste=${kind}`
  }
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
    <OrgaScreen :title="orga.log.title" back-to="/orga" :back-label="orga.back">
      <OrgaState
        v-if="store.logStatus !== 'ready' && !store.log.length"
        :status="store.logStatus"
        :error="store.logError"
        testid="orgaLog"
        :rows="5"
        @retry="store.loadLog()"
      />

      <div v-else-if="!store.log.length" class="flex flex-col items-center gap-xs px-md py-xl text-center" data-testid="orgaLog.empty">
        <h2 class="text-body text-ink">{{ orga.log.empty.title }}</h2>
        <p class="text-caption text-balance text-ink-muted">{{ orga.log.empty.text }}</p>
      </div>

      <template v-else>
        <div class="flex flex-col gap-lg" data-testid="orgaLog.list">
          <section v-for="day in days" :key="day.key" data-testid="orgaLog.month">
            <h2 class="eyebrow mb-xs">{{ day.label }}</h2>
            <component
              :is="linkOf(entry) ? NuxtLink : 'div'"
              v-for="entry in day.entries"
              :key="entry.id"
              :to="linkOf(entry)"
              class="grid grid-cols-[var(--spacing-xxl)_1fr] items-baseline gap-x-ms border-t-(length:--stroke-hairline) border-hairline py-ms focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
              data-testid="orgaLog.entry"
              :data-action="entry.action"
            >
              <span class="figures text-meta text-ink-faint" data-testid="orgaLog.when">{{ timeOf(entry.at) }}</span>
              <span class="min-w-0">
                <span class="block text-subhead text-ink" data-testid="orgaLog.text">
                  <span class="font-medium">{{ actor(entry) }}</span> {{ what(entry) }}
                </span>
                <span v-if="reason(entry)" class="mt-xxs block figures text-meta text-ink-faint">{{ reason(entry) }}</span>
              </span>
            </component>
          </section>
        </div>

        <UiButton
          v-if="store.logHasMore"
          tone="secondary"
          block
          :disabled="store.logMoreStatus === 'loading'"
          :aria-busy="store.logMoreStatus === 'loading'"
          data-testid="orgaLog.more"
          @click="store.loadMoreLog()"
        >
          {{ orga.log.more }}
        </UiButton>
        <p v-if="store.logMoreStatus === 'error'" class="text-center text-caption text-error" role="alert" data-testid="orgaLog.moreError">
          {{ orga.loadFailed }}
        </p>

        <p class="text-caption text-ink-muted" data-testid="orgaLog.caption">{{ orga.log.caption }}</p>
      </template>
    </OrgaScreen>
  </div>
</template>
