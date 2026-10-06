<script setup lang="ts">
import { orgaContent as copy } from '~/copy/orga-content'
import type { Attendee } from '~/data/admin'
import { useOrgaContentStore } from '~/stores/orga-content'
import ContentBadge from '~/components/orga/content/ContentBadge.vue'
import ContentConfirm from '~/components/orga/content/ContentConfirm.vue'
import ContentGroup from '~/components/orga/content/ContentGroup.vue'
import ContentIcon from '~/components/orga/content/ContentIcon.vue'
import ContentRow from '~/components/orga/content/ContentRow.vue'
import ContentWeekendForm from '~/components/orga/content/ContentWeekendForm.vue'
import { dateRange } from '~/components/orga/content/format'

// One weekend (SPEC.md §4.6, #24): the form (Titel, Beginn, Ende, Ort), the
// shortcut "Einladung für dieses Wochenende" (Neuer Code with it preselected;
// active weekends only), who has it in her profile (faces → the member detail),
// and at the foot, alone and in `error`, "Wochenende beenden" behind a
// question: it stays on every profile that has it, nobody is added to it any
// more (`is_active` false). A retired weekend offers "Wieder aktivieren"
// instead. Both are optimistic.
definePageMeta({ layout: 'tabs', pageTransition: { name: 'push', mode: 'out-in' } })

const route = useRoute()
const id = computed(() => String(route.params.id))
const store = useOrgaContentStore()

const weekend = computed(() => store.weekendById(id.value))
useHead(() => ({ title: weekend.value?.title ?? copy.weekends.editTitle }))

onMounted(() => {
  if (!weekend.value) void store.loadWeekends()
  void store.loadAttendees(id.value)
})

const attendees = computed<Attendee[] | null>(() => store.attendees[id.value] ?? null)
const retired = computed(() => weekend.value?.isActive === false)

const confirming = ref(false)
const busy = ref(false)
const actionError = ref<string | null>(null)
const actionNote = ref<string | null>(null)

async function setActive(next: boolean) {
  busy.value = true
  actionError.value = null
  actionNote.value = null
  const error = await store.setWeekendActive(id.value, next)
  busy.value = false
  if (error) {
    actionError.value = error
    return
  }
  confirming.value = false
  actionNote.value = next ? copy.weekends.restored : copy.weekends.retired
}

const unavailable = computed(() => store.weekendsStatus === 'ready' && !weekend.value)
</script>

<template>
  <div data-testid="weekend.screen" :data-weekend-id="id" :data-active="weekend ? String(weekend.isActive) : undefined">
    <ShellNavBar :title="copy.weekends.editTitle" back-to="/orga/wochenenden" :back-label="copy.weekends.title" />

    <div v-if="store.weekendsStatus === 'error'" class="flex flex-col gap-sm">
      <ErrorBanner data-testid="weekend.error">{{ store.weekendsError ?? copy.loadFailed }}</ErrorBanner>
      <AppButton tone="secondary" @click="store.loadWeekends()">{{ copy.retry }}</AppButton>
    </div>

    <ShellEmptyState v-else-if="unavailable" icon="book" :title="copy.weekends.unavailable" text="" data-testid="weekend.unavailable" />

    <div v-else-if="!weekend" class="flex flex-col gap-sm" role="status" :aria-label="copy.loading">
      <span class="h-(--size-field) rounded-md bg-surface-high" />
      <span class="h-(--size-field) rounded-md bg-surface-high" />
    </div>

    <div v-else class="flex flex-col gap-lg">
      <div class="flex flex-wrap items-center gap-sm">
        <p class="min-w-0 flex-1 text-caption text-ink-muted tabular-nums" data-testid="weekend.summary">
          {{ dateRange(weekend.startsOn, weekend.endsOn) }} · {{ copy.weekends.attendeesCount(weekend.attendees) }}
        </p>
        <ContentBadge v-if="retired" data-testid="weekend.retiredBadge">{{ copy.weekends.retiredBadge }}</ContentBadge>
      </div>

      <ContentWeekendForm :key="weekend.id" :weekend="weekend" />

      <!-- Its code: members get a weekend through its invite code. -->
      <ContentGroup v-if="!retired" data-testid="weekend.inviteGroup">
        <ContentRow
          :to="`/orga/einladungen/neu?wochenende=${weekend.id}`"
          :title="copy.weekends.invite"
          :sub="copy.weekends.inviteHint"
          tone="accent"
          data-testid="weekend.invite"
        >
          <template #lead><span class="text-accent"><ContentIcon name="ticket" /></span></template>
        </ContentRow>
      </ContentGroup>

      <!-- Teilnehmerinnen -->
      <ContentGroup
        :label="copy.weekends.attendees"
        :count="attendees?.length ?? undefined"
        :bare="attendees !== null && attendees.length === 0"
        data-testid="weekend.attendees"
      >
        <template v-if="attendees === null">
          <div class="flex min-h-(--size-row-min) items-center px-card text-caption text-ink-faint" role="status">
            {{ store.attendeesError ?? copy.loading }}
          </div>
        </template>
        <p v-else-if="attendees.length === 0" class="px-xs text-caption text-ink-faint" data-testid="weekend.attendeesEmpty">
          {{ copy.weekends.attendeesEmpty }}
        </p>
        <ContentRow
          v-for="a in attendees ?? []"
          :key="a.memberId"
          :to="`/orga/mitglieder/${a.memberId}`"
          :label="copy.openMember(a.name ?? copy.unnamed)"
          :name="!!a.name"
          :tone="a.name ? 'ink' : 'muted'"
          data-testid="weekend.attendee"
          :data-member-id="a.memberId"
        >
          <template #lead>
            <AppAvatar :member-id="a.memberId" :name="a.name ?? '?'" :photo="a.avatarUrl ?? undefined" size="sm" aria-hidden="true" />
          </template>
          {{ a.name ?? copy.unnamed }}
          <template v-if="a.city" #sub>{{ a.city }}</template>
          <template v-if="!a.completed" #trail>
            <span class="text-caption text-ink-faint">{{ copy.incomplete }}</span>
          </template>
        </ContentRow>
      </ContentGroup>

      <!-- Beenden / wieder aktivieren: alone at the foot (docs/DESIGN.md §6). -->
      <div class="mt-md flex flex-col items-center gap-xs text-center">
        <p v-if="actionNote" class="text-caption text-ink-muted" role="status" data-testid="weekend.actionNote">{{ actionNote }}</p>
        <p v-if="actionError && !confirming" class="text-caption text-error" role="alert" data-testid="weekend.actionError">{{ actionError }}</p>
        <template v-if="retired">
          <AppButton tone="tertiary" :busy="busy" data-testid="weekend.restore" @click="setActive(true)">
            {{ copy.weekends.restore }}
          </AppButton>
          <p class="max-w-3/4 text-caption text-ink-faint">{{ copy.weekends.retiredNote }}</p>
        </template>
        <template v-else>
          <AppButton tone="destructive" data-testid="weekend.retire" @click="(actionError = null), (confirming = true)">
            {{ copy.weekends.retire }}
          </AppButton>
          <p class="max-w-3/4 text-caption text-ink-faint">{{ copy.weekends.retireHint }}</p>
        </template>
      </div>
    </div>

    <ContentConfirm
      :open="confirming"
      :title="copy.weekends.retireTitle(weekend?.title ?? '')"
      :text="copy.weekends.retireText"
      :confirm="copy.weekends.retireConfirm"
      :cancel="copy.cancel"
      :busy="busy"
      :error="actionError"
      testid="weekend.retireConfirm"
      @cancel="confirming = false"
      @confirm="setActive(false)"
    />
  </div>
</template>
