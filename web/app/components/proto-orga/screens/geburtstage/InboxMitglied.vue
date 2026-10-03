<script setup lang="ts">
import OScreen from '../../kit/OScreen.vue'
import ONav from '../../kit/ONav.vue'
import OIcon from '../../kit/OIcon.vue'
import OAvatar from '../../kit/OAvatar.vue'
import { CLARA_INBOX } from './-local'

/**
 * The other side: Clara's own Inbox (three tabs, no Orga). The wish arrives
 * from "Orga", not from Nina — one more conversation among hers, with the
 * unread count. The same in all three variants; this screen is the member's.
 */
const unread = CLARA_INBOX.reduce((n, c) => n + c.unread, 0)
</script>

<template>
  <OScreen tab="inbox" :admin="false">
    <ONav title="Inbox" />

    <div class="flex flex-col gap-md">
      <!-- The two summary tiles of the Inbox. -->
      <div class="grid grid-cols-2 gap-sm">
        <AppTile flush class="flex min-h-(--size-avatar-xl) flex-col justify-between px-md py-sm">
          <p class="font-serif text-title leading-none font-medium text-ink tabular-nums">{{ unread }}</p>
          <div class="mt-sm">
            <p class="text-caption text-ink">ungelesen</p>
            <p class="truncate text-caption text-ink-muted">von Orga, 09:12</p>
          </div>
        </AppTile>
        <AppTile tone="quiet" flush class="flex min-h-(--size-avatar-xl) flex-col justify-between px-md py-sm">
          <span class="block" />
          <div class="mt-sm">
            <p class="text-caption text-ink">Keine Anfragen</p>
            <p class="text-caption text-ink-muted">Nichts offen</p>
          </div>
        </AppTile>
      </div>

      <section class="flex flex-col gap-sm">
        <div class="flex items-center gap-sm">
          <SectionLabel class="min-w-0 flex-1">Gespräche</SectionLabel>
          <span class="shrink-0 text-caption text-ink-faint tabular-nums">{{ CLARA_INBOX.length }}</span>
        </div>

        <ul class="flex flex-col gap-sm">
          <li v-for="row in CLARA_INBOX" :key="row.name">
            <AppTile flush class="flex items-center gap-sm py-sm pr-md pl-sm">
              <span class="flex size-(--size-touch) shrink-0 items-center justify-center">
                <span
                  v-if="row.kind === 'orga'"
                  class="flex size-(--size-avatar-md) items-center justify-center rounded-pill bg-accent-soft text-accent"
                >
                  <OIcon name="orga" size="sm" />
                </span>
                <OAvatar v-else :member="row.member!" />
              </span>

              <div class="min-w-0 flex-1">
                <div class="flex items-baseline justify-between gap-sm">
                  <p class="truncate font-serif text-body font-semibold text-ink italic">{{ row.name }}</p>
                  <span class="shrink-0 text-caption text-ink-faint tabular-nums">{{ row.time }}</span>
                </div>
                <p class="truncate text-caption" :class="row.unread ? 'font-semibold text-ink' : 'text-ink-muted'">
                  {{ row.preview }}
                </p>
              </div>

              <span
                v-if="row.unread"
                class="flex h-lg min-w-lg shrink-0 items-center justify-center rounded-pill bg-accent px-xs text-overline font-semibold text-on-accent tabular-nums"
              >
                {{ row.unread }}
              </span>
              <span v-else class="shrink-0 text-ink-faint"><OIcon name="chevronRight" size="sm" /></span>
            </AppTile>
          </li>
        </ul>
      </section>

      <p class="px-xs text-caption text-ink-faint">
        Nachrichten der Orga kommen von „Orga“, nicht von Nina persönlich.
      </p>
    </div>
  </OScreen>
</template>
