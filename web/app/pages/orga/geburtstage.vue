<script setup lang="ts">
import { orgaContent as copy } from '~/copy/orga-content'
import type { Birthday } from '~/data/admin'
import { useOrgaContentStore } from '~/stores/orga-content'
import ContentGroup from '~/components/orga/content/ContentGroup.vue'
import ContentRow from '~/components/orga/content/ContentRow.vue'
import ContentCalendar from '~/components/orga/content/ContentCalendar.vue'
import ContentIcon from '~/components/orga/content/ContentIcon.vue'
import { addDays, monthBounds, todayIso, weekdayDate } from '~/components/orga/content/format'

// Geburtstage (SPEC.md §4.6, #23; Orga prototype C "Liste"): Heute, Diese Woche
// (the six days after today) and the rest of Diesen Monat as grouped rows (face,
// name, "wird 39", the day), then the month view with faces, a month back and
// forth. "Gratulieren" is the host's alone (`my_role().isHost`): it opens her
// conversation with the member (`chat.hostOpen`, no connection needed) and goes
// there. Only the Orga reads dates; the page says so.
definePageMeta({ layout: 'tabs', pageTransition: { name: 'push', mode: 'out-in' } })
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
  if (conversationId) await navigateTo(`/inbox/${conversationId}`)
}

const memberPath = (b: Birthday) => `/orga/mitglieder/${b.memberId}`
</script>

<template>
  <div data-testid="birthdays.screen" :data-status="store.upcomingStatus">
    <ShellNavBar :title="copy.birthdays.title" back-to="/orga" :back-label="copy.back" />

    <div class="flex flex-col gap-lg">
      <ErrorBanner v-if="store.congratulateError" data-testid="birthdays.congratulateError">{{ store.congratulateError }}</ErrorBanner>

      <div v-if="store.upcomingStatus === 'error'" class="flex flex-col gap-sm">
        <ErrorBanner data-testid="birthdays.error">{{ store.upcomingError ?? copy.loadFailed }}</ErrorBanner>
        <AppButton tone="secondary" data-testid="birthdays.retry" @click="store.loadUpcoming(today, listEnd)">{{ copy.retry }}</AppButton>
      </div>

      <!-- Loading: static blocks, no shimmer (docs/MOTION.md). -->
      <div v-else-if="store.upcomingStatus !== 'ready'" class="flex flex-col gap-sm" role="status" :aria-label="copy.loading" data-testid="birthdays.loading">
        <span class="h-md w-1/3 rounded-sm bg-surface-high" />
        <span class="h-(--size-row-min) rounded-lg bg-surface-high" />
        <span class="h-(--size-row-min) rounded-lg bg-surface-high" />
      </div>

      <template v-else>
        <!-- Heute -->
        <ContentGroup v-if="todays.length" :label="copy.birthdays.today" data-testid="birthdays.today">
          <ContentRow
            v-for="b in todays"
            :key="b.memberId"
            :to="memberPath(b)"
            :label="copy.openMember(b.name)"
            name
            :chevron="!isHost"
            data-testid="birthdays.row"
            :data-member-id="b.memberId"
            :data-date="b.birthday"
          >
            <template #lead>
              <AppAvatar :member-id="b.memberId" :name="b.name" :photo="b.avatarUrl ?? undefined" size="md" aria-hidden="true" />
            </template>
            {{ b.name }}
            <template #sub>{{ copy.birthdays.todayTurning(b.turning) }}</template>
            <template v-if="isHost" #trail>
              <AppButton
                tone="tertiary"
                :block="false"
                class="px-sm"
                :busy="store.congratulating === b.memberId"
                :aria-label="copy.birthdays.congratulateLabel(b.name)"
                data-testid="birthdays.congratulate"
                @click="congratulate(b)"
              >
                {{ copy.birthdays.congratulate }}
              </AppButton>
            </template>
          </ContentRow>
        </ContentGroup>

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
              <AppAvatar :member-id="b.memberId" :name="b.name" :photo="b.avatarUrl ?? undefined" size="sm" aria-hidden="true" />
            </template>
            {{ b.name }}
            <template #sub>{{ copy.birthdays.turning(b.turning) }}</template>
            <template #trail>
              <span class="text-label text-ink-muted tabular-nums" data-testid="birthdays.rowDate">{{ weekdayDate(b.birthday) }}</span>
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
              <AppAvatar :member-id="b.memberId" :name="b.name" :photo="b.avatarUrl ?? undefined" size="sm" aria-hidden="true" />
            </template>
            {{ b.name }}
            <template #sub>{{ copy.birthdays.turning(b.turning) }}</template>
            <template #trail>
              <span class="text-label text-ink-muted tabular-nums" data-testid="birthdays.rowDate">{{ weekdayDate(b.birthday) }}</span>
            </template>
          </ContentRow>
        </ContentGroup>

        <!-- Nobody until the month is over (docs/DESIGN.md §6: an icon, a heading, one sentence). -->
        <div v-if="nothingSoon" class="flex flex-col items-center gap-sm px-md py-lg text-center" data-testid="birthdays.empty">
          <span class="text-ink-faint"><ContentIcon name="cake" size="xl" :stroke="1.3" /></span>
          <h2 class="mt-xs font-serif text-heading font-medium text-ink italic">{{ copy.birthdays.emptyTitle }}</h2>
          <p class="text-body text-balance text-ink-muted">{{ copy.birthdays.emptyText }}</p>
        </div>
      </template>

      <!-- Monat -->
      <ContentGroup :label="copy.birthdays.month" bare>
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
    </div>
  </div>
</template>
