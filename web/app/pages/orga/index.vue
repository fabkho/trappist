<script setup lang="ts">
import { dayMonth, daysUntil, firstName, fmtRange, longDay, shortWeekday, stamp } from '~/components/orga/core/format'
import { orga } from '~/copy/orga'
import { membersPath, useOrgaStore } from '~/stores/orga'

// Übersicht, the root of the Orga tab (spec 4.6, #23; Orga prototype: variant
// A's Bento tiles as the head, then variant C's grouped rows). The tiles: how
// many members and who is new, the open reports, today's birthday with
// "Gratulieren" (the host only), the next weekend with who is coming. The rows
// lead into every section with its count. Admins only (the route middleware);
// an admin without a profile of her own gets it all the same.
definePageMeta({ layout: 'tabs', pageTransition: { name: 'tab', mode: 'out-in' } })
useHead({ title: orga.tab })

const store = useOrgaStore()
const o = computed(() => store.overview)

onMounted(() => void store.loadOverview())

// "heute" turns into "gestern" at midnight with the screen open.
const now = ref(new Date())
let clock: ReturnType<typeof setInterval> | undefined
onMounted(() => (clock = setInterval(() => (now.value = new Date()), 60_000)))
onBeforeUnmount(() => clearInterval(clock))

const newFaces = computed(() => store.newMembers.slice(0, 3))
const weekBirthdays = computed(() => o.value?.birthdaysThisWeek.slice(0, 3) ?? [])
const next = computed(() => o.value?.nextWeekend ?? null)
const nextFaces = computed(() => store.nextAttendees.filter((a) => a.name).slice(0, 5))
const lastLogLine = computed(() => {
  const l = store.lastLog
  return l ? orga.overview.lastLog(firstName(l.actorName) || orga.log.someone, stamp(l.at, now.value)) : orga.overview.emptyLog
})

async function congratulate(memberId: string) {
  const conversation = await store.conversationFor(memberId)
  if (conversation) await navigateTo(`/inbox/${conversation}`)
}

const tileLink =
  'block rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
</script>

<template>
  <div data-testid="orga.screen" :data-status="store.overviewStatus">
    <ShellNavBar :title="orga.overview.title" />
    <p class="-mt-sm pb-md text-label text-ink-muted" data-testid="orga.date">{{ longDay(now) }}</p>

    <OrgaCoreState
      v-if="!o"
      :status="store.overviewStatus"
      :error="store.overviewError"
      testid="orga"
      :rows="5"
      @retry="store.loadOverview()"
    />

    <div v-else class="flex flex-col gap-lg">
      <!-- The head: A's tiles -->
      <div class="flex flex-col gap-sm">
        <div class="grid grid-cols-2 gap-sm">
          <NuxtLink to="/orga/mitglieder" :class="tileLink" data-testid="orga.tileMembers">
            <AppTile flush class="relative flex h-full min-h-(--size-avatar-xl) flex-col justify-between px-md py-sm">
              <span class="absolute top-sm right-sm text-ink-faint" aria-hidden="true"><ShellIcon name="chevronRight" size="sm" /></span>
              <p class="font-serif text-display leading-none font-medium text-ink tabular-nums" data-testid="orga.membersCount">
                {{ o.membersComplete }}
              </p>
              <div class="mt-sm">
                <p class="text-caption text-ink">{{ orga.overview.members }}</p>
                <p class="flex items-center gap-xs text-caption text-ink-muted" data-testid="orga.membersNew">
                  <span v-if="newFaces.length" class="flex">
                    <AppAvatar
                      v-for="(m, i) in newFaces"
                      :key="m.id"
                      :member-id="m.id"
                      :name="m.name ?? m.email"
                      :photo="m.avatarUrl ?? undefined"
                      size="xs"
                      ring="surface"
                      :class="i ? '-ml-xs' : ''"
                    />
                  </span>
                  {{ orga.overview.newCount(o.membersNewThisWeek) }}
                </p>
              </div>
            </AppTile>
          </NuxtLink>

          <NuxtLink to="/orga/meldungen" :class="tileLink" data-testid="orga.tileReports">
            <AppTile
              :tone="o.reportsOpen > 0 ? 'accent' : 'quiet'"
              flush
              class="relative flex h-full min-h-(--size-avatar-xl) flex-col justify-between px-md py-sm"
            >
              <span class="absolute top-sm right-sm" :class="o.reportsOpen > 0 ? 'text-accent' : 'text-ink-faint'" aria-hidden="true">
                <ShellIcon name="chevronRight" size="sm" />
              </span>
              <p class="font-serif text-display leading-none font-medium tabular-nums" data-testid="orga.reportsCount">
                {{ o.reportsOpen }}
              </p>
              <div class="mt-sm">
                <p class="text-caption">{{ orga.overview.reportsOpen(o.reportsOpen) }}</p>
                <p class="truncate text-caption opacity-80">
                  {{
                    o.reportsOpen > 0 && store.newestReportAt
                      ? orga.overview.newestReport(stamp(store.newestReportAt, now))
                      : orga.overview.noReports
                  }}
                </p>
              </div>
            </AppTile>
          </NuxtLink>
        </div>

        <!-- Geburtstag heute -->
        <AppTile flush class="flex flex-col overflow-hidden" data-testid="orga.birthdayTile">
          <div class="flex flex-col gap-md p-card">
            <div class="flex items-center gap-sm">
              <span class="text-accent"><OrgaCoreIcon name="cake" size="sm" /></span>
              <SectionLabel class="min-w-0 flex-1">{{ orga.overview.birthdayToday }}</SectionLabel>
              <span class="text-caption text-ink-faint">{{ dayMonth(now) }}</span>
            </div>

            <p v-if="!o.birthdaysToday.length" class="text-body text-ink-muted" data-testid="orga.noBirthday">
              {{ orga.overview.noBirthdayToday }}
            </p>

            <!-- The first one large (A's tile), any other on a line of her own. -->
            <div v-for="(b, i) in o.birthdaysToday" :key="b.memberId" class="flex flex-col gap-md" data-testid="orga.birthday">
              <div class="flex items-center gap-md">
                <NuxtLink
                  :to="`/orga/mitglieder/${b.memberId}`"
                  class="flex min-w-0 flex-1 items-center gap-md rounded-md focus-visible:outline-2 focus-visible:outline-accent"
                  data-testid="orga.birthdayMember"
                >
                  <AppAvatar :member-id="b.memberId" :name="b.name" :city="b.city" :photo="b.avatarUrl ?? undefined" :size="i === 0 ? 'lg' : 'md'" />
                  <span class="min-w-0 flex-1">
                    <span
                      class="block truncate font-serif font-medium text-ink italic"
                      :class="i === 0 ? 'text-heading' : 'text-body'"
                      data-testid="orga.birthdayName"
                    >
                      {{ b.name }}
                    </span>
                    <span class="block truncate text-caption text-ink-muted">{{ orga.overview.turning(b.turning, b.city) }}</span>
                  </span>
                </NuxtLink>
                <AppButton
                  v-if="store.isHost && i > 0"
                  tone="secondary"
                  :block="false"
                  :busy="store.writeBusy === b.memberId"
                  :aria-label="orga.overview.congratulateLabel(b.name)"
                  data-testid="orga.congratulate"
                  @click="congratulate(b.memberId)"
                >
                  {{ orga.overview.congratulate }}
                </AppButton>
              </div>
              <AppButton
                v-if="store.isHost && i === 0"
                :busy="store.writeBusy === b.memberId"
                :aria-label="orga.overview.congratulateLabel(b.name)"
                data-testid="orga.congratulate"
                @click="congratulate(b.memberId)"
              >
                {{ orga.overview.congratulate }}
              </AppButton>
            </div>
            <p v-if="store.writeError" class="text-caption text-error" role="alert" data-testid="orga.writeError">{{ store.writeError }}</p>
          </div>

          <NuxtLink
            to="/orga/geburtstage"
            class="flex min-h-(--size-touch) items-center gap-sm bg-surface-low px-card py-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
            data-testid="orga.birthdaysWeek"
          >
            <span class="flex-1 text-caption text-ink-muted">{{ orga.overview.thisWeek }}</span>
            <template v-if="weekBirthdays.length">
              <span v-for="b in weekBirthdays" :key="b.memberId" class="flex items-center gap-xs">
                <AppAvatar :member-id="b.memberId" :name="b.name" :photo="b.avatarUrl ?? undefined" size="xs" />
                <span class="text-caption text-ink tabular-nums">{{ shortWeekday(b.birthday) }}</span>
              </span>
            </template>
            <span v-else class="text-caption text-ink-faint">{{ orga.overview.nobodyThisWeek }}</span>
          </NuxtLink>
        </AppTile>

        <!-- Nächstes Wochenende -->
        <NuxtLink to="/orga/wochenenden" :class="tileLink" data-testid="orga.tileWeekend">
          <AppTile class="flex flex-col gap-sm">
            <div class="flex items-center gap-sm">
              <SectionLabel class="min-w-0 flex-1">{{ orga.overview.nextWeekend }}</SectionLabel>
              <span v-if="next" class="text-caption text-ink-faint tabular-nums">{{ orga.overview.inDays(daysUntil(next.startsOn, now)) }}</span>
            </div>
            <template v-if="next">
              <div>
                <p class="font-serif text-heading font-medium text-ink italic" data-testid="orga.weekendTitle">{{ next.title }}</p>
                <p class="text-caption text-ink-muted">{{ fmtRange(next.startsOn, next.endsOn) }} · {{ next.location }}</p>
              </div>
              <div class="flex items-center gap-sm">
                <span v-if="nextFaces.length" class="flex">
                  <AppAvatar
                    v-for="(a, i) in nextFaces"
                    :key="a.memberId"
                    :member-id="a.memberId"
                    :name="a.name ?? ''"
                    :photo="a.avatarUrl ?? undefined"
                    size="sm"
                    ring="surface"
                    :class="i ? '-ml-sm' : ''"
                  />
                </span>
                <span class="text-caption text-ink-muted" data-testid="orga.weekendAttendees">{{ orga.overview.attendees(next.attendees) }}</span>
              </div>
            </template>
            <p v-else class="text-body text-ink-muted">{{ orga.overview.noWeekend }}</p>
          </AppTile>
        </NuxtLink>
      </div>

      <!-- The rows: C's groups -->
      <OrgaCoreGroup :label="orga.overview.circle">
        <OrgaCoreRow :to="membersPath('all')" :title="orga.overview.rowMembers" data-testid="orga.rowMembers">
          <template #lead><OrgaCoreIcon name="people" /></template>
          <template #trail><OrgaCoreCount>{{ o.membersComplete }}</OrgaCoreCount></template>
        </OrgaCoreRow>
        <OrgaCoreRow :to="membersPath('neu')" :title="orga.overview.rowNew" data-testid="orga.rowNew">
          <template #lead><OrgaCoreIcon name="userPlus" /></template>
          <template #trail><OrgaCoreCount>{{ o.membersNewThisWeek }}</OrgaCoreCount></template>
        </OrgaCoreRow>
        <OrgaCoreRow :to="membersPath('incomplete')" :title="orga.overview.rowIncomplete" data-testid="orga.rowIncomplete">
          <template #lead><OrgaCoreIcon name="pencil" /></template>
          <template #trail><OrgaCoreCount>{{ o.membersIncomplete }}</OrgaCoreCount></template>
        </OrgaCoreRow>
        <OrgaCoreRow :to="membersPath('banned')" :title="orga.overview.rowBanned" data-testid="orga.rowBanned">
          <template #lead><OrgaCoreIcon name="lock" /></template>
          <template #trail><OrgaCoreCount>{{ o.membersBanned }}</OrgaCoreCount></template>
        </OrgaCoreRow>
        <OrgaCoreRow
          to="/orga/geburtstage"
          :title="orga.overview.rowBirthdays"
          :sub="orga.overview.birthdaysWeek(o.birthdaysToday.length + o.birthdaysThisWeek.length)"
          data-testid="orga.rowBirthdays"
        >
          <template #lead><OrgaCoreIcon name="cake" /></template>
        </OrgaCoreRow>
      </OrgaCoreGroup>

      <OrgaCoreGroup :label="orga.overview.weekends">
        <OrgaCoreRow
          v-if="next"
          to="/orga/wochenenden"
          :title="next.title"
          :sub="`${fmtRange(next.startsOn, next.endsOn)} · ${orga.overview.attendees(next.attendees)}`"
          data-testid="orga.rowNextWeekend"
        >
          <template #lead><OrgaCoreIcon name="calendar" /></template>
        </OrgaCoreRow>
        <OrgaCoreRow to="/orga/wochenenden" :title="orga.overview.allWeekends" data-testid="orga.rowWeekends">
          <template #lead><OrgaCoreIcon name="book" /></template>
        </OrgaCoreRow>
      </OrgaCoreGroup>

      <OrgaCoreGroup :label="orga.overview.invites">
        <OrgaCoreRow to="/orga/einladungen" :title="orga.overview.codes" data-testid="orga.rowInvites">
          <template #lead><OrgaCoreIcon name="ticket" /></template>
          <template #trail><OrgaCoreCount data-testid="orga.invitesActive">{{ orga.overview.codesActive(o.invitesActive) }}</OrgaCoreCount></template>
        </OrgaCoreRow>
      </OrgaCoreGroup>

      <OrgaCoreGroup :label="orga.overview.safety">
        <OrgaCoreRow to="/orga/meldungen" :title="orga.overview.reports" data-testid="orga.rowReports">
          <template #lead><OrgaCoreIcon name="flag" /></template>
          <template #trail>
            <OrgaCoreCount v-if="o.reportsOpen > 0" badge :aria-label="orga.overview.reportsBadge(o.reportsOpen)">{{ o.reportsOpen }}</OrgaCoreCount>
          </template>
        </OrgaCoreRow>
        <OrgaCoreRow to="/orga/protokoll" :title="orga.overview.log" :sub="lastLogLine" data-testid="orga.rowLog">
          <template #lead><OrgaCoreIcon name="history" /></template>
        </OrgaCoreRow>
      </OrgaCoreGroup>
    </div>
  </div>
</template>
