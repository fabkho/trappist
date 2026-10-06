<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { wizardCopy as copy } from '~/copy/wizard'
import { useProfileStore } from '~/stores/profile'
import BChip from '../kit/BChip.vue'
import BChips from '../kit/BChips.vue'
import BHero from '../kit/BHero.vue'
import BLabel from '../kit/BLabel.vue'

/**
 * "Deine Wochenenden" on Profil bearbeiten in language B (layout-sketches/b-2-profil.png,
 * second column): her weekends as soft chips instead of a card, and redeeming another
 * weekend's code as the screen's one hero, because it brings something new. The logic is
 * components/profile/ProfileRedeemInvite.vue's, unchanged, including its test ids.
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
  <section aria-labelledby="profile-edit-weekends" data-testid="profileEdit.weekends">
    <BLabel :count="weekends.length || null">
      <span id="profile-edit-weekends">{{ copy.redeem.title }}</span>
    </BLabel>

    <BChips v-if="weekends.length">
      <BChip v-for="weekend in weekends" :key="weekend.id" tone="soft" data-testid="profileEdit.weekend">
        {{ weekend.title }}
      </BChip>
    </BChips>
    <p v-else class="b-redeem__none" data-testid="profileEdit.weekendsNone">{{ copy.redeem.none }}</p>

    <BHero glow="var(--color-accent-soft)" class="b-redeem__hero">
      <h2 class="b-redeem__title">Warst du noch bei einem Wochenende?</h2>
      <p class="b-redeem__lead">Mit seinem Einladungscode kommt es dazu.</p>

      <form class="b-redeem__form" novalidate @submit.prevent="redeem">
        <input
          id="profile-edit-redeem"
          v-model="code"
          class="b-redeem__field"
          :class="{ 'b-redeem__field--error': error }"
          :aria-label="copy.redeem.label"
          :aria-invalid="error ? true : undefined"
          :aria-describedby="error ? 'profile-edit-redeem-error' : undefined"
          :placeholder="copy.redeem.placeholder"
          autocapitalize="characters"
          autocomplete="off"
          autocorrect="off"
          spellcheck="false"
          enterkeyhint="go"
          data-testid="profileEdit.redeemCode"
        />
        <AppButton type="submit" :block="false" :busy="busy" data-testid="profileEdit.redeemSubmit">
          {{ copy.redeem.submit }}
        </AppButton>
      </form>

      <p
        v-if="error"
        id="profile-edit-redeem-error"
        class="b-redeem__error"
        role="alert"
        data-testid="profileEdit.redeemError"
      >
        {{ error }}
      </p>
      <p v-if="added" class="b-redeem__done" role="status" data-testid="profileEdit.redeemDone">{{ added }}</p>
    </BHero>
  </section>
</template>

<style scoped>
.b-redeem__none {
  margin: 0;
  font-size: var(--text-body);
  line-height: var(--text-body--line-height);
  color: var(--color-ink-muted);
}
.b-redeem__hero {
  margin-top: var(--spacing-lg);
}
.b-redeem__title {
  margin: 0;
  font-size: var(--text-body);
  line-height: var(--text-body--line-height);
  font-weight: 500;
  color: var(--color-ink);
}
.b-redeem__lead {
  margin: 2px 0 0;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
  color: var(--color-ink-muted);
}
.b-redeem__form {
  display: flex;
  align-items: center;
  gap: var(--spacing-sm);
  margin-top: var(--spacing-md);
}
.b-redeem__field {
  flex: 1;
  min-width: 0;
  height: var(--size-button);
  padding: 0 var(--spacing-md);
  border: var(--stroke-hairline) solid var(--color-outline);
  border-radius: var(--radius-pill);
  background: var(--color-surface-low);
  font-family: var(--font-sans);
  font-size: var(--text-body);
  color: var(--color-ink);
}
.b-redeem__field::placeholder {
  color: var(--color-ink-faint);
}
.b-redeem__field:focus {
  outline: none;
  border-width: var(--stroke-focus);
  border-color: var(--color-accent);
}
.b-redeem__field--error {
  border-width: var(--stroke-focus);
  border-color: var(--color-error);
}
.b-redeem__error,
.b-redeem__done {
  margin: var(--spacing-sm) 0 0;
  font-size: var(--text-caption);
  line-height: var(--text-caption--line-height);
}
.b-redeem__error {
  color: var(--color-error);
}
.b-redeem__done {
  color: var(--color-ink);
}
</style>
