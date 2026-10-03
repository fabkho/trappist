<script setup lang="ts">
import { firstName, stamp } from '~/components/orga/core/format'
import { orga } from '~/copy/orga'
import { REPORT_REASON_LABELS } from '~/data/safety'
import { useOrgaStore } from '~/stores/orga'

// One report (spec 4.6, #26; Orga prototype C, "Meldung"): whom it is about
// (→ her page), the result once it is done (who closed it, when), the reason,
// who reported her ("anonym" once her account is gone) and when, her note, and
// where it came from — "Aus einem Chat gemeldet" with the plain line that the
// chat stays private: admins never read chats, the database does not even say
// which one. Open: "Erledigt" (stamped with her name and the time, at once),
// "Nachricht an …" for the host, and "… sperren" alone in `error`.
definePageMeta({ layout: 'tabs', pageTransition: { name: 'push', mode: 'out-in' } })
useHead({ title: orga.report.title })

const store = useOrgaStore()
const route = useRoute()

const id = computed(() => String(route.params.id))
watch(id, (next) => void store.loadReport(next), { immediate: true })

const r = computed(() => (store.report?.id === id.value ? store.report : null))
const name = computed(() => r.value?.reported.name ?? orga.log.unknownTarget)
const first = computed(() => firstName(r.value?.reported.name) || name.value)
const reporterName = computed(() => r.value?.reporter?.name ?? orga.report.reporterGone)

const now = new Date()

async function write() {
  if (!r.value) return
  const conversation = await store.conversationFor(r.value.reported.id)
  if (conversation) await navigateTo(`/inbox/${conversation}`)
}

function ban() {
  if (!r.value) return
  store.startBan({ memberId: r.value.reported.id, name: name.value, email: null })
}
</script>

<template>
  <div data-testid="orgaReport.screen" :data-status="store.reportStatus" :data-resolved="r?.resolvedAt ? true : undefined">
    <ShellNavBar :title="orga.report.title" back-to="/orga/meldungen" :back-label="orga.report.back" />

    <OrgaCoreState
      v-if="!r"
      :status="store.reportStatus"
      :error="store.reportError"
      testid="orgaReport"
      :rows="4"
      @retry="store.loadReport(id)"
    />

    <div v-else class="flex flex-col gap-lg">
      <!-- Whom it is about -->
      <OrgaCoreGroup :note="orga.report.reportsAbout(r.reportedReports, first)">
        <OrgaCoreRow>
          <template #lead>
            <span :class="r.reported.banned ? 'opacity-50 grayscale' : ''">
              <AppAvatar :member-id="r.reported.id" :name="name" :photo="r.reported.avatarUrl ?? undefined" />
            </span>
          </template>
          <span class="block truncate font-serif text-body font-semibold text-ink italic" data-testid="orgaReport.reported">{{ name }}</span>
          <template #trail>
            <OrgaCoreBadge v-if="r.reported.banned" tone="error" data-testid="orgaReport.bannedBadge">{{ orga.members.badges.banned }}</OrgaCoreBadge>
          </template>
        </OrgaCoreRow>
        <OrgaCoreRow :to="`/orga/mitglieder/${r.reported.id}`" accent :title="orga.report.viewProfile" data-testid="orgaReport.viewProfile">
          <template #lead><OrgaCoreIcon name="person" /></template>
        </OrgaCoreRow>
      </OrgaCoreGroup>

      <!-- Ergebnis -->
      <OrgaCoreGroup
        v-if="r.resolvedAt"
        :label="orga.report.result"
        :note="r.reported.banned ? orga.report.bannedNow(first) : undefined"
        data-testid="orgaReport.result"
      >
        <OrgaCoreRow
          :title="orga.report.resolvedTitle"
          :sub="orga.report.resolvedLine(r.resolvedByName ?? orga.log.someone, stamp(r.resolvedAt, now))"
          data-testid="orgaReport.resolved"
        >
          <template #lead><OrgaCoreIcon name="checkCircle" /></template>
        </OrgaCoreRow>
      </OrgaCoreGroup>

      <!-- Meldung -->
      <OrgaCoreGroup :label="orga.report.details">
        <OrgaCoreRow :title="orga.report.reason">
          <template #trail><span class="min-w-0 truncate text-body text-ink-muted" data-testid="orgaReport.reason">{{ REPORT_REASON_LABELS[r.reason] }}</span></template>
        </OrgaCoreRow>
        <OrgaCoreRow :title="orga.report.reporter" :sub="r.reporter ? undefined : orga.report.reporterGoneNote">
          <template #trail><span class="min-w-0 truncate text-body text-ink-muted" data-testid="orgaReport.reporter">{{ reporterName }}</span></template>
        </OrgaCoreRow>
        <OrgaCoreRow :title="orga.report.at">
          <template #trail><span class="shrink-0 text-body text-ink-muted" data-testid="orgaReport.at">{{ stamp(r.createdAt, now) }}</span></template>
        </OrgaCoreRow>
      </OrgaCoreGroup>

      <!-- Notiz, and where it came from -->
      <OrgaCoreGroup :label="orga.report.note">
        <div class="px-card py-md">
          <AppCallout tone="muted" data-testid="orgaReport.note">{{ r.note || orga.report.noNote }}</AppCallout>
        </div>
        <div class="flex gap-sm px-card py-md" data-testid="orgaReport.origin">
          <span class="shrink-0 text-ink-muted"><OrgaCoreIcon name="lock" size="sm" /></span>
          <div class="min-w-0 flex-1">
            <p class="text-caption font-semibold text-ink" data-testid="orgaReport.originTitle">
              {{ r.fromChat ? orga.report.fromChat : orga.report.fromProfile }}
            </p>
            <p class="mt-xs text-caption text-ink-muted" data-testid="orgaReport.privacy">
              {{ r.fromChat ? orga.report.privacy : orga.report.privacyProfile }}
            </p>
          </div>
        </div>
      </OrgaCoreGroup>

      <!-- Actions, while it is open -->
      <div v-if="!r.resolvedAt || store.resolveError" class="flex flex-col gap-xs">
        <ErrorBanner v-if="store.resolveError" data-testid="orgaReport.resolveError">{{ store.resolveError }}</ErrorBanner>
        <template v-if="!r.resolvedAt">
          <AppButton :busy="store.resolveBusy" data-testid="orgaReport.resolve" @click="store.resolveReport()">{{ orga.report.resolve }}</AppButton>
          <p class="px-md text-center text-caption text-ink-faint">{{ orga.report.resolveHint }}</p>
        </template>
      </div>

      <div class="flex flex-col items-center gap-xs">
        <AppButton
          v-if="store.isHost && !r.reported.banned"
          tone="tertiary"
          :busy="store.writeBusy === r.reported.id"
          data-testid="orgaReport.write"
          @click="write"
        >
          {{ orga.report.write(first) }}
        </AppButton>
        <p v-if="store.writeError" class="text-caption text-error" role="alert" data-testid="orgaReport.writeError">{{ store.writeError }}</p>
        <AppButton v-if="!r.reported.banned" tone="destructive" class="mt-md" data-testid="orgaReport.ban" @click="ban">
          {{ orga.report.ban(first) }}
        </AppButton>
      </div>
    </div>

    <OrgaCoreBanSheet />
  </div>
</template>
