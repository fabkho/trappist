<script setup lang="ts">
import Avatar from './Avatar.vue'
import Callout from './Callout.vue'
import Overline from './Overline.vue'
import TabBar from './TabBar.vue'
import { byId, requests, threads } from './data'
import { useStilClasses } from './stil'

// Inbox: Anfragen zuerst (sie verlangen eine Entscheidung), darunter die Gespräche.
defineProps<{ tabBar: string }>()

const { brief, card, heading } = useStilClasses()
</script>

<template>
  <div class="relative h-full overflow-hidden bg-surface">
    <div class="h-full overflow-y-auto pb-[120px]">
      <!-- Large Title -->
      <header class="px-[20px] pt-[70px] pb-md">
        <div class="flex items-end justify-between">
          <h1 class="text-display tracking-display font-medium text-ink" :class="heading">Inbox</h1>
          <span class="pb-[6px] text-caption tabular-nums text-ink-muted">3 neu</span>
        </div>
      </header>

      <!-- Anfragen -->
      <section class="px-[20px]">
        <div class="flex items-center gap-sm" :class="brief ? 'pr-[2px]' : ''">
          <Overline class="min-w-0" :class="brief ? 'flex-1' : ''">Anfragen</Overline>
          <span
            class="flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-pill px-[5px] text-[11px] font-semibold tabular-nums"
            :class="brief ? 'border border-accent text-accent' : 'bg-accent-soft text-on-accent-soft'"
            >{{ requests.length }}</span
          >
        </div>

        <article v-for="request in requests" :key="request.memberId" class="mt-sm p-card" :class="card">
          <div class="flex items-center gap-md">
            <Avatar :member="byId(request.memberId)" :size="56" />
            <div class="min-w-0">
              <p class="truncate text-heading font-semibold text-ink" :class="heading">
                {{ byId(request.memberId).short }}
              </p>
              <p class="truncate text-caption tabular-nums text-ink-muted">
                {{ byId(request.memberId).age }} · {{ byId(request.memberId).city }}
              </p>
            </div>
          </div>

          <Callout class="mt-sm block" tone="muted">{{ request.note }}</Callout>

          <div class="mt-md flex items-center gap-sm">
            <button
              type="button"
              class="flex h-11 flex-1 items-center justify-center rounded-pill bg-accent text-label font-medium text-on-accent"
            >
              Annehmen
            </button>
            <button type="button" class="h-11 shrink-0 px-md text-label font-medium text-accent">Ablehnen</button>
          </div>
        </article>
      </section>

      <!-- Nachrichten -->
      <section class="mt-xl px-[20px]">
        <Overline>Nachrichten</Overline>

        <div class="mt-sm overflow-hidden" :class="card">
          <div
            v-for="thread in threads"
            :key="thread.memberId"
            class="flex min-h-[76px] items-center gap-md px-card py-[12px] last:border-0"
            :class="brief ? 'border-b-[0.5px] border-outline/60' : 'border-b-[1px] border-surface-low'"
          >
            <span class="relative shrink-0">
              <Avatar :member="byId(thread.memberId)" :size="56" />
              <span
                v-if="thread.unread"
                class="absolute -top-[1px] -right-[1px] size-[11px] rounded-full bg-accent ring-2 ring-surface-lowest"
              />
            </span>
            <div class="min-w-0 flex-1">
              <div class="flex items-baseline justify-between gap-sm">
                <p class="truncate text-heading font-semibold text-ink" :class="heading">
                  {{ byId(thread.memberId).short }}
                </p>
                <span class="shrink-0 text-caption tabular-nums text-ink-faint">{{ thread.time }}</span>
              </div>
              <p class="truncate text-label" :class="thread.unread ? 'text-ink' : 'text-ink-muted'">
                {{ thread.preview }}
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>

    <TabBar :variant="tabBar" active="inbox" unread />
  </div>
</template>
