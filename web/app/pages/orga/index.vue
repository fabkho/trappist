<script setup lang="ts">
import { eyebrowDay, firstName, fmtRange, stamp } from '~/components/orga/format'
import { orga } from '~/copy/orga'
import { weekendLabel } from '~/copy/volumes'
import { MAIL_LOG_ACTIONS } from '~/data/admin'
import { membersPath, useOrgaStore } from '~/stores/orga'

// Übersicht, the root of the Orga tab (spec 4.6, #23), as a Libellus tab like Friends: its own
// head under the status bar — the date in mono over the large title —, then what is on today
// as Home's Currently reading card (the birthday: her face, her name in the serif, "wird
// heute 34", Gratulieren for the host), the Kreis as the Profile's four figures between
// hairlines (the counts stay here, the owner's call), the next weekend as a raised card with the
// faces of who is going, and Sicherheit, Einladungen and Profile (Profil-Auswahl) as Libellus'
// grouped rows.
// Admins only (the route middleware); an admin without a profile of her own gets it all the same.
definePageMeta({ layout: 'tabs' })
useHead({ title: orga.tab })

const store = useOrgaStore()
const o = computed(() => store.overview)

onMounted(() => void store.loadOverview())

// "heute" turns into "gestern" at midnight with the screen open.
const now = ref(new Date())
let clock: ReturnType<typeof setInterval> | undefined
onMounted(() => (clock = setInterval(() => (now.value = new Date()), 60_000)))
onBeforeUnmount(() => clearInterval(clock))

// The page comes in once after its placeholders (docs/MOTION.md, Loading); a revisit with the
// overview already there simply shows it.
const arriving = useArrival(() => !o.value)

const next = computed(() => o.value?.nextWeekend ?? null)
const birthdays = computed(() => o.value?.birthdaysToday ?? [])
const birthdaysWeek = computed(() => birthdays.value.length + (o.value?.birthdaysThisWeek.length ?? 0))

/** Who joined in the last seven days, as the figure's line: "Lena, Sophie und 14 weitere". */
const newNames = computed(() => {
  const all = store.newMembers
  const named = all.map((m) => firstName(m.name)).filter(Boolean)
  if (!named.length) return ''
  const shown = named.slice(0, 2)
  return orga.overview.newNames(shown, all.length - shown.length)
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
      valueTestid: undefined,
      edge: 'border-b-(length:--stroke-hairline) pl-md',
    },
    {
      key: 'incomplete',
      label: orga.overview.rowIncomplete,
      value: overview.membersIncomplete,
      line: '',
      to: membersPath('incomplete'),
      testid: 'orga.rowIncomplete',
      valueTestid: undefined,
      edge: 'border-r-(length:--stroke-hairline) pr-md',
    },
    {
      key: 'banned',
      label: orga.overview.rowBanned,
      value: overview.membersBanned,
      line: '',
      to: membersPath('banned'),
      testid: 'orga.rowBanned',
      valueTestid: undefined,
      edge: 'pl-md',
    },
  ]
})

const reportsCaption = computed(() =>
  store.newestReportAt ? orga.overview.newestReport(stamp(store.newestReportAt, now.value)) : orga.overview.noReports,
)

const lastLogLine = computed(() => {
  const l = store.lastLog
  if (!l) return orga.overview.emptyLog
  const who = MAIL_LOG_ACTIONS.includes(l.action) ? orga.log.system : firstName(l.actorName) || orga.log.someone
  return orga.overview.lastLog(who, stamp(l.at, now.value))
})

/** Only on a day the sign-in mail had trouble: "Fallback heute 3×" / "heute 1× nicht gesendet". */
const mailLine = computed(() => {
  const m = store.mailStatus
  return m && (m.fallbackToday > 0 || m.failedToday > 0) ? orga.overview.mailToday(m.fallbackToday, m.failedToday) : ''
})

/** Who is going to the next weekend, where the Orga already knows them. */
const faces = computed(() => store.nextAttendees.slice(0, 5))

async function congratulate(memberId: string) {
  const conversation = await store.conversationFor(memberId)
  if (conversation) await navigateTo(`/friends/${conversation}`)
}
</script>

<template>
  <div class="bar-top" data-testid="orga.screen" :data-status="store.overviewStatus">
    <!-- The head, as Friends carries one: the date in mono over the title. -->
    <header class="flex min-w-0 flex-col gap-sm pb-bar">
      <p class="eyebrow" data-testid="orga.date">{{ eyebrowDay(now) }}</p>
      <h1 class="truncate text-large-title" data-testid="orga.title">{{ orga.overview.title }}</h1>
    </header>

    <div v-if="!o && store.overviewStatus === 'error'" class="flex flex-col gap-sm pt-lg" data-testid="orga.loadError">
      <p class="rounded-md bg-error-soft p-md text-caption text-error" role="alert">{{ store.overviewError || orga.loadFailed }}</p>
      <UiButton tone="secondary" size="md" data-testid="orga.retry" @click="store.loadOverview()">{{ orga.retry }}</UiButton>
    </div>

    <div v-else-if="!o" class="flex flex-col gap-sm pt-lg" role="status" :aria-label="orga.loading" data-testid="orga.loading">
      <UiSkeleton v-for="n in 5" :key="n" as="div" :wave="n * 0.12" class="h-(--size-row)" />
    </div>

    <div v-else class="flex flex-col gap-xl pt-sm" :class="arriving && 'arrive'">
      <!-- 1 · Heute: the birthday on a raised card, as Home sets the book she is reading. -->
      <section>
        <div class="flex h-(--size-touch) items-center justify-between">
          <h2 class="eyebrow">{{ orga.overview.today }}</h2>
          <NuxtLink
            to="/orga/geburtstage"
            class="figures -mr-sm flex min-h-(--size-touch) items-center gap-xxs px-sm text-footnote text-ink-faint"
            data-testid="orga.rowBirthdays"
          >
            {{ orga.overview.birthdaysWeek(birthdaysWeek) }}
            <UiIcon name="chevron" :size="13" />
          </NuxtLink>
        </div>

        <div v-if="birthdays.length" class="flex flex-col gap-ms">
          <article
            v-for="b in birthdays"
            :key="b.memberId"
            class="relative flex flex-col overflow-hidden rounded-lg bg-surface-raised p-inset shadow-raised edge-faint"
            data-testid="orga.birthday"
          >
            <UiAmbient :colors="null" shape="card" />
            <div class="relative flex gap-md">
              <MemberAvatar :member-id="b.memberId" :name="b.name" :photo="b.avatarUrl" size="xl" />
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
              <UiButton
                size="sm"
                :disabled="store.writeBusy === b.memberId"
                :aria-busy="store.writeBusy === b.memberId"
                :aria-label="orga.overview.congratulateLabel(b.name)"
                data-testid="orga.congratulate"
                @click="congratulate(b.memberId)"
              >
                {{ orga.overview.congratulate }}
              </UiButton>
            </div>
          </article>
        </div>

        <UiRowGroup v-else>
          <UiRow icon="cake" :label="orga.overview.noBirthdayToday" to="/orga/geburtstage" chevron data-testid="orga.noBirthday" />
        </UiRowGroup>

        <p v-if="store.writeError" class="pt-sm text-caption text-error" role="alert" data-testid="orga.writeError">
          {{ store.writeError }}
        </p>
      </section>

      <!-- 2 · Der Kreis, as the Profile's figures. -->
      <section>
        <div class="flex h-(--size-touch) items-center">
          <h2 class="eyebrow">{{ orga.overview.circle }}</h2>
        </div>
        <div class="grid grid-cols-2 border-y-(length:--stroke-hairline) border-hairline-strong">
          <NuxtLink
            v-for="cell in figures"
            :key="cell.key"
            :to="cell.to"
            class="cell flex min-w-0 flex-col gap-xs border-hairline py-md"
            :class="cell.edge"
            :data-testid="cell.testid"
          >
            <span class="eyebrow">{{ cell.label }}</span>
            <span class="value text-figure tabular-nums" :style="{ '--chars': String(cell.value).length }" :data-testid="cell.valueTestid">
              {{ cell.value }}
            </span>
            <span class="figures truncate text-meta text-ink-faint">{{ cell.line }}</span>
          </NuxtLink>
        </div>
      </section>

      <!-- 2b · Groups and buddy reads: numbers only. -->
      <OrgaGroupStats v-if="store.groupStats" :stats="store.groupStats" />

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
            <UiIcon name="chevron" :size="13" />
          </NuxtLink>
        </div>

        <NuxtLink
          v-if="next"
          to="/orga/wochenenden"
          class="relative flex flex-col overflow-hidden rounded-lg bg-surface-raised p-inset shadow-raised edge-faint"
          data-testid="orga.rowNextWeekend"
        >
          <UiAmbient :colors="null" shape="card" />
          <div class="relative flex min-w-0 flex-col gap-xxs">
            <span class="book-title text-book-title">{{ weekendLabel(next) }}</span>
            <span class="figures text-caption text-ink-muted">{{ fmtRange(next.startsOn, next.endsOn) }} · {{ next.location }}</span>
          </div>
          <div class="relative mt-md flex items-center gap-ms">
            <span v-if="faces.length" class="stack flex">
              <MemberAvatar
                v-for="face in faces"
                :key="face.memberId"
                :member-id="face.memberId"
                :name="face.name"
                :photo="face.avatarUrl"
                size="sm"
                solid
              />
            </span>
            <span class="figures text-caption text-ink-faint">{{ orga.overview.attendees(next.attendees) }}</span>
          </div>
        </NuxtLink>

        <UiRowGroup v-else>
          <UiRow icon="calendar" :label="orga.overview.noWeekend" to="/orga/wochenenden" chevron data-testid="orga.rowNextWeekend" />
        </UiRowGroup>
      </section>

      <!-- 4 · Sicherheit and Einladungen, as Libellus' grouped rows. -->
      <section>
        <div class="flex h-(--size-touch) items-center">
          <h2 class="eyebrow">{{ orga.overview.safety }}</h2>
        </div>
        <UiRowGroup>
          <UiRow icon="flag" :label="orga.overview.reports" to="/orga/meldungen" chevron data-testid="orga.rowReports">
            <span
              v-if="o.reportsOpen > 0"
              class="figures rounded-pill bg-accent-soft px-sm text-meta text-accent-ink"
              :aria-label="orga.overview.reportsBadge(o.reportsOpen)"
              data-testid="orga.reportsCount"
            >
              {{ o.reportsOpen }}
            </span>
            <span v-else class="figures text-caption text-ink-faint" data-testid="orga.reportsCount">{{ reportsCaption }}</span>
          </UiRow>
          <UiRow v-if="mailLine" icon="mail" :label="orga.overview.mail" :value="mailLine" to="/orga/protokoll" chevron mono data-testid="orga.rowMail" />
          <UiRow icon="history" :label="orga.overview.log" :value="lastLogLine" to="/orga/protokoll" chevron mono data-testid="orga.rowLog" />
        </UiRowGroup>
      </section>

      <section>
        <div class="flex h-(--size-touch) items-center">
          <h2 class="eyebrow">{{ orga.overview.invites }}</h2>
        </div>
        <UiRowGroup>
          <UiRow icon="ticket" :label="orga.overview.codes" to="/orga/einladungen" chevron data-testid="orga.rowInvites">
            <span class="figures text-caption text-ink-muted" data-testid="orga.invitesActive">{{ orga.overview.codesActive(o.invitesActive) }}</span>
          </UiRow>
        </UiRowGroup>
      </section>

      <!-- 5 · Profile: the genres, drinks and hobbies members pick from (Profil-Auswahl). -->
      <section>
        <div class="flex h-(--size-touch) items-center">
          <h2 class="eyebrow">{{ orga.options.overviewSection }}</h2>
        </div>
        <UiRowGroup>
          <UiRow icon="stack" :label="orga.options.overviewRow" to="/orga/auswahl" chevron data-testid="orga.rowOptions" />
        </UiRowGroup>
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
