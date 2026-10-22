<script setup lang="ts">
import { firstName, stamp } from '~/components/orga/format'
import { feed as feedCopy } from '~/copy/feed'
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
const reportedName = computed(() => r.value?.reported.name ?? '')
const reporterName = computed(() => r.value?.reporter?.name ?? orga.report.reporterGone)

const now = new Date()

async function write() {
  if (!r.value) return
  const conversation = await store.conversationFor(r.value.reported.id)
  if (conversation) await navigateTo(`/friends/${conversation}`)
}

// The reported Feed post: its text when she reported it, and now if that is different.
const post = computed(() => r.value?.post ?? null)
const changed = computed(() => post.value != null && !post.value.deleted && post.value.body !== post.value.excerpt)
// …or comment (wave F2): the same two texts and the same three actions.
const comment = computed(() => r.value?.comment ?? null)
const commentChanged = computed(() => comment.value != null && !comment.value.deleted && comment.value.body !== comment.value.excerpt)
// …or one message of a group (G8, D7): its excerpt and the group's name, hidden or shown again; nothing else of the group.
const message = computed(() => r.value?.message ?? null)
const deleting = ref(false)
async function deletePost() {
  if (await store.deleteReportedPost()) deleting.value = false
}

function ban() {
  if (!r.value) return
  store.startBan({ memberId: r.value.reported.id, name: name.value, email: null })
}
</script>

<template>
  <div data-testid="orgaReport.screen" :data-status="store.reportStatus" :data-resolved="r?.resolvedAt ? true : undefined">
    <OrgaScreen
      :title="title"
      back-to="/orga/meldungen"
      :back-label="orga.report.back"
      :eyebrow="r ? orga.report.eyebrow(!!r.resolvedAt) : undefined"
      :title-testid="r ? 'orgaReport.reason' : undefined"
    >
      <OrgaState
        v-if="!r"
        :status="store.reportStatus"
        :error="store.reportError"
        testid="orgaReport"
        :rows="4"
        @retry="store.loadReport(id)"
      />

      <template v-else>
        <!-- Whom it is about -->
        <OrgaGroup>
          <OrgaRow :to="`/orga/mitglieder/${r.reported.id}`" :sub="orga.report.reportsAbout(r.reportedReports, first)" data-testid="orgaReport.viewProfile">
            <template #lead>
              <span :class="r.reported.banned ? 'opacity-50 grayscale' : ''">
                <MemberAvatar :member-id="r.reported.id" :name="name" :photo="r.reported.avatarUrl" size="sm" />
              </span>
            </template>
            <span class="block truncate text-body text-ink" data-testid="orgaReport.reported">{{ name }}</span>
            <template #trail>
              <OrgaBadge v-if="r.reported.banned" tone="error" data-testid="orgaReport.bannedBadge">{{ orga.members.badges.banned }}</OrgaBadge>
            </template>
          </OrgaRow>
        </OrgaGroup>

        <!-- Ergebnis -->
        <OrgaGroup
          v-if="r.resolvedAt"
          :label="orga.report.result"
          :note="r.reported.banned ? orga.report.bannedNow(first) : undefined"
          data-testid="orgaReport.result"
        >
          <OrgaRow
            :title="orga.report.resolvedLine(r.resolvedByName ?? orga.log.someone, stamp(r.resolvedAt, now))"
            data-testid="orgaReport.resolved"
          >
            <template #lead><UiIcon name="checkCircle" :size="24" /></template>
          </OrgaRow>
        </OrgaGroup>

        <!-- The facts: who, when, where -->
        <OrgaGroup>
          <OrgaRow :title="orga.report.reporter" :sub="r.reporter ? undefined : orga.report.reporterGoneNote" wrap>
            <template #trail><span class="min-w-0 truncate text-body text-ink-muted" data-testid="orgaReport.reporter">{{ reporterName }}</span></template>
          </OrgaRow>
          <OrgaRow :title="orga.report.at">
            <template #trail><span class="shrink-0 text-body text-ink-muted" data-testid="orgaReport.at">{{ stamp(r.createdAt, now) }}</span></template>
          </OrgaRow>
          <OrgaRow :title="orga.report.where" data-testid="orgaReport.origin">
            <template #trail>
              <span class="min-w-0 truncate text-body text-ink-muted" data-testid="orgaReport.originTitle">
                {{ r.fromMessage ? orga.report.message.fromMessage : r.fromChat ? orga.report.fromChat : r.fromPost ? feedCopy.orga.fromPost : r.fromComment ? feedCopy.orga.fromComment : orga.report.fromProfile }}
              </span>
            </template>
          </OrgaRow>
        </OrgaGroup>

        <!-- The post (Feed): what was reported, what it says now, and what the Orga can do with it -->
        <section v-if="post" class="flex flex-col gap-sm" data-testid="orgaReport.post" :data-deleted="post.deleted || undefined" :data-hidden="post.hidden || undefined">
          <h2 class="eyebrow">{{ feedCopy.orga.post }}</h2>
          <p class="text-caption text-ink-muted">
            <template v-if="post.deleted">{{ feedCopy.orga.textGone }}</template>
            <template v-else>
              {{ post.visibility ? feedCopy.orga.visibility(post.visibility) : '' }}<template v-if="post.hidden"> · {{ feedCopy.orga.hidden }}</template>
            </template>
          </p>
          <div v-if="post.excerpt || post.images.length === 0" class="flex flex-col gap-xs rounded-md bg-fill p-md edge-faint">
            <p class="eyebrow">{{ feedCopy.orga.textThen }}</p>
            <p class="font-serif text-callout break-words whitespace-pre-line text-ink" data-testid="orgaReport.postExcerpt">{{ post.excerpt }}</p>
          </div>
          <div v-if="changed" class="flex flex-col gap-xs rounded-md bg-fill p-md edge-faint">
            <p class="eyebrow">{{ feedCopy.orga.textNow }}</p>
            <p class="font-serif text-callout break-words whitespace-pre-line text-ink" data-testid="orgaReport.postBody">{{ post.body }}</p>
          </div>
          <!-- The photos (wave F3): the Orga reads them while the report is open, the storage policy asks for it. -->
          <div v-if="post.images.length > 0" class="flex flex-col gap-xs" data-testid="orgaReport.postImages">
            <p class="eyebrow">{{ feedCopy.photos.reported }}</p>
            <FeedImages :images="post.images" :name="reportedName" />
          </div>
          <template v-if="post.id">
            <ErrorBanner v-if="store.postError" data-testid="orgaReport.postError">{{ store.postError }}</ErrorBanner>
            <div class="flex flex-col gap-xs">
              <UiButton
                v-if="!post.hidden"
                tone="secondary"
                block
                :disabled="store.postBusy"
                data-testid="orgaReport.hidePost"
                @click="store.hideReportedPost()"
              >
                {{ feedCopy.orga.hide }}
              </UiButton>
              <UiButton v-else tone="secondary" block :disabled="store.postBusy" data-testid="orgaReport.unhidePost" @click="store.unhideReportedPost()">
                {{ feedCopy.orga.unhide }}
              </UiButton>
              <UiButton tone="plain" block class="text-error!" data-testid="orgaReport.deletePost" @click="deleting = true">
                {{ feedCopy.orga.delete }}
              </UiButton>
            </div>
          </template>
        </section>

        <!-- The comment (Feed): the same as the post -->
        <section v-if="comment" class="flex flex-col gap-sm" data-testid="orgaReport.comment" :data-deleted="comment.deleted || undefined" :data-hidden="comment.hidden || undefined">
          <h2 class="eyebrow">{{ feedCopy.orga.comment }}</h2>
          <p class="text-caption text-ink-muted">
            <template v-if="comment.deleted">{{ feedCopy.orga.commentTextGone }}</template>
            <template v-else-if="comment.hidden">{{ feedCopy.orga.hidden }}</template>
          </p>
          <div class="flex flex-col gap-xs rounded-md bg-fill p-md edge-faint">
            <p class="eyebrow">{{ feedCopy.orga.textThen }}</p>
            <p class="text-body break-words whitespace-pre-line text-ink" data-testid="orgaReport.commentExcerpt">{{ comment.excerpt }}</p>
          </div>
          <div v-if="commentChanged" class="flex flex-col gap-xs rounded-md bg-fill p-md edge-faint">
            <p class="eyebrow">{{ feedCopy.orga.textNow }}</p>
            <p class="text-body break-words whitespace-pre-line text-ink" data-testid="orgaReport.commentBody">{{ comment.body }}</p>
          </div>
          <template v-if="comment.id">
            <ErrorBanner v-if="store.postError" data-testid="orgaReport.commentError">{{ store.postError }}</ErrorBanner>
            <div class="flex flex-col gap-xs">
              <UiButton
                v-if="!comment.hidden"
                tone="secondary"
                block
                :disabled="store.postBusy"
                data-testid="orgaReport.hideComment"
                @click="store.hideReportedPost()"
              >
                {{ feedCopy.orga.hideComment }}
              </UiButton>
              <UiButton v-else tone="secondary" block :disabled="store.postBusy" data-testid="orgaReport.unhideComment" @click="store.unhideReportedPost()">
                {{ feedCopy.orga.unhideComment }}
              </UiButton>
              <UiButton tone="plain" block class="text-error!" data-testid="orgaReport.deleteComment" @click="deleting = true">
                {{ feedCopy.orga.deleteComment }}
              </UiButton>
            </div>
          </template>
        </section>

        <!-- The group message (D7): what was reported and the Orga's hide; she never opens the group -->
        <section v-if="message" class="flex flex-col gap-sm" data-testid="orgaReport.message" :data-deleted="message.deleted || undefined" :data-hidden="message.hidden || undefined">
          <h2 class="eyebrow">{{ orga.report.message.title }}</h2>
          <p class="text-caption text-ink-muted">
            <template v-if="message.deleted">{{ orga.report.message.gone }}</template>
            <template v-else>
              <span data-testid="orgaReport.messageGroup">{{ message.groupName ? orga.report.message.group(message.groupName) : '' }}</span><template v-if="message.hidden"> · {{ orga.report.message.hidden }}</template>
            </template>
          </p>
          <div class="flex flex-col gap-xs rounded-md bg-fill p-md edge-faint">
            <p class="eyebrow">{{ orga.report.message.textThen }}</p>
            <p class="text-body break-words whitespace-pre-line text-ink" data-testid="orgaReport.messageExcerpt">{{ message.excerpt }}</p>
          </div>
          <template v-if="message.id">
            <ErrorBanner v-if="store.postError" data-testid="orgaReport.messageError">{{ store.postError }}</ErrorBanner>
            <UiButton
              v-if="!message.hidden"
              tone="secondary"
              block
              :disabled="store.postBusy"
              data-testid="orgaReport.hideMessage"
              @click="store.hideReportedMessage()"
            >
              {{ orga.report.message.hide }}
            </UiButton>
            <UiButton v-else tone="secondary" block :disabled="store.postBusy" data-testid="orgaReport.unhideMessage" @click="store.unhideReportedMessage()">
              {{ orga.report.message.unhide }}
            </UiButton>
            <p v-if="!message.hidden" class="px-md text-center text-caption text-ink-muted">{{ orga.report.message.hideNote(first) }}</p>
          </template>
        </section>

        <!-- Notiz, and the plain line about the chat -->
        <section class="flex flex-col gap-sm">
          <h2 class="eyebrow">{{ orga.report.note }}</h2>
          <p v-if="r.note" class="font-serif text-callout break-words text-ink italic" data-testid="orgaReport.note">{{ r.note }}</p>
          <p v-else class="text-body text-ink-muted" data-testid="orgaReport.note">{{ orga.report.noNote }}</p>
          <p class="text-caption text-ink-muted" data-testid="orgaReport.privacy">
            {{ r.fromMessage ? orga.report.message.privacy : r.fromChat ? orga.report.privacy : r.fromPost ? feedCopy.orga.privacyPost : r.fromComment ? feedCopy.orga.privacyComment : orga.report.privacyProfile }}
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
    </OrgaScreen>

    <UiConfirm
      v-model:open="deleting"
      :title="comment ? feedCopy.commentDeleteAsk.title : feedCopy.deleteAsk.title"
      :text="comment ? feedCopy.commentDeleteAsk.orgaText(first) : feedCopy.deleteAsk.orgaText(first)"
      :action="feedCopy.deleteAsk.confirm"
      :busy="store.postBusy"
      :error="store.postError"
      testid="orgaReport.deleteConfirm"
      @confirm="deletePost"
    />

    <OrgaBanSheet />
  </div>
</template>
