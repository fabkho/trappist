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

/* docs/MOTION.md, Sheet: the card rise from below the screen edge over `sheet` on the
   `sheet` curve, the scrim fades in alongside; they leave over `sheetExit` on the
   `exit` curve. Animations, not transitions: the dialog stays in the page until
   they end. With Reduce Motion the global rule makes them 1 ms. */
.ban-sheet[data-state='open'] {
  animation: ban-rise var(--duration-sheet) var(--ease-sheet);
}
.ban-sheet[data-state='closed'] {
  animation: ban-leave var(--duration-sheet-exit) var(--ease-exit) forwards;
}
.ban-overlay[data-state='open'] {
  animation: ban-scrim-in var(--duration-sheet) var(--ease-standard);
}
.ban-overlay[data-state='closed'] {
  animation: ban-scrim-out var(--duration-sheet-exit) var(--ease-exit) forwards;
}
@keyframes ban-rise {
  from {
    transform: translate3d(0, 100%, 0);
  }
}
@keyframes ban-leave {
  to {
    transform: translate3d(0, 100%, 0);
  }
}
@keyframes ban-scrim-in {
  from {
    opacity: 0;
  }
}
@keyframes ban-scrim-out {
  to {
    opacity: 0;
  }
}
</style>
