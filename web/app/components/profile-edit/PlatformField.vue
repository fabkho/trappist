<script setup lang="ts">
import { profileEditCopy as copy } from '~/copy/profileEdit'
import { GOODREADS_LINK_MAX, type Platform } from '~/data/more'
import LinkChips from './LinkChips.vue'

/**
 * One platform's field of „Externe Links“, with its chips: Goodreads takes the link to her profile, the others a
 * name (an `@` or a pasted profile address is fine, the database keeps the bare name). Profil bearbeiten's link
 * sheet and the wizard's „Mehr über dich“ share it. `names` feed the chips (the other platforms' values).
 */
const props = defineProps<{
  platform: Platform
  id: string
  names: Partial<Record<Platform, string | null | undefined>>
  error?: string
  /** `data-testid` of the field; its chips are `<testid>Chip`, its error `<testid>Error`. */
  testid: string
  autofocus?: boolean
}>()
const value = defineModel<string>({ required: true })

const words = computed(() => copy.platforms[props.platform])
</script>

<template>
  <div class="flex flex-col gap-md">
    <UiField
      :id="id"
      v-model="value"
      :label="words.label"
      :placeholder="words.placeholder"
      :hint="'hint' in words ? words.hint : undefined"
      :error="error"
      :error-testid="`${testid}Error`"
      :maxlength="platform === 'goodreads' ? GOODREADS_LINK_MAX : undefined"
      :data-autofocus="autofocus ? '' : undefined"
      :inputmode="platform === 'goodreads' ? 'url' : undefined"
      autocapitalize="off"
      autocomplete="off"
      autocorrect="off"
      spellcheck="false"
      :data-testid="testid"
    />
    <LinkChips :platform="platform" :names="names" :value="value" :testid="`${testid}Chip`" @pick="value = $event" />
  </div>
</template>
