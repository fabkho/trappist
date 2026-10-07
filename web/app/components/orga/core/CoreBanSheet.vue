<script setup lang="ts">
import { DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { orga } from '~/copy/orga'
import { useOrgaStore } from '~/stores/orga'
import { firstName } from './format'

// The question before a ban (Orga prototype, "… sperren?"), in the safety
// sheet's form (`SafetyActionSheet`): one white card at the bottom over the dim,
// the lock in `errorSoft`, the title in the serif, what a ban does — the account
// locked, her address blocked for new sign-ups, reversible — an optional reason,
// then "Abbrechen" and the confirming "Sperren" in `error` side by side, so a
// ban is never one tap. A refusal (the host, the last admin, herself) stays in
// the card as the database's sentence. Esc and a tap on the dim cancel.
const store = useOrgaStore()
const target = computed(() => store.banTarget)
const first = computed(() => firstName(target.value?.name) || target.value?.name || '')
const reason = computed({ get: () => store.banReason, set: (v: string) => (store.banReason = v) })

const emit = defineEmits<{ banned: [memberId: string] }>()

async function confirm() {
  const id = target.value?.memberId
  if (id && (await store.confirmBan())) emit('banned', id)
}
</script>

<template>
  <DialogRoot :open="target !== null" @update:open="(next: boolean) => !next && store.cancelBan()">
    <DialogPortal>
      <DialogOverlay class="ban-overlay fixed inset-0 z-60 bg-ink/35" />
      <DialogContent
        class="ban-sheet fixed inset-x-0 bottom-0 z-70 mx-auto flex max-w-(--size-max-content) flex-col px-sm outline-none"
        data-testid="orgaBan.sheet"
      >
        <div v-if="target" class="flex flex-col gap-md overflow-hidden rounded-xl bg-surface-lowest px-md py-lg shadow-chrome">
          <span class="mx-auto flex size-(--size-avatar-lg) items-center justify-center rounded-pill bg-error-soft text-error">
            <OrgaCoreIcon name="lock" size="lg" />
          </span>
          <DialogTitle class="text-center font-serif text-heading font-medium text-ink italic" data-testid="orgaBan.title">
            {{ orga.banSheet.title(first) }}
          </DialogTitle>
          <DialogDescription as="div" class="flex flex-col gap-sm text-center text-label text-ink-muted">
            <p data-testid="orgaBan.account">{{ orga.banSheet.account(first) }}</p>
            <p data-testid="orgaBan.email">
              {{ orga.banSheet.email }}
              <span class="break-all text-ink">{{ target.email ?? '…' }}</span>
              {{ orga.banSheet.emailBlocked }}
            </p>
            <p class="text-ink-faint">{{ orga.banSheet.reversible }}</p>
          </DialogDescription>

          <TextField
            id="orga-ban-reason"
            v-model="reason"
            :label="orga.banSheet.reasonLabel"
            :hint="orga.banSheet.reasonHint"
            maxlength="500"
            autocomplete="off"
            data-testid="orgaBan.reason"
          />

          <ErrorBanner v-if="store.banError" data-testid="orgaBan.error">{{ store.banError }}</ErrorBanner>

          <div class="flex items-center gap-sm">
            <AppButton tone="secondary" :block="false" class="flex-1" :disabled="store.banBusy" data-testid="orgaBan.cancel" @click="store.cancelBan()">
              {{ orga.banSheet.cancel }}
            </AppButton>
            <AppButton tone="destructive" :block="false" class="flex-1" :busy="store.banBusy" data-testid="orgaBan.confirm" @click="confirm">
              {{ orga.banSheet.confirm }}
            </AppButton>
          </div>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style>
/* The home indicator's room under the card. */
.ban-sheet {
  padding-bottom: calc(env(safe-area-inset-bottom) + var(--spacing-sm));
}

/* docs/MOTION.md, "Settle": the card rises and fades in over `standard`
   (easeOutQuint), the dim alongside; it leaves over `exit` (ease-in).
   Reduce Motion: a fade, no slide. */
.ban-sheet[data-state='open'] {
  animation: ban-rise var(--duration-standard) cubic-bezier(0.22, 1, 0.36, 1);
}
.ban-sheet[data-state='closed'] {
  animation: ban-leave var(--duration-exit) ease-in forwards;
}
.ban-overlay[data-state='open'] {
  animation: ban-fade-in var(--duration-standard) ease-out;
}
.ban-overlay[data-state='closed'] {
  animation: ban-fade-out var(--duration-exit) ease-in forwards;
}
@keyframes ban-rise {
  from {
    transform: translate3d(0, 100%, 0);
    opacity: 0;
  }
}
@keyframes ban-leave {
  to {
    transform: translate3d(0, 100%, 0);
    opacity: 0;
  }
}
@keyframes ban-fade-in {
  from {
    opacity: 0;
  }
}
@keyframes ban-fade-out {
  to {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .ban-sheet[data-state='open'] {
    animation-name: ban-fade-in;
  }
  .ban-sheet[data-state='closed'] {
    animation-name: ban-fade-out;
  }
}
</style>
