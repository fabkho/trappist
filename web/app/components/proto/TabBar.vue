<script setup lang="ts">
import Icon from './Icon.vue'

// docs/DESIGN.md §5. "schwebend" is the floating pill — the single translucent
// surface in the app. "flach" is the opaque full-width bar with a hairline.
defineProps<{
  variant: string
  active: 'karte' | 'inbox' | 'profil'
  unread?: boolean
}>()

const items = [
  { key: 'karte', label: 'Karte', icon: 'map' },
  { key: 'inbox', label: 'Inbox', icon: 'inbox' },
  { key: 'profil', label: 'Profil', icon: 'person' },
] as const
</script>

<template>
  <nav
    class="absolute z-20 flex"
    :class="
      variant === 'schwebend'
        ? 'inset-x-md bottom-[26px] h-[62px] items-center rounded-pill bg-surface-lowest/92 shadow-chrome backdrop-blur-[12px]'
        : 'inset-x-0 bottom-0 items-start border-t-[0.5px] border-outline/70 bg-surface-lowest pt-[9px] pb-[30px]'
    "
  >
    <div
      v-for="item in items"
      :key="item.key"
      class="relative flex flex-1 flex-col items-center gap-[3px]"
      :class="active === item.key ? 'text-accent' : 'text-ink-faint'"
    >
      <span class="relative">
        <Icon :name="item.icon" :size="24" :stroke="active === item.key ? 1.8 : 1.5" />
        <span
          v-if="item.key === 'inbox' && unread"
          class="absolute -top-[2px] -right-[3px] size-[7px] rounded-full bg-accent ring-2 ring-surface-lowest"
        />
      </span>
      <span class="text-overline font-semibold tracking-overline uppercase">{{ item.label }}</span>
    </div>
  </nav>
</template>
