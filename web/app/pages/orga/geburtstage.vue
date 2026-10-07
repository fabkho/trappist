<script setup lang="ts">
import { orgaContent as copy } from '~/copy/orga-content'
import type { Birthday } from '~/data/admin'
import { useOrgaContentStore } from '~/stores/orga-content'
import ContentGroup from '~/components/orga/content/ContentGroup.vue'
import ContentRow from '~/components/orga/content/ContentRow.vue'
import ContentCalendar from '~/components/orga/content/ContentCalendar.vue'
import { addDays, monthBounds, todayIso, weekdayDate } from '~/components/orga/content/format'

// Geburtstage (SPEC.md §4.6, #23; layout C, docs/design-sketches/orga): the large
// title, then Heute as a raised card per birthday (face, name in the serif,
// "wird 39", and for the host "Gratulieren": one ink pill when one member has
// her birthday, quiet outlines when several do, so the screen keeps a single lit
// pill), Diese Woche (the six days after today) and the rest of Diesen Monat as
// row groups with the day in mono, then the month view, a month back and forth.
// "Gratulieren" is the host's alone (`my_role().isHost`): it opens her
// conversation with the member (`chat.hostOpen`, no connection needed) and goes
// there. Only the Orga reads dates; the page says so.
definePageMeta({ layout: 'tabs' })
useHead({ title: copy.birthdays.title })

const store = useOrgaContentStore()
const today = todayIso()
const weekEnd = addDays(today, 6)
const [year, monthNo] = today.split('-').map(Number) as [number, number]
const monthEnd = monthBounds(year, monthNo).to
const listEnd = weekEnd > monthEnd ? weekEnd : monthEnd

const shown = ref({ year, month: monthNo })
const monthKey = computed(() => `${shown.value.year}-${String(shown.value.month).padStart(2, '0')}`)

function loadShownMonth() {
  const { from, to } = monthBounds(shown.value.year, shown.value.month)
  void store.loadMonth(monthKey.value, from, to)
}

onMounted(() => {
  void store.loadRole()
  void store.loadUpcoming(today, listEnd)
  loadShownMonth()
})

function moveMonth(step: 1 | -1) {
  const index = shown.value.year * 12 + (shown.value.month - 1) + step
  shown.value = { year: Math.floor(index / 12), month: (index % 12) + 1 }
  loadShownMonth()
}

const todays = computed(() => store.upcoming.filter((b) => b.birthday === today))
const week = computed(() => store.upcoming.filter((b) => b.birthday > today && b.birthday <= weekEnd))
const laterThisMonth = computed(() => store.upcoming.filter((b) => b.birthday > weekEnd && b.birthday <= monthEnd))
const nothingSoon = computed(() => !todays.value.length && !week.value.length && !laterThisMonth.value.length)

const isHost = computed(() => store.role?.isHost === true)

async function congratulate(b: Birthday) {
  const conversationId = await store.congratulate(b.memberId)
  if (conversationId) await navigateTo(`/friends/${conversationId}`)
}

const memberPath = (b: Birthday) => `/orga/mitglieder/${b.memberId}`
</script>

<template>
  <div data-testid="birthdays.screen" :data-status="store.upcomingStatus">
    <OrgaCoreScreen :title="copy.birthdays.title" back-to="/orga" :back-label="copy.back">
      <ErrorBanner v-if="store.congratulateError" data-testid="birthdays.congratulateError">{{ store.congratulateError }}</ErrorBanner>

      <div v-if="store.upcomingStatus === 'error'" class="flex flex-col gap-sm">
        <ErrorBanner data-testid="birthdays.error">{{ store.upcomingError ?? copy.loadFailed }}</ErrorBanner>
        <UiButton tone="secondary" block data-testid="birthdays.retry" @click="store.loadUpcoming(today, listEnd)">{{ copy.retry }}</UiButton>
      </div>

      <div v-else-if="store.upcomingStatus !== 'ready'" class="flex flex-col gap-sm" role="status" :aria-label="copy.loading" data-testid="birthdays.loading">
        <UiSkeleton v-for="n in 3" :key="n" class="h-(--size-row) rounded-md" :wave="(n - 1) / 3" />
      </div>

      <template v-else>
        <!-- Heute: a raised card per birthday, as the Übersicht has it -->
        <section v-if="todays.length" class="flex flex-col gap-sm" data-testid="birthdays.today">
          <h2 class="eyebrow">{{ copy.birthdays.today }}</h2>
          <article
            v-for="b in todays"
            :key="b.memberId"
            class="flex items-center gap-md rounded-lg bg-surface-raised p-inset shadow-raised edge-faint"
            data-testid="birthdays.row"
            :data-member-id="b.memberId"
            :data-date="b.birthday"
          >
            <NuxtLink
              :to="memberPath(b)"
              :aria-label="copy.openMember(b.name)"
              class="flex min-w-0 flex-1 items-center gap-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              data-testid="orga.rowLink"
            >
              <MemberAvatar :member-id="b.memberId" :name="b.name" :photo="b.avatarUrl" size="md" />
              <span class="flex min-w-0 flex-1 flex-col gap-xxs">
                <span class="book-title truncate text-book-title">{{ b.name }}</span>
                <span class="truncate text-caption text-ink-muted">{{ copy.birthdays.todayTurning(b.turning) }}</span>
              </span>
              <UiIcon v-if="!isHost" name="chevron" :size="15" bold class="shrink-0 text-ink-ghost" />
            </NuxtLink>
            <UiButton
              v-if="isHost"
              :tone="todays.length > 1 ? 'secondary' : 'primary'"
              size="sm"
              :disabled="store.congratulating === b.memberId"
              :aria-busy="store.congratulating === b.memberId"
              :aria-label="copy.birthdays.congratulateLabel(b.name)"
              data-testid="birthdays.congratulate"
              @click="congratulate(b)"
            >
              {{ copy.birthdays.congratulate }}
            </UiButton>
          </article>
        </section>

        <!-- Diese Woche -->
        <ContentGroup v-if="week.length" :label="copy.birthdays.thisWeek" :count="week.length" data-testid="birthdays.week">
          <ContentRow
            v-for="b in week"
            :key="b.memberId"
            :to="memberPath(b)"
            :label="copy.openMember(b.name)"
            name
            :chevron="false"
            data-testid="birthdays.row"
            :data-member-id="b.memberId"
            :data-date="b.birthday"
          >
            <template #lead>
              <MemberAvatar :member-id="b.memberId" :name="b.name" :photo="b.avatarUrl" size="sm" />
            </template>
            {{ b.name }}
            <template #sub>{{ copy.birthdays.turning(b.turning) }}</template>
            <template #trail>
              <span class="figures text-meta text-ink-faint" data-testid="birthdays.rowDate">{{ weekdayDate(b.birthday) }}</span>
            </template>
          </ContentRow>
        </ContentGroup>

        <!-- Diesen Monat -->
        <ContentGroup v-if="laterThisMonth.length" :label="copy.birthdays.thisMonth" :count="laterThisMonth.length" data-testid="birthdays.later">
          <ContentRow
            v-for="b in laterThisMonth"
            :key="b.memberId"
            :to="memberPath(b)"
            :label="copy.openMember(b.name)"
            name
            :chevron="false"
            data-testid="birthdays.row"
            :data-member-id="b.memberId"
            :data-date="b.birthday"
          >
            <template #lead>
              <MemberAvatar :member-id="b.memberId" :name="b.name" :photo="b.avatarUrl" size="sm" />
            </template>
            {{ b.name }}
            <template #sub>{{ copy.birthdays.turning(b.turning) }}</template>
            <template #trail>
              <span class="figures text-meta text-ink-faint" data-testid="birthdays.rowDate">{{ weekdayDate(b.birthday) }}</span>
            </template>
          </ContentRow>
        </ContentGroup>

        <!-- Nobody until the month is over: the calendar below shows the next ones. -->
        <div v-if="nothingSoon" class="flex flex-col items-center gap-xs px-md py-lg text-center" data-testid="birthdays.empty">
          <h2 class="text-body text-ink">{{ copy.birthdays.emptyTitle }}</h2>
          <p class="text-caption text-balance text-ink-muted">{{ copy.birthdays.emptyText }}</p>
        </div>
      </template>

      <!-- Monat: the calendar brings its own head, no card around it -->
      <ContentGroup bare>
        <ErrorBanner v-if="store.monthStatus === 'error'" data-testid="birthdays.monthError">{{ store.monthError }}</ErrorBanner>
        <ContentCalendar
          :year="shown.year"
          :month="shown.month"
          :today="today"
          :birthdays="store.months[monthKey] ?? []"
          :loading="!store.months[monthKey]"
          @prev="moveMonth(-1)"
          @next="moveMonth(1)"
        />
        <template #note>
          <span data-testid="birthdays.privacy">{{ copy.birthdays.privacy }}</span>
          <span v-if="store.role && !isHost" class="mt-xs block" data-testid="birthdays.hostOnly">{{ copy.birthdays.hostOnly }}</span>
        </template>
      </ContentGroup>
    </OrgaCoreScreen>
  </div>
</template>
