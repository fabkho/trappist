<script setup lang="ts">
import { firstName, stamp } from '~/components/orga/core/format'
import { orga } from '~/copy/orga'
import { REPORT_REASON_LABELS } from '~/data/safety'
import { useOrgaStore } from '~/stores/orga'

// One report (spec 4.6, #26; layout C, docs/design-sketches/orga, "Meldung"): the
// reason is the large title, a mono line over it says "Meldung · offen" (or
// "erledigt"). Under it whom it is about (face and name, → her page), the result
// once it is done (who closed it, when), the facts as a row group (who reported
// her — "anonym" once her account is gone —, when, and where it came from), her
// note as a quote in the serif, and the plain line that the chat stays private:
// admins never read chats, the database does not even say which one. Open:
// "Erledigt" in ink (stamped with her name and the time, at once), "Nachricht
// an …" quiet for the host, and "… sperren" plain in `error` at the foot.
definePageMeta({ layout: 'tabs' })
useHead({ title: orga.report.title })

const store = useOrgaStore()
const route = useRoute()

const id = computed(() => String(route.params.id))
watch(id, (next) => void store.loadReport(next), { immediate: true })

const r = computed(() => (store.report?.id === id.value ? store.report : null))
const name = computed(() => r.value?.reported.name ?? orga.log.unknownTarget)
const first = computed(() => firstName(r.value?.reported.name) || name.value)
const title = computed(() => (r.value ? REPORT_REASON_LABELS[r.value.reason] : orga.report.title))
const reporterName = computed(() => r.value?.reporter?.name ?? orga.report.reporterGone)

const now = new Date()

async function write() {
  if (!r.value) return
  const conversation = await store.conversationFor(r.value.reported.id)
  if (conversation) await navigateTo(`/friends/${conversation}`)
}

function ban() {
  if (!r.value) return
  store.startBan({ memberId: r.value.reported.id, name: name.value, email: null })
}
</script>

<template>
  <div data-testid="orgaReport.screen" :data-status="store.reportStatus" :data-resolved="r?.resolvedAt ? true : undefined">
    <OrgaCoreScreen
      :title="title"
      back-to="/orga/meldungen"
      :back-label="orga.report.back"
      :eyebrow="r ? orga.report.eyebrow(!!r.resolvedAt) : undefined"
      :title-testid="r ? 'orgaReport.reason' : undefined"
    >
      <OrgaCoreState
        v-if="!r"
        :status="store.reportStatus"
        :error="store.reportError"
        testid="orgaReport"
        :rows="4"
        @retry="store.loadReport(id)"
      />

      <template v-else>
        <!-- Whom it is about -->
        <OrgaCoreGroup>
          <OrgaCoreRow :to="`/orga/mitglieder/${r.reported.id}`" :sub="orga.report.reportsAbout(r.reportedReports, first)" data-testid="orgaReport.viewProfile">
            <template #lead>
              <span :class="r.reported.banned ? 'opacity-50 grayscale' : ''">
                <MemberAvatar :member-id="r.reported.id" :name="name" :photo="r.reported.avatarUrl" size="sm" />
              </span>
            </template>
            <span class="block truncate text-body text-ink" data-testid="orgaReport.reported">{{ name }}</span>
            <template #trail>
              <OrgaCoreBadge v-if="r.reported.banned" tone="error" data-testid="orgaReport.bannedBadge">{{ orga.members.badges.banned }}</OrgaCoreBadge>
            </template>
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
            :title="orga.report.resolvedLine(r.resolvedByName ?? orga.log.someone, stamp(r.resolvedAt, now))"
            data-testid="orgaReport.resolved"
          >
            <template #lead><UiIcon name="checkCircle" :size="24" /></template>
          </OrgaCoreRow>
        </OrgaCoreGroup>

        <!-- The facts: who, when, where -->
        <OrgaCoreGroup>
          <OrgaCoreRow :title="orga.report.reporter" :sub="r.reporter ? undefined : orga.report.reporterGoneNote" wrap>
            <template #trail><span class="min-w-0 truncate text-body text-ink-muted" data-testid="orgaReport.reporter">{{ reporterName }}</span></template>
          </OrgaCoreRow>
          <OrgaCoreRow :title="orga.report.at">
            <template #trail><span class="shrink-0 text-body text-ink-muted" data-testid="orgaReport.at">{{ stamp(r.createdAt, now) }}</span></template>
          </OrgaCoreRow>
          <OrgaCoreRow :title="orga.report.where" data-testid="orgaReport.origin">
            <template #trail>
              <span class="min-w-0 truncate text-body text-ink-muted" data-testid="orgaReport.originTitle">
                {{ r.fromChat ? orga.report.fromChat : orga.report.fromProfile }}
              </span>
            </template>
          </OrgaCoreRow>
        </OrgaCoreGroup>

        <!-- Notiz, and the plain line about the chat -->
        <section class="flex flex-col gap-sm">
          <h2 class="eyebrow">{{ orga.report.note }}</h2>
          <p v-if="r.note" class="font-serif text-callout break-words text-ink italic" data-testid="orgaReport.note">{{ r.note }}</p>
          <p v-else class="text-body text-ink-muted" data-testid="orgaReport.note">{{ orga.report.noNote }}</p>
          <p class="text-caption text-ink-muted" data-testid="orgaReport.privacy">
            {{ r.fromChat ? orga.report.privacy : orga.report.privacyProfile }}
          </p>
        </section>

        <!-- Actions: Erledigt while it is open, the message, the ban at the foot -->
        <div class="flex flex-col gap-xs">
          <ErrorBanner v-if="store.resolveError" data-testid="orgaReport.resolveError">{{ store.resolveError }}</ErrorBanner>
          <template v-if="!r.resolvedAt">
            <UiButton
              block
              :disabled="store.resolveBusy"
              :aria-busy="store.resolveBusy"
              data-testid="orgaReport.resolve"
              @click="store.resolveReport()"
            >
              {{ orga.report.resolve }}
            </UiButton>
            <p class="mb-xs px-md text-center text-caption text-ink-muted">{{ orga.report.resolveHint }}</p>
          </template>

          <UiButton
            v-if="store.isHost && !r.reported.banned"
            tone="quiet"
            block
            :disabled="store.writeBusy === r.reported.id"
            :aria-busy="store.writeBusy === r.reported.id"
            data-testid="orgaReport.write"
            @click="write"
          >
            {{ orga.report.write(first) }}
          </UiButton>
          <p v-if="store.writeError" class="text-center text-caption text-error" role="alert" data-testid="orgaReport.writeError">{{ store.writeError }}</p>

          <UiButton v-if="!r.reported.banned" tone="plain" block class="text-error!" data-testid="orgaReport.ban" @click="ban">
            {{ orga.report.ban(first) }}
          </UiButton>
        </div>
      </template>
    </OrgaCoreScreen>

    <OrgaCoreBanSheet />
  </div>
</template>
