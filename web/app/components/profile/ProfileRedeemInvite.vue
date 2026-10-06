<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { useProfileStore } from '~/stores/profile'

/**
 * "Deine Wochenenden" on Profil bearbeiten (SPEC.md §4.2): her weekends,
 * read-only (they come from invite codes and the Orga), and "Einladungscode
 * einlösen": another weekend's code adds that weekend at once. Success and
 * refusals stand inline under the field, in the database's German. Not for the
 * host, who is at every weekend.
 */
const profileStore = useProfileStore()
const weekends = computed(() => profileStore.profile?.weekends ?? [])

const code = ref('')
const busy = ref(false)
const error = ref<string | null>(null)
const added = ref<string | null>(null)

watch(code, () => {
  error.value = null
})

async function redeem() {
  if (busy.value) return
  added.value = null
  error.value = null
  if (!code.value.trim()) {
    error.value = copy.redeem.missing
    return
  }
  busy.value = true
  try {
    const result = await profileStore.redeemInvite(code.value)
    if (result.error !== null) {
      error.value = result.error
      return
    }
    added.value = copy.redeem.added(result.data.title)
    code.value = ''
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="flex flex-col gap-sm" aria-labelledby="profile-edit-weekends" data-testid="profileEdit.weekends">
    <SectionLabel id="profile-edit-weekends">{{ copy.redeem.title }}</SectionLabel>
    <AppCard class="flex flex-col gap-md">
      <ul v-if="weekends.length" class="flex flex-wrap gap-sm">
        <li v-for="weekend in weekends" :key="weekend.id" class="max-w-full" data-testid="profileEdit.weekend">
          <AppChip selected class="max-w-full">
            <span class="truncate">{{ weekend.title }}</span>
          </AppChip>
        </li>
      </ul>
      <p v-else class="text-body text-ink-muted" data-testid="profileEdit.weekendsNone">{{ copy.redeem.none }}</p>

      <form class="flex flex-col gap-sm" novalidate @submit.prevent="redeem">
        <TextField
          id="profile-edit-redeem"
          v-model="code"
          :label="copy.redeem.label"
          :hint="copy.redeem.hint"
          :placeholder="copy.redeem.placeholder"
          :error="error ?? undefined"
          error-testid="profileEdit.redeemError"
          autocapitalize="characters"
          autocomplete="off"
          autocorrect="off"
          spellcheck="false"
          enterkeyhint="go"
          data-testid="profileEdit.redeemCode"
        />
        <AppButton type="submit" tone="secondary" :busy="busy" data-testid="profileEdit.redeemSubmit">
          {{ copy.redeem.submit }}
        </AppButton>
        <p v-if="added" class="text-caption text-ink" role="status" data-testid="profileEdit.redeemDone">
          {{ added }}
        </p>
      </form>
    </AppCard>
  </section>
</template>
