<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { firstName, stamp } from '~/components/orga/core/format'
import { dateRange } from '~/components/orga/content/format'
import { orga } from '~/copy/orga'
import { orgaContent } from '~/copy/orga-content'
import { membersPath, useOrgaStore } from '~/stores/orga'
import CAmbient from '../ui/CAmbient.vue'
import CAvatar from '../ui/CAvatar.vue'
import CButton from '../ui/CButton.vue'
import CIcon from '../ui/CIcon.vue'
import CRow from '../ui/CRow.vue'
import CRowGroup from '../ui/CRowGroup.vue'
import CGlyph from '../kit/CGlyph.vue'

// Die Orga in layout C: a Libellus tab like Friends. Its own head under the status bar — the
// mono date as the eyebrow over the title — then what is on today as Home's Currently reading
// card (the birthday: her face, her name in the serif, "wird heute 34", Gratulieren), the
// Kreis as the Profile's four figures between hairlines, the next weekend as a raised card lit
// by its own light with the faces of who is going, and everything else as Libellus' grouped
// rows: Meldungen, Protokoll, Codes.
//
// The logic is pages/orga/index.vue's, unchanged, including its test ids.
useHead({ title: orga.tab })

const store = useOrgaStore()
const o = computed(() => store.overview)

onMounted(() => void store.loadOverview())

// "heute" turns into "gestern" at midnight with the screen open.
const now = ref(new Date())
let clock: ReturnType<typeof setInterval> | undefined
onMounted(() => (clock = setInterval(() => (now.value = new Date()), 60_000)))
onBeforeUnmount(() => clearInterval(clock))

/** "Dienstag · 6. Okt." — the same mono eyebrow Friends carries over its greeting. */
const today = computed(() => {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', ...options }).format(now.value)
  return `${part({ weekday: 'long' })} · ${part({ day: 'numeric', month: 'short' })}`
})

const next = computed(() => o.value?.nextWeekend ?? null)
const birthdays = computed(() => o.value?.birthdaysToday ?? [])
const birthdaysWeek = computed(() => birthdays.value.length + (o.value?.birthdaysThisWeek.length ?? 0))

/** Who joined in the last seven days, as the figure's line: "Lena, Sophie und 14 weitere". */
const newNames = computed(() => {
  const all = store.newMembers
  const named = all.map((m) => firstName(m.name)).filter(Boolean)
  if (!named.length) return ''
  const shown = named.slice(0, 2)
  const rest = all.length - shown.length
  return rest > 0 ? `${shown.join(', ')} und ${rest} weitere` : shown.join(', ')
})

/** The Kreis, as Libellus sets the Profile's figures: two by two, between hairlines. */
const figures = computed(() => {
  const overview = o.value
  if (!overview) return []
  return [
    {
      key: 'members',
      label: orga.overview.rowMembers,
      value: overview.membersComplete,
      line: '',
      to: membersPath('all'),
      testid: 'orga.rowMembers',
      valueTestid: 'orga.membersCount',
      edge: 'border-r-(length:--stroke-hairline) border-b-(length:--stroke-hairline) pr-md',
    },
    {
      key: 'new',
      label: orga.overview.rowNew,
      value: overview.membersNewThisWeek,
      line: newNames.value,
      to: membersPath('neu'),
      testid: 'orga.rowNew',
      edge: 'border-b-(length:--stroke-hairline) pl-md',
    },
    {
      key: 'incomplete',
      label: orga.overview.rowIncomplete,
      value: overview.membersIncomplete,
      line: '',
      to: membersPath('incomplete'),
      testid: 'orga.rowIncomplete',
      edge: 'border-r-(length:--stroke-hairline) pr-md',
    },
    {
      key: 'banned',
      label: orga.overview.rowBanned,
      value: overview.membersBanned,
      line: '',
      to: membersPath('banned'),
      testid: 'orga.rowBanned',
      edge: 'pl-md',
    },
  ]
})

const reportsCaption = computed(() =>
  store.newestReportAt ? orga.overview.newestReport(stamp(store.newestReportAt, now.value)) : orga.overview.noReports,
)

const lastLogLine = computed(() => {
  const l = store.lastLog
  return l ? orga.overview.lastLog(firstName(l.actorName) || orga.log.someone, stamp(l.at, now.value)) : orga.overview.emptyLog
})

/** Who is going to the next weekend, where the Orga already knows them. */
const faces = computed(() => store.nextAttendees.slice(0, 5))

async function congratulate(memberId: string) {
  const conversation = await store.conversationFor(memberId)
  if (conversation) await navigateTo(`/inbox/${conversation}`)
}
</script>

<template>
  <div class="bar-top" data-testid="orga.screen" :data-status="store.overviewStatus">
    <!-- The head, as Friends carries one: the date in mono over the title. -->
    <header class="flex min-w-0 flex-col gap-sm pb-bar">
      <p class="eyebrow" data-testid="orga.date">{{ today }}</p>
      <h1 class="truncate text-large-title">{{ orga.overview.title }}</h1>
    </header>

    <div v-if="!o && store.overviewStatus === 'error'" class="flex flex-col gap-sm pt-lg" data-testid="orga.loadError">
      <ErrorBanner>{{ store.overviewError || orga.loadFailed }}</ErrorBanner>
      <CButton tone="secondary" size="md" data-testid="orga.retry" @click="store.loadOverview()">{{ orga.retry }}</CButton>
    </div>

    <div
      v-else-if="!o"
      class="flex flex-col gap-sm pt-lg"
      role="status"
      :aria-label="orga.loading"
      data-testid="orga.loading"
    >
      <div v-for="n in 5" :key="n" class="skeleton wave h-(--size-row)" :style="{ '--wave': n * 0.12 }" />
    </div>

    <div v-else class="flex flex-col gap-xl pt-sm">
      <!-- 1 · Heute: the birthday on a raised card lit by her own light, as Home lights a book. -->
      <section>
        <div class="flex h-(--size-touch) items-center justify-between">
          <h2 class="eyebrow">{{ orga.overview.today }}</h2>
          <NuxtLink
            to="/orga/geburtstage"
            class="figures -mr-sm flex min-h-(--size-touch) items-center gap-xxs px-sm text-footnote text-ink-faint"
            data-testid="orga.rowBirthdays"
          >
            {{ orga.overview.birthdaysWeek(birthdaysWeek) }}
            <CIcon name="chevron" :size="13" />
          </NuxtLink>
        </div>

        <div v-if="birthdays.length" class="flex flex-col gap-ms">
          <article
            v-for="b in birthdays"
            :key="b.memberId"
            class="relative flex flex-col overflow-hidden rounded-lg bg-surface-raised p-inset shadow-raised edge-faint"
            data-testid="orga.birthday"
          >
            <CAmbient :title="b.name" shape="card" />
            <div class="relative flex gap-md">
              <CAvatar :member-id="b.memberId" :name="b.name" :photo="b.avatarUrl ?? undefined" size="xl" />
              <NuxtLink
                :to="`/orga/mitglieder/${b.memberId}`"
                class="flex min-w-0 flex-1 flex-col gap-xxs pt-xxs"
                data-testid="orga.birthdayMember"
              >
                <span class="book-title truncate text-book-title" data-testid="orga.birthdayName">{{ b.name }}</span>
                <span class="truncate text-body text-ink-muted">{{ orga.overview.turningToday(b.turning) }}</span>
                <span v-if="b.city" class="figures truncate text-meta text-ink-faint">{{ b.city }}</span>
              </NuxtLink>
            </div>
            <div v-if="store.isHost" class="relative mt-md flex justify-end">
              <CButton
                size="sm"
                :disabled="store.writeBusy === b.memberId"
                :aria-label="orga.overview.congratulateLabel(b.name)"
                data-testid="orga.congratulate"
                @click="congratulate(b.memberId)"
              >
                {{ orga.overview.congratulate }}
              </CButton>
            </div>
          </article>
        </div>

        <CRowGroup v-else>
          <CRow to="/orga/geburtstage" :label="orga.overview.noBirthdayToday" chevron data-testid="orga.noBirthday">
            <template #lead><CGlyph name="cake" :size="18" class="text-ink-faint" /></template>
          </CRow>
        </CRowGroup>

        <p v-if="store.writeError" class="pt-sm text-caption text-error" role="alert" data-testid="orga.writeError">
          {{ store.writeError }}
        </p>
      </section>

      <!-- 2 · Der Kreis, as the Profile's figures. -->
      <section>
        <div class="flex h-(--size-touch) items-center">
          <h2 class="eyebrow">{{ orga.overview.circle }}</h2>
        </div>
        <dl class="grid grid-cols-2 border-y-(length:--stroke-hairline) border-hairline-strong">
          <NuxtLink
            v-for="cell in figures"
            :key="cell.key"
            :to="cell.to"
            class="cell flex min-w-0 flex-col gap-xs border-hairline py-md"
            :class="cell.edge"
            :data-testid="cell.testid"
          >
            <dt class="eyebrow">{{ cell.label }}</dt>
            <dd class="value text-figure tabular-nums" :style="{ '--chars': String(cell.value).length }" :data-testid="cell.valueTestid">
              {{ cell.value }}
            </dd>
            <dd class="figures truncate text-meta text-ink-faint">{{ cell.line }}</dd>
          </NuxtLink>
        </dl>
      </section>

      <!-- 3 · Das nächste Wochenende, as a card with the faces of who is going. -->
      <section>
        <div class="flex h-(--size-touch) items-center justify-between">
          <h2 class="eyebrow">{{ orga.overview.nextWeekend }}</h2>
          <NuxtLink
            to="/orga/wochenenden"
            class="figures -mr-sm flex min-h-(--size-touch) items-center gap-xxs px-sm text-footnote text-ink-faint"
            data-testid="orga.rowWeekends"
          >
            {{ orga.overview.allWeekends }}
            <CIcon name="chevron" :size="13" />
          </NuxtLink>
        </div>

        <NuxtLink
          v-if="next"
          to="/orga/wochenenden"
          class="relative flex flex-col overflow-hidden rounded-lg bg-surface-raised p-inset shadow-raised edge-faint"
          data-testid="orga.rowNextWeekend"
        >
          <CAmbient :title="next.title" shape="card" />
          <div class="relative flex min-w-0 flex-col gap-xxs">
            <span class="book-title text-book-title">{{ next.title }}</span>
            <span class="figures text-caption text-ink-muted">
              {{ dateRange(next.startsOn, next.endsOn) }} · {{ next.location }}
            </span>
          </div>
          <div class="relative mt-md flex items-center gap-ms">
            <span v-if="faces.length" class="stack flex">
              <CAvatar
                v-for="face in faces"
                :key="face.memberId"
                :member-id="face.memberId"
                :name="face.name ?? orgaContent.unnamed"
                :photo="face.avatarUrl ?? undefined"
                size="sm"
              />
            </span>
            <span class="figures text-caption text-ink-faint">
              {{ orgaContent.weekends.attendeesCount(next.attendees) }}
            </span>
          </div>
        </NuxtLink>

        <CRowGroup v-else>
          <CRow to="/orga/wochenenden" icon="calendar" :label="orga.overview.noWeekend" chevron data-testid="orga.rowNextWeekend" />
        </CRowGroup>
      </section>

      <!-- 4 · Sicherheit und Einladungen, as Libellus' grouped rows. -->
      <section>
        <div class="flex h-(--size-touch) items-center">
          <h2 class="eyebrow">{{ orga.overview.safety }}</h2>
        </div>
        <CRowGroup>
          <CRow to="/orga/meldungen" icon="flag" :label="orga.overview.reports" chevron data-testid="orga.rowReports">
            <span
              v-if="o.reportsOpen > 0"
              class="figures rounded-pill bg-accent-soft px-sm text-meta text-accent-ink"
              :aria-label="orga.overview.reportsBadge(o.reportsOpen)"
              data-testid="orga.reportsCount"
            >
              {{ o.reportsOpen }}
            </span>
            <span v-else class="figures text-ink-faint" data-testid="orga.reportsCount">{{ reportsCaption }}</span>
          </CRow>
          <CRow to="/orga/protokoll" :label="orga.overview.log" chevron mono :value="lastLogLine" data-testid="orga.rowLog">
            <template #lead><CGlyph name="history" :size="18" class="text-ink-faint" /></template>
          </CRow>
        </CRowGroup>
      </section>

      <section>
        <div class="flex h-(--size-touch) items-center">
          <h2 class="eyebrow">{{ orga.overview.invites }}</h2>
        </div>
        <CRowGroup>
          <CRow to="/orga/einladungen" :label="orga.overview.codes" chevron data-testid="orga.rowInvites">
            <template #lead><CGlyph name="ticket" :size="18" class="text-ink-faint" /></template>
            <span class="figures text-ink-muted" data-testid="orga.invitesActive">{{ orga.overview.codesActive(o.invitesActive) }}</span>
          </CRow>
        </CRowGroup>
      </section>
    </div>
  </div>
</template>

<style scoped>
/* The figure cell measures itself against its own width, as Libellus' Profile does. */
.cell {
  container-type: inline-size;
}
.cell > :last-child {
  min-height: var(--text-meta--line-height);
}
.value {
  display: flex;
  height: var(--text-figure--line-height);
  align-items: center;
  font-size: min(var(--text-figure), calc(100cqi / (max(var(--chars, 3), 3) * 0.62)));
}

/* The faces of who is going, overlapping as a small stack. */
.stack > * + * {
  margin-left: calc(-1 * var(--spacing-sm));
}
.stack > * {
  box-shadow: 0 0 0 2px var(--color-surface-raised);
}
</style>
