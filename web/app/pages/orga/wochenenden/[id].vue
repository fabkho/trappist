<script setup lang="ts">
import { orgaContent as copy } from '~/copy/orga-content'
import type { Attendee, WeekendDeleteImpact } from '~/data/admin'
import { useOrgaContentStore } from '~/stores/orga-content'
import { dateRange } from '~/components/orga/dates'
import { weekendLabel } from '~/copy/volumes'

// One weekend (SPEC.md §4.6, #24; layout C, docs/design-sketches/orga): "Wochenende"
// in the top bar, its dates and head count as a mono line over the form
// (OrgaWeekendForm: Volume or eigener Titel, Beginn, Ende, Ort; "Speichern" shows once
// something differs), the shortcut "Einladung für dieses Wochenende" as a row
// (Neuer Code with it preselected; active weekends only), who has it in her
// profile (faces → the member detail), and at the foot, plain in `error` with
// its sentence under it, "Wochenende beenden" behind a question: it stays on
// every profile that has it, nobody is added to it any more (`is_active`
// false). A retired weekend offers "Wieder aktivieren" instead (both optimistic) and, under it,
// "Wochenende löschen" in `error` behind a question that names what goes (its invite codes, the
// members who lose it; numbers from admin_weekend_delete_impact), then back to the list.
definePageMeta({ layout: 'tabs' })

const route = useRoute()
const id = computed(() => String(route.params.id))
const store = useOrgaContentStore()

const weekend = computed(() => store.weekendById(id.value))
useHead(() => ({ title: weekend.value ? weekendLabel(weekend.value) : copy.weekends.editTitle }))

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

// "Wochenende löschen" (retired only): the question names what goes, numbers from the database.
const deleting = ref(false)
const impact = ref<WeekendDeleteImpact | null>(null)
const deleteError = ref<string | null>(null)

async function askDelete() {
  actionError.value = null
  actionNote.value = null
  deleteError.value = null
  busy.value = true
  const result = await store.weekendDeleteImpact(id.value)
  busy.value = false
  if (result.error !== null) {
    actionError.value = result.error
    return
  }
  impact.value = result.data
  deleting.value = true
}

async function doDelete() {
  busy.value = true
  deleteError.value = null
  const error = await store.deleteWeekend(id.value)
  busy.value = false
  if (error) {
    deleteError.value = error
    return
  }
  deleting.value = false
  await navigateTo('/orga/wochenenden')
}

const unavailable = computed(() => store.weekendsStatus === 'ready' && !weekend.value)
</script>

<template>
  <div data-testid="weekend.screen" :data-weekend-id="id" :data-active="weekend ? String(weekend.isActive) : undefined">
    <OrgaScreen :title="copy.weekends.editTitle" bar back-to="/orga/wochenenden" :back-label="copy.weekends.title">
      <template v-if="weekend" #lead>
        <div class="flex items-center gap-sm">
          <p class="eyebrow min-w-0 flex-1 tabular-nums" data-testid="weekend.summary">
            {{ dateRange(weekend.startsOn, weekend.endsOn) }} · {{ copy.weekends.attendeesCount(weekend.attendees) }}
          </p>
          <OrgaBadge v-if="retired" data-testid="weekend.retiredBadge">{{ copy.weekends.retiredBadge }}</OrgaBadge>
        </div>
      </template>

      <OrgaState
        v-if="!weekend && !unavailable"
        :status="store.weekendsStatus"
        :error="store.weekendsError ?? copy.loadFailed"
        testid="weekend"
        :rows="2"
        @retry="store.loadWeekends()"
      />

      <p v-else-if="!weekend" class="py-lg text-center text-body text-ink-muted" data-testid="weekend.unavailable">
        {{ copy.weekends.unavailable }}
      </p>

      <template v-else>
        <OrgaWeekendForm :key="weekend.id" :weekend="weekend" />

        <!-- Its code: members get a weekend through its invite code. -->
        <OrgaGroup v-if="!retired" :note="copy.weekends.inviteHint" data-testid="weekend.inviteGroup">
          <OrgaRow
            :to="`/orga/einladungen/neu?wochenende=${weekend.id}`"
            :title="copy.weekends.invite"
            data-testid="weekend.invite"
          >
            <template #lead><UiIcon name="ticket" :size="18" /></template>
          </OrgaRow>
        </OrgaGroup>

        <!-- Teilnehmerinnen -->
        <OrgaGroup
          :label="copy.weekends.attendees"
          :count="attendees?.length ?? undefined"
          :bare="attendees !== null && attendees.length === 0"
          data-testid="weekend.attendees"
        >
          <div v-if="attendees === null" class="flex min-h-(--size-row) items-center px-inset text-caption text-ink-faint" role="status">
            {{ store.attendeesError ?? copy.loading }}
          </div>
          <p v-else-if="attendees.length === 0" class="text-caption text-ink-muted" data-testid="weekend.attendeesEmpty">
            {{ copy.weekends.attendeesEmpty }}
          </p>
          <OrgaRow
            v-for="a in attendees ?? []"
            :key="a.memberId"
            :to="`/orga/mitglieder/${a.memberId}`"
            :label="copy.openMember(a.name ?? copy.unnamed)"
            :tone="a.name ? 'ink' : 'muted'"
            data-testid="weekend.attendee"
            :data-member-id="a.memberId"
          >
            <template #lead>
              <MemberAvatar :member-id="a.memberId" :name="a.name ?? '?'" :photo="a.avatarUrl ?? null" size="sm" aria-hidden="true" />
            </template>
            <span class="block truncate text-body" :class="a.name ? 'text-ink' : 'text-ink-muted'">{{ a.name ?? copy.unnamed }}</span>
            <template v-if="a.city" #sub>{{ a.city }}</template>
            <template v-if="!a.completed" #trail>
              <OrgaBadge>{{ copy.incomplete }}</OrgaBadge>
            </template>
          </OrgaRow>
        </OrgaGroup>

        <!-- Beenden / wieder aktivieren: alone at the foot, plain in `error`, its sentence under it. -->
        <div class="mt-lg flex flex-col items-center gap-xs text-center">
          <p v-if="actionNote" class="text-caption text-ink-muted" role="status" data-testid="weekend.actionNote">{{ actionNote }}</p>
          <p v-if="actionError && !confirming" class="text-caption text-error" role="alert" data-testid="weekend.actionError">{{ actionError }}</p>
          <template v-if="retired">
            <UiButton tone="quiet" size="md" :disabled="busy" :aria-busy="busy" data-testid="weekend.restore" @click="setActive(true)">
              {{ copy.weekends.restore }}
            </UiButton>
            <p class="max-w-3/4 text-caption text-ink-muted">{{ copy.weekends.retiredNote }}</p>
            <UiButton tone="plain" size="md" class="mt-md text-error!" :disabled="busy" data-testid="weekend.delete" @click="askDelete">
              {{ copy.weekends.delete }}
            </UiButton>
            <p class="max-w-3/4 text-caption text-ink-muted">{{ copy.weekends.deleteHint }}</p>
          </template>
          <template v-else>
            <UiButton tone="plain" size="md" class="text-error!" data-testid="weekend.retire" @click="(actionError = null), (confirming = true)">
              {{ copy.weekends.retire }}
            </UiButton>
            <p class="max-w-3/4 text-caption text-ink-muted">{{ copy.weekends.retireHint }}</p>
          </template>
        </div>
      </template>
    </OrgaScreen>

    <OrgaConfirm
      :open="deleting"
      :title="copy.weekends.deleteTitle(weekend ? weekendLabel(weekend) : '')"
      :text="impact ? copy.weekends.deleteText(weekend ? weekendLabel(weekend) : '', impact.inviteCodes, impact.members) : ''"
      :confirm="copy.weekends.deleteConfirm"
      :cancel="copy.cancel"
      :busy="busy"
      :error="deleteError"
      testid="weekend.deleteConfirm"
      @cancel="deleting = false"
      @confirm="doDelete"
    />

    <OrgaConfirm
      :open="confirming"
      :title="copy.weekends.retireTitle(weekend ? weekendLabel(weekend) : '')"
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
