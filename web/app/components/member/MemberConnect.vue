<script setup lang="ts">
import { member } from '~/copy/member'
import { useMemberStore } from '~/stores/member'

// The pinned action area of the sheet (docs/DESIGN.md §6/§7): unboxed, never a
// card in the content. The four states of the connect request, plus the
// question before a request is taken back, are laid over each other in one
// grid cell, so the area is as tall as the tallest of them and a state change
// is a crossfade with nothing moving (docs/MOTION.md, "Crossfade").
//
// Everything optimistic happens in the store; this renders its state and
// forwards taps. A refusal shows over the area, not in it, so even that moves
// nothing.
const store = useMemberStore()

type Layer = 'loading' | 'none' | 'requested' | 'withdraw' | 'incoming' | 'connected'

const layer = computed<Layer>(() => {
  if (!store.connectionReady) return 'loading'
  if (store.confirmingWithdraw) return 'withdraw'
  return store.connection.state
})

// Chats are M3's. Until then "Nachricht" answers with a calm note in the hint
// line instead of leading to an empty Inbox; it goes again with the next member.
const chatNote = ref(false)
watch(
  () => store.id,
  () => (chatNote.value = false),
)
</script>

<template>
  <div
    class="member-connect relative border-t-(length:--stroke-hairline) border-outline/50 bg-surface px-screen pt-md"
    role="group"
    :aria-label="member.connect.area"
    data-testid="member.actions"
    :data-state="layer"
  >
    <!-- A refusal, over the area: the state has already gone back. -->
    <Transition name="member-note">
      <div
        v-if="store.actionError"
        class="absolute inset-x-0 bottom-full px-screen pb-sm"
        data-testid="member.error"
        @click="store.dismissError()"
      >
        <ErrorBanner>{{ store.actionError }}</ErrorBanner>
      </div>
    </Transition>

    <div class="grid">
      <!-- Not read yet: a quiet pill of the same height. -->
      <div class="member-layer" :data-active="layer === 'loading' || undefined" :inert="layer !== 'loading'" aria-hidden="true">
        <div class="h-(--size-button) rounded-pill bg-surface-container" data-testid="member.connectLoading" />
      </div>

      <!-- none -->
      <div class="member-layer" :data-active="layer === 'none' || undefined" :inert="layer !== 'none'">
        <AppButton data-testid="member.connect" @click="store.connect()">
          <span class="inline-flex items-center gap-sm">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 20.2s-7.6-4.4-7.6-10.1A4.3 4.3 0 0 1 12 7.5a4.3 4.3 0 0 1 7.6 2.6c0 5.7-7.6 10.1-7.6 10.1Z" />
            </svg>
            {{ member.connect.none }}
          </span>
        </AppButton>
      </div>

      <!-- requested: looks switched off, but a second tap asks about taking it back -->
      <div class="member-layer" :data-active="layer === 'requested' || undefined" :inert="layer !== 'requested'">
        <AppButton
          tone="secondary"
          class="bg-surface-high! text-ink-faint!"
          aria-describedby="member-requested-hint"
          data-testid="member.requestedButton"
          @click="store.askWithdraw()"
        >
          {{ member.connect.requested }}
        </AppButton>
        <p id="member-requested-hint" class="mt-sm text-center text-caption text-ink-faint" data-testid="member.requestedHint">
          {{ member.connect.requestedHint }}
        </p>
      </div>

      <!-- the question before taking it back -->
      <div class="member-layer" :data-active="layer === 'withdraw' || undefined" :inert="layer !== 'withdraw'" role="group" :aria-label="member.connect.withdrawAsk">
        <div class="flex items-center gap-sm">
          <AppButton tone="secondary" :block="false" class="flex-1" data-testid="member.withdrawKeep" @click="store.keepRequest()">
            {{ member.connect.withdrawKeep }}
          </AppButton>
          <AppButton tone="destructive" :block="false" class="flex-1" data-testid="member.withdrawConfirm" @click="store.withdraw()">
            {{ member.connect.withdraw }}
          </AppButton>
        </div>
        <p class="mt-sm text-center text-caption text-ink-faint" data-testid="member.withdrawAsk">
          {{ member.connect.withdrawAsk }}
        </p>
      </div>

      <!-- incoming -->
      <div class="member-layer" :data-active="layer === 'incoming' || undefined" :inert="layer !== 'incoming'">
        <div class="flex items-center gap-sm">
          <AppButton :block="false" class="flex-2" data-testid="member.accept" @click="store.respond(true)">
            {{ member.connect.accept }}
          </AppButton>
          <AppButton tone="tertiary" :block="false" class="flex-1" data-testid="member.decline" @click="store.respond(false)">
            {{ member.connect.decline }}
          </AppButton>
        </div>
      </div>

      <!-- connected -->
      <div class="member-layer" :data-active="layer === 'connected' || undefined" :inert="layer !== 'connected'">
        <AppButton data-testid="member.message" aria-describedby="member-chat-note" @click="chatNote = true">
          {{ member.connect.message }}
        </AppButton>
        <p
          id="member-chat-note"
          class="mt-sm text-center text-caption text-ink-faint transition-opacity duration-(--duration-standard) ease-out"
          :class="chatNote ? 'opacity-100' : 'opacity-0'"
          aria-live="polite"
          data-testid="member.chatNote"
        >
          {{ chatNote ? member.connect.chatSoon : '' }}
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* All layers share the one grid cell; the tallest sets the height. The
   incoming one fades in over `standard`, the outgoing one out over `exit`
   (docs/MOTION.md). `visibility` goes last, so a faded layer can no longer be
   focused or tapped. Reduce Motion keeps this: crossfades stay. */
.member-connect {
  padding-bottom: calc(env(safe-area-inset-bottom) + var(--spacing-md));
}
.member-layer {
  grid-area: 1 / 1;
  opacity: 0;
  visibility: hidden;
  transition:
    opacity var(--duration-exit) ease-in,
    visibility 0s linear var(--duration-exit);
}
.member-layer[data-active] {
  opacity: 1;
  visibility: visible;
  transition:
    opacity var(--duration-standard) ease-out,
    visibility 0s;
}

.member-note-enter-active {
  transition: opacity var(--duration-standard) ease-out;
}
.member-note-leave-active {
  transition: opacity var(--duration-exit) ease-in;
}
.member-note-enter-from,
.member-note-leave-to {
  opacity: 0;
}
</style>
