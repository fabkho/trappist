<script setup lang="ts">
import Icon from '~/components/proto/Icon.vue'
import { byId, requests, threads } from '~/components/proto/data'
import Avatar from '../../kit/Avatar.vue'
import Button from '../../kit/Button.vue'
import Callout from '../../kit/Callout.vue'
import NavBar from '../../kit/NavBar.vue'
import Overline from '../../kit/Overline.vue'
import TabBar from '../../kit/TabBar.vue'
import Tile from '../../kit/Tile.vue'
import { useVariantClasses } from '../../variants'

/**
 * Inbox (SPEC.md §4.4) — the one screen that keeps prototype B's **Bento**
 * structure: two summary tiles at the top (what is unread, who is waiting),
 * the first open request in full so it can be answered without a tap, and the
 * conversations as compact tiles below. Restyled in the Bookretreats palette;
 * the tiles follow each variant's card rules through `kit/Tile.vue`.
 */
const { heading } = useVariantClasses()

const unread = threads.filter((thread) => thread.unread)
const lastUnread = unread[0]!
const requestMembers = requests.map((request) => byId(request.memberId))
const featured = requests[0]!
const featuredMember = byId(featured.memberId)
/** Three fit above the tab bar without the last tile being cut in half. */
const shown = threads.slice(0, 3)
</script>

<template>
  <div class="relative h-full overflow-hidden bg-surface">
    <div class="h-full overflow-hidden pb-[110px]">
      <NavBar title="Inbox" />

      <div class="mt-[12px] px-[20px]">
        <!-- Übersicht -->
        <div class="grid grid-cols-2 gap-sm">
          <Tile flush class="flex flex-col justify-between px-[14px] py-[12px]">
            <p class="text-title leading-none tabular-nums text-ink" :class="heading">
              {{ unread.length }}
            </p>
            <div class="mt-[10px]">
              <p class="text-caption text-ink">ungelesene Nachricht</p>
              <p class="text-caption text-ink-faint">
                von {{ byId(lastUnread.memberId).short }}, {{ lastUnread.time }}
              </p>
            </div>
          </Tile>

          <Tile tone="accent" flush class="flex flex-col justify-between px-[14px] py-[12px]">
            <span class="flex items-center">
              <Avatar
                v-for="(member, index) in requestMembers"
                :key="member.id"
                :member="member"
                :size="30"
                ring="surface"
                :style="{ marginLeft: index === 0 ? '0' : '-10px' }"
              />
            </span>
            <div class="mt-[10px]">
              <p class="text-caption">{{ requests.length }} Anfragen</p>
              <p class="text-caption opacity-70">warten auf dich</p>
            </div>
          </Tile>
        </div>

        <!-- Die erste Anfrage, ganz -->
        <Tile class="mt-sm">
          <div class="flex items-center gap-sm">
            <Avatar :member="featuredMember" :size="40" />
            <div class="min-w-0 flex-1">
              <p class="truncate text-heading font-semibold text-ink" :class="heading">
                {{ featuredMember.name }}
              </p>
              <p class="truncate text-caption tabular-nums text-ink-muted">
                {{ featuredMember.age }} · {{ featuredMember.city }}
              </p>
            </div>
          </div>

          <Callout class="mt-sm block" tone="muted">{{ featured.note }}</Callout>

          <div class="mt-[12px] flex items-center gap-sm">
            <Button tone="primary" :block="false" class="flex-1">Annehmen</Button>
            <Button tone="secondary" :block="false" class="w-[104px]">Später</Button>
          </div>
        </Tile>

        <!-- Gespräche -->
        <div class="mt-md flex items-center gap-sm">
          <Overline class="min-w-0 flex-1">Gespräche</Overline>
          <span class="shrink-0 text-caption tabular-nums text-ink-faint">{{ threads.length }}</span>
        </div>

        <div class="mt-sm flex flex-col gap-sm">
          <Tile
            v-for="thread in shown"
            :key="thread.memberId"
            flush
            class="flex items-center gap-md px-[12px] py-[10px]"
          >
            <Avatar :member="byId(thread.memberId)" :size="40" />
            <div class="min-w-0 flex-1">
              <div class="flex items-baseline justify-between gap-sm">
                <p class="truncate text-body font-semibold text-ink" :class="heading">
                  {{ byId(thread.memberId).short }}
                </p>
                <span class="shrink-0 text-caption tabular-nums text-ink-faint">{{ thread.time }}</span>
              </div>
              <p class="truncate text-caption" :class="thread.unread ? 'font-semibold text-ink' : 'text-ink-muted'">
                {{ thread.preview }}
              </p>
            </div>
            <span v-if="thread.unread" class="size-[8px] shrink-0 rounded-full bg-accent" />
            <span v-else class="shrink-0 text-ink-faint"><Icon name="chevronRight" :size="16" /></span>
          </Tile>
        </div>
      </div>
    </div>

    <TabBar active="inbox" unread />
  </div>
</template>
