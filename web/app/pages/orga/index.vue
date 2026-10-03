<script setup lang="ts">
import { firstName, fmtRange, longDay, stamp } from '~/components/orga/core/format'
import { orga } from '~/copy/orga'
import { membersPath, useOrgaStore } from '~/stores/orga'

// Übersicht, the root of the Orga tab (spec 4.6, #23; Orga prototype variant C,
// the owner's choice): grouped rows like Einstellungen. "Heute" first, today's
// birthdays with "Gratulieren" (the host only) and the way to all birthdays;
// then Kreis, Wochenenden, Einladungen and Sicherheit, each row with its count.
// Admins only (the route middleware); an admin without a profile of her own gets
// it all the same.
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

const next = computed(() => o.value?.nextWeekend ?? null)
const lastLogLine = computed(() => {
  const l = store.lastLog
  return l ? orga.overview.lastLog(firstName(l.actorName) || orga.log.someone, stamp(l.at, now.value)) : orga.overview.emptyLog
})

async function congratulate(memberId: string) {
  const conversation = await store.conversationFor(memberId)
  if (conversation) await navigateTo(`/inbox/${conversation}`)
}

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
      <!-- Heute: today's birthdays with "Gratulieren" (the host only), then the way to all of them. -->
      <OrgaCoreGroup :label="orga.overview.today">
        <OrgaCoreRow
          v-for="b in o.birthdaysToday"
          :key="b.memberId"
          :chevron="false"
          data-testid="orga.birthday"
        >
          <template #lead>
            <AppAvatar :member-id="b.memberId" :name="b.name" :city="b.city" :photo="b.avatarUrl ?? undefined" size="sm" />
          </template>
          <NuxtLink
            :to="`/orga/mitglieder/${b.memberId}`"
            class="block min-w-0 rounded-sm focus-visible:outline-2 focus-visible:outline-accent"
            data-testid="orga.birthdayMember"
          >
            <span class="block truncate font-serif text-body font-semibold text-ink italic" data-testid="orga.birthdayName">{{ b.name }}</span>
            <span class="block truncate text-caption text-ink-muted">{{ orga.overview.turningToday(b.turning) }}</span>
          </NuxtLink>
          <template #trail>
            <!-- A quiet text action at the row's end, as in variant C (a full button's padding squeezed the name). -->
            <button
              v-if="store.isHost"
              type="button"
              class="min-h-(--size-touch) shrink-0 rounded-sm px-xs text-label font-medium text-accent focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
              :disabled="store.writeBusy === b.memberId"
              :aria-busy="store.writeBusy === b.memberId"
              :aria-label="orga.overview.congratulateLabel(b.name)"
              data-testid="orga.congratulate"
              @click="congratulate(b.memberId)"
            >
              {{ orga.overview.congratulate }}
            </button>
          </template>
        </OrgaCoreRow>
        <OrgaCoreRow v-if="!o.birthdaysToday.length" :title="orga.overview.noBirthdayToday" muted data-testid="orga.noBirthday">
          <template #lead><OrgaCoreIcon name="cake" /></template>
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
      <p v-if="store.writeError" class="-mt-md px-card text-caption text-error" role="alert" data-testid="orga.writeError">
        {{ store.writeError }}
      </p>

      <!-- The rows: C's groups -->
      <OrgaCoreGroup :label="orga.overview.circle">
        <OrgaCoreRow :to="membersPath('all')" :title="orga.overview.rowMembers" data-testid="orga.rowMembers">
          <template #lead><OrgaCoreIcon name="people" /></template>
          <template #trail><OrgaCoreCount data-testid="orga.membersCount">{{ o.membersComplete }}</OrgaCoreCount></template>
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
            <OrgaCoreCount
              :badge="o.reportsOpen > 0"
              :aria-label="orga.overview.reportsBadge(o.reportsOpen)"
              data-testid="orga.reportsCount"
            >
              {{ o.reportsOpen }}
            </OrgaCoreCount>
          </template>
        </OrgaCoreRow>
        <OrgaCoreRow to="/orga/protokoll" :title="orga.overview.log" :sub="lastLogLine" data-testid="orga.rowLog">
          <template #lead><OrgaCoreIcon name="history" /></template>
        </OrgaCoreRow>
      </OrgaCoreGroup>
    </div>
  </div>
</template>
