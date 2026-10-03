<script setup lang="ts">
import { orgaContent as copy } from '~/copy/orga-content'
import type { Invite } from '~/data/admin'
import { useOrgaContentStore } from '~/stores/orga-content'
import ContentBadge from '~/components/orga/content/ContentBadge.vue'
import ContentGroup from '~/components/orga/content/ContentGroup.vue'
import ContentIcon from '~/components/orga/content/ContentIcon.vue'
import ContentRow from '~/components/orga/content/ContentRow.vue'
import ContentUsage from '~/components/orga/content/ContentUsage.vue'

// Einladungen (SPEC.md §4.6, #24; Orga prototype C "Liste"): the codes that
// still let someone in, "Neuer Code" at their foot, then the ones that no
// longer do (aufgebraucht, abgelaufen, widerrufen), kept so she sees who came
// in with them. Each row: the code, its label (or weekend), the state and how
// much of it is used ("3 von 20" over a thin bar). A row opens the code.
definePageMeta({ layout: 'tabs', pageTransition: { name: 'push', mode: 'out-in' } })
useHead({ title: copy.invites.title })

const store = useOrgaContentStore()
onMounted(() => void store.loadInvites())

const active = computed(() => store.invites.filter((i) => i.state === 'active'))
const ended = computed(() => store.invites.filter((i) => i.state !== 'active'))
const sub = (i: Invite) => i.label ?? i.weekendTitle ?? copy.invites.noLabel
const rowLabel = (i: Invite) =>
  `${i.code}, ${sub(i)}, ${copy.invites.states[i.state]}, ${copy.invites.usageLabel(i.uses, i.maxUses)}`
</script>

<template>
  <div data-testid="invites.screen" :data-status="store.invitesStatus">
    <ShellNavBar :title="copy.invites.title" back-to="/orga" :back-label="copy.back" />

    <div v-if="store.invitesStatus === 'error'" class="flex flex-col gap-sm">
      <ErrorBanner data-testid="invites.error">{{ store.invitesError ?? copy.loadFailed }}</ErrorBanner>
      <AppButton tone="secondary" data-testid="invites.retry" @click="store.loadInvites()">{{ copy.retry }}</AppButton>
    </div>

    <div v-else-if="store.invitesStatus !== 'ready'" class="flex flex-col gap-sm" role="status" :aria-label="copy.loading">
      <span class="h-md w-1/3 rounded-sm bg-surface-high" />
      <span class="h-(--size-row-min) rounded-lg bg-surface-high" />
      <span class="h-(--size-row-min) rounded-lg bg-surface-high" />
    </div>

    <div v-else class="flex flex-col gap-lg">
      <template v-for="group in [{ key: 'active', list: active }, { key: 'ended', list: ended }]" :key="group.key">
        <ContentGroup
          v-if="group.key === 'active' || group.list.length"
          :label="group.key === 'active' ? copy.invites.active : copy.invites.inactive"
          :count="group.list.length"
          :note="group.key === 'ended' ? copy.invites.inactiveNote : undefined"
          :data-testid="`invites.group.${group.key}`"
        >
          <ContentRow
            v-for="i in group.list"
            :key="i.id"
            :to="`/orga/einladungen/${i.id}`"
            :label="rowLabel(i)"
            data-testid="invites.row"
            :data-invite-id="i.id"
            :data-code="i.code"
            :data-state="i.state"
          >
            <template #lead>
              <span :class="i.state === 'active' ? 'text-ink-muted' : 'text-ink-faint'"><ContentIcon name="ticket" /></span>
            </template>
            <span class="font-semibold tracking-overline tabular-nums" :class="i.state === 'active' ? 'text-ink' : 'text-ink-muted'">{{ i.code }}</span>
            <template #sub>{{ sub(i) }}</template>
            <template #trail>
              <span class="flex flex-col items-end gap-xs whitespace-nowrap" aria-hidden="true">
                <ContentBadge :tone="i.state === 'active' ? 'live' : 'ended'" data-testid="invites.rowState">
                  {{ copy.invites.states[i.state] }}
                </ContentBadge>
                <span class="flex items-center gap-xs">
                  <span class="w-(--size-avatar-sm)"><ContentUsage :uses="i.uses" :max="i.maxUses" :done="i.state !== 'active'" /></span>
                  <span class="text-caption text-ink-faint tabular-nums" data-testid="invites.rowUsage">{{ copy.invites.usage(i.uses, i.maxUses) }}</span>
                </span>
              </span>
            </template>
          </ContentRow>
          <ContentRow v-if="group.key === 'active'" to="/orga/einladungen/neu" tone="accent" :chevron="false" data-testid="invites.add">
            <template #lead><span class="text-accent"><ContentIcon name="plus" /></span></template>
            {{ copy.invites.add }}
          </ContentRow>
        </ContentGroup>
      </template>
    </div>
  </div>
</template>
