<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { firstName, stamp } from '~/components/orga/core/format'
import { orga } from '~/copy/orga'
import type { LogEntry } from '~/data/admin'
import { membersPath, useOrgaStore } from '~/stores/orga'
import BFigure from '../kit/BFigure.vue'
import BHead from '../kit/BHead.vue'
import BHero from '../kit/BHero.vue'
import BLabel from '../kit/BLabel.vue'
import BRow from '../kit/BRow.vue'
import BWeekendCard from '../orga/BWeekendCard.vue'

// Die Orga in language B (layout-sketches/b-3-orga.png, 2nd column): a "Heute" screen like
// Friends. The head carries today's date as its eyebrow; the hero is what is on today — a
// birthday with "Gratulieren", else an open report, else (through the card below) the next
// weekend. The Kreis becomes figures, the weekend a card with the faces of who is going, and
// what is left — Einladungen, Protokoll — rows without a box. The logic is
// pages/orga/index.vue's, unchanged.
useHead({ title: orga.tab })

const store = useOrgaStore()
const o = computed(() => store.overview)

onMounted(() => void store.loadOverview())

// "heute" turns into "gestern" at midnight with the screen open.
const now = ref(new Date())
let clock: ReturnType<typeof setInterval> | undefined
onMounted(() => (clock = setInterval(() => (now.value = new Date()), 60_000)))
onBeforeUnmount(() => clearInterval(clock))

/** "Dienstag · 6. Oktober", the date over the title. */
const today = computed(() => {
  const at = now.value
  const weekday = new Intl.DateTimeFormat('de-DE', { weekday: 'long', timeZone: 'Europe/Berlin' }).format(at)
  const date = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'long', timeZone: 'Europe/Berlin' }).format(at)
  return `${weekday} · ${date}`
})

const next = computed(() => o.value?.nextWeekend ?? null)
const birthdays = computed(() => o.value?.birthdaysToday ?? [])
const birthdaysWeek = computed(() => birthdays.value.length + (o.value?.birthdaysThisWeek.length ?? 0))
const reportsOpen = computed(() => o.value?.reportsOpen ?? 0)

/** One hero: the birthday, else an open report; with neither, the weekend card below is it. */
const hero = computed<'birthday' | 'reports' | 'none'>(() =>
  birthdays.value.length ? 'birthday' : reportsOpen.value > 0 ? 'reports' : 'none',
)

/** Who joined in the last seven days, as the caption of the figure: "Lena, Sophie und 14 weitere". */
const newNames = computed(() => {
  const all = store.newMembers
  const named = all.map((m) => firstName(m.name)).filter(Boolean)
  if (!named.length) return null
  const shown = named.slice(0, 2)
  const rest = all.length - shown.length
  return rest > 0 ? `${shown.join(', ')} und ${rest} weitere` : shown.join(', ')
})

const reportsCaption = computed(() =>
  store.newestReportAt ? orga.overview.newestReport(stamp(store.newestReportAt, now.value)) : orga.overview.noReports,
)

const lastLog = computed(() => store.lastLog)
const logLine = (e: LogEntry) =>
  `${firstName(e.actorName) || orga.log.someone} ${orga.log.actions[e.action](e.targetLabel ?? orga.log.unknownTarget, e.detail ?? {})}`

async function congratulate(memberId: string) {
  const conversation = await store.conversationFor(memberId)
  if (conversation) await navigateTo(`/inbox/${conversation}`)
}
</script>

<template>
  <div data-testid="orga.screen" :data-status="store.overviewStatus">
    <BHead :eyebrow="today" :title="orga.overview.title" />

    <OrgaCoreState
      v-if="!o"
      :status="store.overviewStatus"
      :error="store.overviewError"
      testid="orga"
      :rows="5"
      @retry="store.loadOverview()"
    />

    <template v-else>
      <!-- Heute: the one thing that is on today. -->
      <BLabel tight>{{ orga.overview.today }}</BLabel>

      <template v-if="hero === 'birthday'">
        <BHero
          v-for="(b, index) in birthdays"
          :key="b.memberId"
          :member-id="b.memberId"
          :name="b.name"
          :class="{ 'b-orga__more': index > 0 }"
          data-testid="orga.birthday"
        >
          <div class="b-orga__who">
            <AppAvatar :member-id="b.memberId" :name="b.name" :city="b.city" :photo="b.avatarUrl ?? undefined" size="lg" />
            <NuxtLink :to="`/orga/mitglieder/${b.memberId}`" class="b-orga__id" data-testid="orga.birthdayMember">
              <span class="b-orga__name" data-testid="orga.birthdayName">{{ b.name }}</span>
              <span class="b-orga__cap">wird heute {{ b.turning }} 🎂</span>
            </NuxtLink>
          </div>
          <div class="b-orga__acts">
            <div v-if="store.isHost" class="b-orga__act">
              <AppButton
                :busy="store.writeBusy === b.memberId"
                :aria-label="orga.overview.congratulateLabel(b.name)"
                data-testid="orga.congratulate"
                @click="congratulate(b.memberId)"
              >
                {{ orga.overview.congratulate }}
              </AppButton>
            </div>
            <NuxtLink to="/orga/geburtstage" class="b-orga__quiet" data-testid="orga.rowBirthdays">
              {{ orga.overview.birthdaysWeek(birthdaysWeek) }}
            </NuxtLink>
          </div>
        </BHero>
      </template>

      <template v-else>
        <!-- Nobody has a birthday: an open report is what is on, else the weekend's card below. -->
        <BHero v-if="hero === 'reports'" glow="var(--color-accent-soft)" data-testid="orga.heroReports">
          <NuxtLink to="/orga/meldungen" class="b-orga__hero-link">
            <span class="b-orga__who">
              <span class="b-orga__icon"><OrgaCoreIcon name="flag" size="lg" /></span>
              <span class="b-orga__id">
                <span class="b-orga__name">{{ orga.overview.reportsBadge(reportsOpen) }}</span>
                <span class="b-orga__cap">{{ reportsCaption }}</span>
              </span>
              <svg class="b-orga__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9.5 5 7 7-7 7" /></svg>
            </span>
          </NuxtLink>
        </BHero>

        <BRow to="/orga/geburtstage" chevron last :class="{ 'b-orga__under': hero === 'reports' }" data-testid="orga.noBirthday">
          <template #lead><OrgaCoreIcon name="cake" /></template>
          <span class="b-orga__quietRow">{{ orga.overview.noBirthdayToday }}</span>
          <template #end>
            <span class="b-orga__cap" data-testid="orga.rowBirthdays">{{ orga.overview.birthdaysWeek(birthdaysWeek) }}</span>
          </template>
        </BRow>
      </template>

      <p v-if="store.writeError" class="b-orga__error" role="alert" data-testid="orga.writeError">{{ store.writeError }}</p>

      <!-- Kreis: the numbers as figures. -->
      <BLabel>{{ orga.overview.circle }}</BLabel>
      <BFigure
        :label="orga.overview.rowMembers"
        :value="o.membersComplete"
        :to="membersPath('all')"
        first
        data-testid="orga.rowMembers"
      />
      <BFigure
        :label="orga.overview.rowNew"
        :value="o.membersNewThisWeek"
        :caption="newNames"
        :to="membersPath('neu')"
        data-testid="orga.rowNew"
      />
      <BFigure
        :label="orga.overview.rowIncomplete"
        :value="o.membersIncomplete"
        :to="membersPath('incomplete')"
        data-testid="orga.rowIncomplete"
      />
      <BFigure
        :label="orga.overview.rowBanned"
        :value="o.membersBanned"
        :to="membersPath('banned')"
        data-testid="orga.rowBanned"
      />
      <BFigure
        :label="`${orga.overview.reports} offen`"
        :value="o.reportsOpen"
        :caption="o.reportsOpen > 0 ? reportsCaption : orga.overview.noReports"
        :accent="o.reportsOpen > 0"
        to="/orga/meldungen"
        data-testid="orga.rowReports"
      />

      <!-- Das nächste Wochenende, als Karte mit den Gesichtern. -->
      <BLabel>
        {{ orga.overview.nextWeekend }}
        <template #end>
          <NuxtLink to="/orga/wochenenden" class="b-orga__quiet b-orga__quiet--sm" data-testid="orga.rowWeekends">
            {{ orga.overview.allWeekends }} ›
          </NuxtLink>
        </template>
      </BLabel>
      <BWeekendCard
        v-if="next"
        :title="next.title"
        :starts-on="next.startsOn"
        :ends-on="next.endsOn"
        :location="next.location"
        :attendees="next.attendees"
        :faces="store.nextAttendees"
        to="/orga/wochenenden"
        data-testid="orga.rowNextWeekend"
      />
      <BRow v-else to="/orga/wochenenden" chevron last data-testid="orga.rowNextWeekend">
        <template #lead><OrgaCoreIcon name="calendar" /></template>
        <span class="b-orga__quietRow">{{ orga.overview.noWeekend }}</span>
      </BRow>

      <!-- Einladungen und Protokoll: Zeilen, keine Kästen. -->
      <BLabel>{{ orga.overview.invites }}</BLabel>
      <BRow to="/orga/einladungen" chevron last data-testid="orga.rowInvites">
        <template #lead><OrgaCoreIcon name="ticket" /></template>
        {{ orga.overview.codes }}
        <template #end>
          <span class="b-orga__cap" data-testid="orga.invitesActive">{{ orga.overview.codesActive(o.invitesActive) }}</span>
        </template>
      </BRow>

      <BLabel>{{ orga.overview.log }}</BLabel>
      <BRow to="/orga/protokoll" chevron last data-testid="orga.rowLog">
        <template #lead>
          <AppAvatar
            v-if="lastLog && lastLog.actorName"
            :member-id="lastLog.actorId"
            :name="lastLog.actorName"
            size="md"
          />
          <OrgaCoreIcon v-else name="history" />
        </template>
        <span class="b-orga__logLine">{{ lastLog ? logLine(lastLog) : orga.overview.emptyLog }}</span>
        <span v-if="lastLog" class="b-orga__cap">{{ stamp(lastLog.at, now) }}</span>
      </BRow>
    </template>
  </div>
</template>

<style scoped>
.b-orga__who {
  display: flex;
  align-items: center;
  gap: var(--spacing-md);
}
.b-orga__id {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  color: var(--color-ink);
  text-decoration: none;
}
.b-orga__hero-link {
  display: block;
  color: var(--color-ink);
  text-decoration: none;
}
.b-orga__name {
  font-family: var(--font-serif);
  font-style: italic;
  font-weight: 500;
  font-size: var(--text-title);
  line-height: var(--text-title--line-height);
  overflow-wrap: anywhere;
}
.b-orga__cap {
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink-muted);
}
.b-orga__quietRow {
  font-size: var(--text-body);
  color: var(--color-ink-muted);
}
.b-orga__logLine {
  font-size: var(--text-label);
  line-height: var(--text-label--line-height);
}
.b-orga__icon {
  display: flex;
  width: var(--size-avatar-lg);
  height: var(--size-avatar-lg);
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-pill);
  background: var(--color-accent-soft);
  color: var(--color-accent);
}
.b-orga__acts {
  display: flex;
  align-items: center;
  gap: var(--spacing-sm);
  margin-top: var(--spacing-md);
}
.b-orga__act {
  flex: 1;
  min-width: 0;
}
.b-orga__quiet {
  display: inline-flex;
  align-items: center;
  min-height: var(--size-touch);
  padding: 0 var(--spacing-sm);
  font-size: var(--text-label);
  font-weight: 500;
  color: var(--color-accent);
  text-decoration: none;
  white-space: nowrap;
}
.b-orga__quiet--sm {
  min-height: 0;
  padding: 0;
  font-size: var(--text-caption);
  font-weight: 400;
}
.b-orga__more {
  margin-top: var(--spacing-sm);
}
.b-orga__under {
  margin-top: var(--spacing-xs);
}
.b-orga__chev {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  color: var(--color-ink-faint);
}
.b-orga__error {
  margin: var(--spacing-sm) 0 0;
  font-size: var(--text-caption);
  color: var(--color-error);
}
</style>
