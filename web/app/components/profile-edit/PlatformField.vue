<script setup lang="ts">
import { profileEditCopy as copy } from '~/copy/profileEdit'
import { GOODREADS_LINK_MAX, type Platform } from '~/data/more'
import LinkChips from './LinkChips.vue'
import PlatformMark from './PlatformMark.vue'

/**
 * One platform's field of „Externe Links“, with its chips: Goodreads, Fable and Bookie take the link to her profile, the others a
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
  /** Names the platform above the field (its mark and name): the wizard needs it, the sheet's title says it already. */
  heading?: boolean
}>()
const value = defineModel<string>({ required: true })

/** The platforms that take the link to her profile, not a name. */
const LINK_PLATFORMS: readonly Platform[] = ['goodreads', 'fable', 'bookie']
const words = computed(() => copy.platforms[props.platform])
</script>

<template>
  <div class="flex flex-col gap-md">
    <div v-if="heading" class="flex items-center gap-sm" :data-testid="`${testid}Heading`">
      <PlatformMark :platform="platform" />
      <h3 class="text-subhead text-ink">{{ copy.rows[platform] }}</h3>
    </div>
    <UiField
      :id="id"
      v-model="value"
      :label="words.label"
      :placeholder="words.placeholder"
      :hint="'hint' in words ? words.hint : undefined"
      :error="error"
      :error-testid="`${testid}Error`"
      :maxlength="LINK_PLATFORMS.includes(platform) ? GOODREADS_LINK_MAX : undefined"
      :data-autofocus="autofocus ? '' : undefined"
      :inputmode="LINK_PLATFORMS.includes(platform) ? 'url' : undefined"
      autocapitalize="off"
      autocomplete="off"
      autocorrect="off"
      spellcheck="false"
      :data-testid="testid"
    />
    <LinkChips :platform="platform" :names="names" :value="value" :testid="`${testid}Chip`" @pick="value = $event" />
  </div>
</template>
