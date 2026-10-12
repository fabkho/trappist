<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { volumeWhen } from '~/copy/volumes'
import { useProfileStore } from '~/stores/profile'

/**
 * "Deine Volumes" on Profil bearbeiten (SPEC.md §4.2; layout C): her Volumes („Volume 3 · Okt. 2026“, never the title) as
 * grouped rows (the calendar mark, the title), read-only (they come from invite codes and
 * the Orga), and "Einladungscode einlösen" as the one raised card on the screen: a question
 * in the serif, the field with its lit rule, the pill beside it. Another weekend's code
 * adds that weekend at once; success and refusals stand under it in the database's
 * German. Not for the host, who is at every weekend.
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
    added.value = copy.redeem.added(result.data.volume)
    code.value = ''
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section aria-labelledby="profile-edit-weekends" data-testid="profileEdit.weekends">
    <div class="flex h-(--size-touch) items-center">
      <h2 id="profile-edit-weekends" class="eyebrow">{{ copy.redeem.title }}</h2>
    </div>

    <UiRowGroup v-if="weekends.length" as="ul">
      <UiRow v-for="weekend in weekends" :key="weekend.id" as="div" icon="calendar" :label="volumeWhen(weekend.volume, weekend.startsOn)" role="listitem" data-testid="profileEdit.weekend" />
    </UiRowGroup>
    <p v-else class="text-subhead text-ink-muted" data-testid="profileEdit.weekendsNone">{{ copy.redeem.none }}</p>

    <div class="mt-ms flex flex-col gap-ms rounded-lg bg-surface-raised p-inset shadow-raised edge-faint">
      <h3 class="book-title text-callout">{{ copy.redeem.hint }}</h3>

      <form class="flex items-end gap-ms" novalidate @submit.prevent="redeem">
        <div class="min-w-0 flex-1">
          <UiField
            id="profile-edit-redeem"
            v-model="code"
            :label="copy.redeem.label"
            :error="error"
            error-testid="profileEdit.redeemError"
            :placeholder="copy.redeem.placeholder"
            autocapitalize="characters"
            autocomplete="off"
            autocorrect="off"
            spellcheck="false"
            enterkeyhint="go"
            data-testid="profileEdit.redeemCode"
          />
        </div>
        <UiButton type="submit" tone="quiet" size="md" :disabled="busy" data-testid="profileEdit.redeemSubmit">
          {{ copy.redeem.submit }}
        </UiButton>
      </form>

      <p v-if="added" class="text-caption text-ink" role="status" data-testid="profileEdit.redeemDone">{{ added }}</p>
    </div>
  </section>
</template>
