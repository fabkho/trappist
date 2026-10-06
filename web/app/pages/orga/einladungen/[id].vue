<script setup lang="ts">
import { orgaContent as copy } from '~/copy/orga-content'
import { inviteLink } from '~/data/admin'
import { useOrgaContentStore } from '~/stores/orga-content'
import ContentBadge from '~/components/orga/content/ContentBadge.vue'
import ContentConfirm from '~/components/orga/content/ContentConfirm.vue'
import ContentGroup from '~/components/orga/content/ContentGroup.vue'
import ContentIcon from '~/components/orga/content/ContentIcon.vue'
import ContentQr from '~/components/orga/content/ContentQr.vue'
import ContentRow from '~/components/orga/content/ContentRow.vue'
import ContentUsage from '~/components/orga/content/ContentUsage.vue'
import { dayInGermany } from '~/components/orga/content/format'

// One invite code (SPEC.md §4.6, #24, U6; Orga prototype C "Einladung"): the QR
// code of `inviteLink(code, origin)` (scanned, it opens the sign-in screen with
// the code, which the signup step prefills), the code large, "Teilen" (the Web
// Share sheet with the link, else the link copied) and "Code kopieren"; what it
// is for, how much of it is used, until when, who made it; who came in with it
// (→ the member detail). "Code widerrufen" sits alone at the foot in `error`
// behind a question; afterwards signup refuses the code like an expired one.
definePageMeta({ layout: 'tabs', pageTransition: { name: 'push', mode: 'out-in' } })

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
    <ShellNavBar :title="copy.invites.detailTitle" back-to="/orga/einladungen" :back-label="copy.invites.title" />

    <div v-if="store.inviteStatus === 'error' && !invite" class="flex flex-col gap-sm">
      <ErrorBanner data-testid="invite.error">{{ store.inviteError ?? copy.loadFailed }}</ErrorBanner>
      <AppButton tone="secondary" data-testid="invite.retry" @click="store.loadInvite(id)">{{ copy.retry }}</AppButton>
    </div>

    <div v-else-if="!invite" class="flex flex-col gap-sm" role="status" :aria-label="copy.loading">
      <span class="aspect-square w-full rounded-lg bg-surface-high" />
    </div>

    <div v-else class="flex flex-col gap-lg">
      <!-- The code to show: QR, the code large, the link it carries. -->
      <div class="flex flex-col gap-sm">
        <AppCard class="flex flex-col items-center gap-sm" :class="live ? '' : 'opacity-60'">
          <div class="w-3/5 max-w-(--size-max-content)">
            <ContentQr :value="link" :label="copy.invites.qrLabel(invite.code)" />
          </div>
          <p class="text-title font-semibold tracking-overline break-all text-ink tabular-nums select-all" data-testid="invite.code">{{ invite.code }}</p>
          <p class="text-caption break-all text-ink-faint" data-testid="invite.link">{{ linkShown }}</p>
          <ContentBadge :tone="live ? 'live' : 'ended'" data-testid="invite.state">{{ copy.invites.states[invite.state] }}</ContentBadge>
        </AppCard>
        <p class="px-xs text-caption text-ink-muted">
          {{ invite.revokedAt ? copy.invites.revokedNote(dayInGermany(invite.revokedAt)) : copy.invites.sentence }}
        </p>
      </div>

      <div class="flex flex-col gap-sm">
        <ContentGroup>
          <ContentRow button tone="accent" :chevron="false" data-testid="invite.share" @click="share">
            <template #lead><span class="text-accent"><ContentIcon name="share" /></span></template>
            {{ copy.invites.share }}
          </ContentRow>
          <ContentRow button tone="accent" :chevron="false" data-testid="invite.copy" @click="copyCode">
            <template #lead><span class="text-accent"><ContentIcon name="copy" /></span></template>
            {{ copy.invites.copyCode }}
          </ContentRow>
        </ContentGroup>
        <p
          v-if="feedback"
          class="px-xs text-caption"
          :class="feedbackError ? 'text-error' : 'text-ink-muted'"
          :role="feedbackError ? 'alert' : 'status'"
          data-testid="invite.feedback"
        >
          {{ feedback }}
        </p>
      </div>

      <ContentGroup :label="copy.invites.section" data-testid="invite.facts">
        <ContentRow
          v-if="invite.weekendId"
          :to="`/orga/wochenenden/${invite.weekendId}`"
          name
          data-testid="invite.weekend"
        >
          <template #lead><span class="text-ink-muted"><ContentIcon name="calendar" /></span></template>
          {{ invite.weekendTitle }}
        </ContentRow>
        <ContentRow v-else :title="copy.invites.noWeekend" tone="muted" :chevron="false" data-testid="invite.noWeekend">
          <template #lead><span class="text-ink-muted"><ContentIcon name="calendarOff" /></span></template>
        </ContentRow>
        <ContentRow v-if="invite.label" :title="invite.label" :chevron="false" data-testid="invite.label">
          <template #lead><span class="text-ink-muted"><ContentIcon name="ticket" /></span></template>
        </ContentRow>
        <ContentRow :title="copy.invites.used" :chevron="false">
          <template #lead><span class="text-ink-muted"><ContentIcon name="people" /></span></template>
          <template #trail>
            <span class="w-(--size-avatar-lg)"><ContentUsage :uses="invite.uses" :max="invite.maxUses" :done="!live" /></span>
            <span class="text-body text-ink-muted tabular-nums" :aria-label="copy.invites.usageLabel(invite.uses, invite.maxUses)" data-testid="invite.usage">
              {{ copy.invites.usage(invite.uses, invite.maxUses) }}
            </span>
          </template>
        </ContentRow>
        <ContentRow :title="copy.invites.expires" :chevron="false">
          <template #lead><span class="text-ink-muted"><ContentIcon name="clock" /></span></template>
          <template #trail>
            <span class="text-body text-ink-muted tabular-nums" data-testid="invite.expires">
              {{ invite.expiresAt ? dayInGermany(invite.expiresAt) : copy.invites.noExpiry }}
            </span>
          </template>
        </ContentRow>
        <ContentRow :title="copy.invites.createdBy" :chevron="false">
          <template #lead><span class="text-ink-muted"><ContentIcon name="person" /></span></template>
          <template #sub>
            <span data-testid="invite.createdBy">{{ copy.invites.createdByValue(invite.createdByName ?? '–', dayInGermany(invite.createdAt)) }}</span>
          </template>
        </ContentRow>
      </ContentGroup>

      <ContentGroup
        :label="copy.invites.joined"
        :count="invite.joined.length"
        :bare="invite.joined.length === 0"
        data-testid="invite.joined"
      >
        <p v-if="invite.joined.length === 0" class="px-xs text-caption text-ink-faint" data-testid="invite.joinedEmpty">{{ copy.invites.joinedEmpty }}</p>
        <ContentRow
          v-for="m in invite.joined"
          :key="m.memberId"
          :to="`/orga/mitglieder/${m.memberId}`"
          :label="copy.openMember(m.name ?? m.email)"
          :name="!!m.name"
          data-testid="invite.joinedRow"
          :data-member-id="m.memberId"
        >
          <template #lead>
            <AppAvatar :member-id="m.memberId" :name="m.name ?? m.email" :photo="m.avatarUrl ?? undefined" size="sm" aria-hidden="true" />
          </template>
          {{ m.name ?? m.email }}
          <template #sub>{{ copy.invites.joinedSub(dayInGermany(m.joinedAt)) }}</template>
          <template v-if="m.banned || !m.completed" #trail>
            <span class="text-caption text-ink-faint">{{ m.banned ? copy.invites.banned : copy.incomplete }}</span>
          </template>
        </ContentRow>
      </ContentGroup>

      <!-- Redeemed from a profile ("Einladungscode einlösen"): every use has a name. -->
      <ContentGroup
        v-if="invite.redeemed.length"
        :label="copy.invites.redeemed"
        :count="invite.redeemed.length"
        data-testid="invite.redeemed"
      >
        <ContentRow
          v-for="m in invite.redeemed"
          :key="m.memberId"
          :to="`/orga/mitglieder/${m.memberId}`"
          :label="copy.openMember(m.name ?? m.email)"
          :name="!!m.name"
          data-testid="invite.redeemedRow"
          :data-member-id="m.memberId"
        >
          <template #lead>
            <AppAvatar :member-id="m.memberId" :name="m.name ?? m.email" :photo="m.avatarUrl ?? undefined" size="sm" aria-hidden="true" />
          </template>
          {{ m.name ?? m.email }}
          <template #sub>{{ copy.invites.redeemedSub(dayInGermany(m.joinedAt)) }}</template>
          <template v-if="m.banned" #trail>
            <span class="text-caption text-ink-faint">{{ copy.invites.banned }}</span>
          </template>
        </ContentRow>
      </ContentGroup>

      <!-- Alone at the foot, in `error` (docs/DESIGN.md §6). -->
      <div v-if="invite.state !== 'revoked'" class="mt-md flex flex-col items-center gap-xs text-center">
        <AppButton tone="destructive" data-testid="invite.revoke" @click="(revokeError = null), (confirming = true)">
          {{ copy.invites.revoke }}
        </AppButton>
        <p class="max-w-3/4 text-caption text-ink-faint">{{ copy.invites.revokeHint }}</p>
      </div>
    </div>

    <ContentConfirm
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
