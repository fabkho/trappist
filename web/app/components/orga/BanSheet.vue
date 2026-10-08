<script setup lang="ts">
import { orga } from '~/copy/orga'
import { useOrgaStore } from '~/stores/orga'
import { firstName } from './format'

// The question before a ban: Libellus' confirmation (UiConfirm, layout C,
// docs/design-sketches/orga) — "… sperren?" in the serif, what a ban does (the
// account locked, her address blocked for new sign-ups, reversible), an
// optional reason in the layer's field, then "Sperren" (danger) and Abbrechen,
// so a ban is never one tap. A refusal (the host, the last admin, herself)
// stays in the dialog as the database's sentence. The scrim, Escape and the
// system Back cancel.
const store = useOrgaStore()
const target = computed(() => store.banTarget)
// The member the dialog is about, kept while it leaves.
const shown = ref(target.value)
watch(target, (next) => next && (shown.value = next))
const first = computed(() => firstName(shown.value?.name) || shown.value?.name || '')
const open = computed({ get: () => target.value !== null, set: (next: boolean) => !next && store.cancelBan() })
const reason = computed({ get: () => store.banReason, set: (v: string) => (store.banReason = v) })

const emit = defineEmits<{ banned: [memberId: string] }>()

async function confirm() {
  const id = target.value?.memberId
  if (id && (await store.confirmBan())) emit('banned', id)
}
</script>

<template>
  <UiConfirm
    v-model:open="open"
    :title="orga.banSheet.title(first)"
    :action="orga.banSheet.confirm"
    :busy="store.banBusy"
    :error="store.banError"
    testid="orgaBan"
    @confirm="confirm"
  >
    <template v-if="shown">
      <div class="flex flex-col gap-sm text-subhead text-ink-muted">
        <p data-testid="orgaBan.account">{{ orga.banSheet.account(first) }}</p>
        <p data-testid="orgaBan.email">
          {{ orga.banSheet.email }}
          <span class="break-all text-ink">{{ shown.email ?? '…' }}</span>
          {{ orga.banSheet.emailBlocked }}
        </p>
        <p class="text-ink-faint">{{ orga.banSheet.reversible }}</p>
      </div>
      <UiField
        id="orga-ban-reason"
        v-model="reason"
        :label="orga.banSheet.reasonLabel"
        :hint="orga.banSheet.reasonHint"
        maxlength="500"
        autocomplete="off"
        data-testid="orgaBan.reason"
      />
    </template>
  </UiConfirm>
</template>
