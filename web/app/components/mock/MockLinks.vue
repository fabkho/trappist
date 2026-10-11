<script setup lang="ts">
// Design round r4 (throwaway): „Externe Links“ — one field per platform. When she focuses an empty
// one and another platform already has a name, a chip „@name übernehmen“ stands under it; a tap
// fills it in. Nothing is ever filled silently.
//
// `look="fields"` (variant A): the Libellus field, label over the input, one rule under it.
// `look="rows"` (variant B): an inset group, the platform at the left, the input at the right.
import { platforms, suggestionsFor, type Platform } from '~/mock/data'

const props = withDefaults(defineProps<{ look?: 'fields' | 'rows' }>(), { look: 'fields' })
const links = defineModel<Record<Platform, string>>({ required: true })
const emit = defineEmits<{ saved: [platform: Platform] }>()

const focused = ref<Platform | null>(null)
let blurTimer: ReturnType<typeof setTimeout> | undefined

function focus(key: Platform) {
  clearTimeout(blurTimer)
  focused.value = key
}
function blur(key: Platform) {
  emit('saved', key)
  blurTimer = setTimeout(() => {
    if (focused.value === key) focused.value = null
  }, 0)
}
function take(key: Platform, name: string) {
  links.value = { ...links.value, [key]: name }
  emit('saved', key)
}
const chips = (key: Platform) => (focused.value === key ? suggestionsFor(links.value, key) : [])
</script>

<template>
  <div v-if="props.look === 'fields'" class="flex flex-col gap-lg">
    <div v-for="p in platforms" :key="p.key" class="flex flex-col gap-sm">
      <UiField
        :id="`mock-link-${p.key}`"
        v-model="links[p.key]"
        :label="p.label"
        :placeholder="p.placeholder"
        :hint="focused === p.key ? p.hint : undefined"
        autocapitalize="off"
        autocomplete="off"
        autocorrect="off"
        spellcheck="false"
        :data-testid="`mock.link.${p.key}`"
        @focus="focus(p.key)"
        @blur="blur(p.key)"
      />
      <div v-if="chips(p.key).length" class="flex flex-wrap gap-sm">
        <button
          v-for="name in chips(p.key)"
          :key="name"
          type="button"
          class="chip inline-flex h-(--size-button-sm) items-center gap-xs rounded-pill bg-fill px-ms text-caption text-ink"
          :data-testid="`mock.chip.${p.key}`"
          @pointerdown.prevent
          @click="take(p.key, name)"
        >
          <UiIcon name="copy" :size="15" class="text-ink-faint" />
          <span>@{{ name }} übernehmen</span>
        </button>
      </div>
    </div>
  </div>

  <div v-else class="flex flex-col gap-sm">
    <UiRowGroup>
      <div v-for="(p, index) in platforms" :key="p.key" class="link-row relative" :class="index > 0 && 'divided'">
        <label :for="`mock-link-${p.key}`" class="flex min-h-(--size-row) items-center gap-ms px-inset">
          <span class="w-(--size-cover-xl) shrink-0 text-body text-ink">{{ p.label }}</span>
          <input
            :id="`mock-link-${p.key}`"
            v-model="links[p.key]"
            class="min-w-0 flex-1 bg-transparent text-right text-body text-ink caret-accent outline-none placeholder:text-ink-faint"
            :placeholder="p.placeholder"
            autocapitalize="off"
            autocomplete="off"
            spellcheck="false"
            :data-testid="`mock.link.${p.key}`"
            @focus="focus(p.key)"
            @blur="blur(p.key)"
          />
        </label>
        <div v-if="chips(p.key).length" class="flex flex-wrap justify-end gap-sm px-inset pb-ms">
          <button
            v-for="name in chips(p.key)"
            :key="name"
            type="button"
            class="chip inline-flex h-(--size-button-sm) items-center gap-xs rounded-pill bg-surface-raised edge px-ms text-caption text-ink"
            :data-testid="`mock.chip.${p.key}`"
            @pointerdown.prevent
            @click="take(p.key, name)"
          >
            <UiIcon name="copy" :size="15" class="text-ink-faint" />
            <span>@{{ name }} übernehmen</span>
          </button>
        </div>
      </div>
    </UiRowGroup>
  </div>
</template>

<style scoped>
.chip {
  transition: transform var(--duration-instant) var(--ease-standard);
}
.chip:active {
  transform: scale(0.97);
}
.divided::before {
  position: absolute;
  top: 0;
  right: 0;
  left: var(--spacing-inset);
  height: var(--stroke-hairline);
  content: '';
  background: var(--color-hairline-strong);
}
</style>
