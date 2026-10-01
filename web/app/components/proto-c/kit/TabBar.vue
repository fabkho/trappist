<script setup lang="ts">
import Icon from '~/components/proto/Icon.vue'

/**
 * The floating pill of docs/DESIGN.md §5 — the only translucent surface in the
 * app. Karte · Inbox · Profil, unread dot on Inbox, and a `locked` list for the
 * profile gate (Karte and Inbox stay shut until the profile is complete,
 * spec 4.1 U5): those items go inkFaint and carry a small lock.
 */
withDefaults(
  defineProps<{
    active: 'karte' | 'inbox' | 'profil'
    unread?: boolean
    locked?: ('karte' | 'inbox' | 'profil')[]
  }>(),
  { unread: false, locked: () => [] },
)

const items = [
  { key: 'karte', label: 'Karte', icon: 'map' },
  { key: 'inbox', label: 'Inbox', icon: 'inbox' },
  { key: 'profil', label: 'Profil', icon: 'person' },
] as const
</script>

<template>
  <nav
    class="absolute inset-x-md bottom-[26px] z-20 flex h-[62px] items-center rounded-pill bg-surface-lowest/92 shadow-chrome backdrop-blur-[12px]"
  >
    <div
      v-for="item in items"
      :key="item.key"
      class="relative flex flex-1 flex-col items-center gap-[3px]"
      :class="
        locked.includes(item.key)
          ? 'text-ink-faint opacity-55'
          : active === item.key
            ? 'text-accent'
            : 'text-ink-faint'
      "
    >
      <span class="relative">
        <Icon :name="item.icon" :size="24" :stroke="active === item.key ? 1.8 : 1.5" />
        <span
          v-if="item.key === 'inbox' && unread && !locked.includes(item.key)"
          class="absolute -top-[2px] -right-[3px] size-[7px] rounded-full bg-accent ring-2 ring-surface-lowest"
        />
        <span
          v-if="locked.includes(item.key)"
          class="absolute -right-[7px] -bottom-[3px] flex size-[14px] items-center justify-center rounded-full bg-surface-lowest"
        >
          <Icon name="lock" :size="11" :stroke="1.8" />
        </span>
      </span>
      <span class="font-sans text-overline font-semibold tracking-overline uppercase">{{ item.label }}</span>
    </div>
  </nav>
</template>
