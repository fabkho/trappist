<script setup lang="ts">
import { orgaContent as copy } from '~/copy/orga-content'
import { inviteLink } from '~/data/admin'
import { useOrgaContentStore } from '~/stores/orga-content'
import { dayInGermany } from '~/components/orga/content/format'

// One invite code (SPEC.md §4.6, #24, U6; layout C, docs/design-sketches/orga):
// "Einladung" in the top bar over a raised card, the code the main thing — the QR
// code of `inviteLink(code, origin)` (scanned, it opens the sign-in screen with
// the code, which the signup step prefills), the code large in letter-spaced
// mono, the state as a mark with the link in mono, and the sentence under the
// card. "Teilen" is the one ink pill (the Web Share sheet with the link, else the
// link copied), "Kopieren" the quiet one beside it. Then a row group (weekend,
// how much is used, until when, who made it) and who came in with it (→ the
// member detail). "Code widerrufen" sits alone at the foot, plain in `error` with
// its sentence under it, behind a question; afterwards signup refuses the code
// like an expired one.
definePageMeta({ layout: 'tabs' })

const route = useRoute()
const id = computed(() => String(route.params.id))
const store = useOrgaContentStore()
const invite = computed(() => (store.invite?.id === id.value ? store.invite : null))
useHead(() => ({ title: invite.value ? `${copy.invites.detailTitle} ${invite.value.code}` : copy.invites.detailTitle }))

onMounted(() => void store.loadInvite(id.value))

const link = computed(() => (invite.value ? inviteLink(invite.value.code, window.location.origin) : ''))
/** The link as it is printed under the code: without the scheme. */
const linkShown = computed(() => link.value.replace(/^https?:\/\//, ''))
const live = computed(() => invite.value?.state === 'active')

// ------------------------------------------------------------ share and copy

const feedback = ref<string | null>(null)
const feedbackError = ref(false)
let feedbackTimer: ReturnType<typeof setTimeout> | undefined
function say(sentence: string, error = false) {
  feedback.value = sentence
  feedbackError.value = error
  clearTimeout(feedbackTimer)
  feedbackTimer = setTimeout(() => (feedback.value = null), 4000)
}
onBeforeUnmount(() => clearTimeout(feedbackTimer))

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

async function share() {
  if (!invite.value) return
  const data = { title: copy.invites.shareTitle, text: copy.invites.shareText(invite.value.code), url: link.value }
  if (typeof navigator.share === 'function' && (!navigator.canShare || navigator.canShare(data))) {
    try {
      await navigator.share(data)
      return
    } catch (error) {
      // She closed the sheet: nothing to say. Anything else falls back to copying.
      if ((error as DOMException)?.name === 'AbortError') return
    }
  }
  if (await copyText(link.value)) say(copy.invites.linkCopied)
  else say(copy.invites.copyFailed, true)
}

async function copyCode() {
  if (!invite.value) return
  if (await copyText(invite.value.code)) say(copy.invites.copied)
  else say(copy.invites.copyFailed, true)
}

// ------------------------------------------------------------------- revoke

const confirming = ref(false)
const revoking = ref(false)
const revokeError = ref<string | null>(null)

async function revoke() {
  revoking.value = true
  revokeError.value = null
  const error = await store.revokeInvite(id.value)
  revoking.value = false
  if (error) {
    revokeError.value = error
    return
  }
  confirming.value = false
  say(copy.invites.revoked)
}
</script>

<template>
  <div data-testid="invite.screen" :data-invite-id="id" :data-state="invite?.state">
    <OrgaCoreScreen :title="copy.invites.detailTitle" bar back-to="/orga/einladungen" :back-label="copy.invites.title">
      <OrgaCoreState
        v-if="!invite"
        :status="store.inviteStatus"
        :error="store.inviteError ?? copy.loadFailed"
        testid="invite"
        :rows="3"
        @retry="store.loadInvite(id)"
      />

      <template v-else>
        <!-- The code to show: QR, the code large, the state and the link it carries. -->
        <div class="flex flex-col gap-sm">
          <div
            class="flex flex-col items-center gap-sm rounded-lg bg-surface-raised px-inset py-ml shadow-raised edge-faint"
            :class="live ? '' : 'opacity-60'"
          >
            <div class="w-1/2 max-w-(--size-max-content)">
              <OrgaContentQr :value="link" :label="copy.invites.qrLabel(invite.code)" />
            </div>
            <p class="figures mt-sm text-center text-display tracking-overline break-all text-ink select-all" data-testid="invite.code">{{ invite.code }}</p>
            <div class="flex flex-wrap items-center justify-center gap-sm">
              <OrgaContentBadge :tone="live ? 'live' : 'ended'" data-testid="invite.state">{{ copy.invites.states[invite.state] }}</OrgaContentBadge>
              <span class="figures text-meta break-all text-ink-faint" data-testid="invite.link">{{ linkShown }}</span>
            </div>
          </div>
          <p class="text-caption text-ink-muted">
            {{ invite.revokedAt ? copy.invites.revokedNote(dayInGermany(invite.revokedAt)) : copy.invites.sentence }}
          </p>
        </div>

        <div class="flex flex-col gap-sm">
          <div class="flex gap-sm">
            <UiButton tone="primary" size="md" class="flex-1" data-testid="invite.share" @click="share">
              <OrgaContentIcon name="share" size="xs" />{{ copy.invites.share }}
            </UiButton>
            <UiButton tone="quiet" size="md" class="flex-1" data-testid="invite.copy" @click="copyCode">
              <OrgaContentIcon name="copy" size="xs" />{{ copy.invites.copyCode }}
            </UiButton>
          </div>
          <p
            v-if="feedback"
            class="text-caption"
            :class="feedbackError ? 'text-error' : 'text-ink-muted'"
            :role="feedbackError ? 'alert' : 'status'"
            data-testid="invite.feedback"
          >
            {{ feedback }}
          </p>
        </div>

        <UiRowGroup data-testid="invite.facts">
          <UiRow
            v-if="invite.weekendId"
            icon="calendar"
            :label="copy.invites.weekendLabel"
            :value="invite.weekendTitle ?? ''"
            :to="`/orga/wochenenden/${invite.weekendId}`"
            chevron
            data-testid="invite.weekend"
          />
          <UiRow v-else icon="calendar" :label="copy.invites.noWeekend" class="text-ink-muted" data-testid="invite.noWeekend" />
          <UiRow v-if="invite.label" icon="ticket" :label="copy.invites.labelLabel" :value="invite.label" data-testid="invite.label" />
          <UiRow icon="people" :label="copy.invites.used">
            <span class="w-(--size-avatar-lg) shrink-0"><OrgaContentUsage :uses="invite.uses" :max="invite.maxUses" :done="!live" /></span>
            <span class="figures shrink-0 text-caption text-ink-muted" aria-hidden="true">{{ copy.invites.usageShort(invite.uses, invite.maxUses) }}</span>
            <span class="sr-only" data-testid="invite.usage">{{ copy.invites.usage(invite.uses, invite.maxUses) }}</span>
          </UiRow>
          <UiRow :label="copy.invites.expires">
            <template #lead><span class="pr-xxs text-ink-faint"><OrgaContentIcon name="clock" size="xs" /></span></template>
            <span data-testid="invite.expires">{{ invite.expiresAt ? dayInGermany(invite.expiresAt) : copy.invites.noExpiry }}</span>
          </UiRow>
          <UiRow icon="person" :label="copy.invites.createdBy">
            <span class="whitespace-normal" data-testid="invite.createdBy">{{ copy.invites.createdByValue(invite.createdByName ?? '–', dayInGermany(invite.createdAt)) }}</span>
          </UiRow>
        </UiRowGroup>

        <OrgaContentGroup
          :label="copy.invites.joined"
          :count="invite.joined.length"
          :bare="invite.joined.length === 0"
          data-testid="invite.joined"
        >
          <p v-if="invite.joined.length === 0" class="text-caption text-ink-muted" data-testid="invite.joinedEmpty">{{ copy.invites.joinedEmpty }}</p>
          <OrgaContentRow
            v-for="m in invite.joined"
            :key="m.memberId"
            :to="`/orga/mitglieder/${m.memberId}`"
            :label="copy.openMember(m.name ?? m.email)"
            data-testid="invite.joinedRow"
            :data-member-id="m.memberId"
          >
            <template #lead>
              <MemberAvatar :member-id="m.memberId" :name="m.name ?? m.email" :photo="m.avatarUrl ?? null" size="sm" aria-hidden="true" />
            </template>
            {{ m.name ?? m.email }}
            <template #sub>{{ copy.invites.joinedSub(dayInGermany(m.joinedAt)) }}</template>
            <template v-if="m.banned || !m.completed" #trail>
              <OrgaContentBadge>{{ m.banned ? copy.invites.banned : copy.incomplete }}</OrgaContentBadge>
            </template>
          </OrgaContentRow>
        </OrgaContentGroup>

        <!-- Redeemed from a profile ("Einladungscode einlösen"): every use has a name. -->
        <OrgaContentGroup
          v-if="invite.redeemed.length"
          :label="copy.invites.redeemed"
          :count="invite.redeemed.length"
          data-testid="invite.redeemed"
        >
          <OrgaContentRow
            v-for="m in invite.redeemed"
            :key="m.memberId"
            :to="`/orga/mitglieder/${m.memberId}`"
            :label="copy.openMember(m.name ?? m.email)"
            data-testid="invite.redeemedRow"
            :data-member-id="m.memberId"
          >
            <template #lead>
              <MemberAvatar :member-id="m.memberId" :name="m.name ?? m.email" :photo="m.avatarUrl ?? null" size="sm" aria-hidden="true" />
            </template>
            {{ m.name ?? m.email }}
            <template #sub>{{ copy.invites.redeemedSub(dayInGermany(m.joinedAt)) }}</template>
            <template v-if="m.banned" #trail>
              <OrgaContentBadge>{{ copy.invites.banned }}</OrgaContentBadge>
            </template>
          </OrgaContentRow>
        </OrgaContentGroup>

        <!-- Alone at the foot, plain in `error`, its sentence under it. -->
        <div v-if="invite.state !== 'revoked'" class="mt-lg flex flex-col items-center gap-xs text-center">
          <UiButton tone="plain" size="md" class="text-error!" data-testid="invite.revoke" @click="(revokeError = null), (confirming = true)">
            {{ copy.invites.revoke }}
          </UiButton>
          <p class="max-w-3/4 text-caption text-ink-muted">{{ copy.invites.revokeHint }}</p>
        </div>
      </template>
    </OrgaCoreScreen>

    <OrgaContentConfirm
      :open="confirming"
      :title="copy.invites.revokeTitle(invite?.code ?? '')"
      :text="copy.invites.revokeText"
      :confirm="copy.invites.revokeConfirm"
      :cancel="copy.cancel"
      :busy="revoking"
      :error="revokeError"
      testid="invite.revokeConfirm"
      @cancel="confirming = false"
      @confirm="revoke"
    />
  </div>
</template>
