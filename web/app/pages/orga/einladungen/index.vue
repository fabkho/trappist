<script setup lang="ts">
import { orgaContent as copy } from '~/copy/orga-content'
import type { Invite } from '~/data/admin'
import { useOrgaContentStore } from '~/stores/orga-content'

// Einladungen (SPEC.md §4.6, #24; layout C, docs/design-sketches/orga): the
// codes that still let someone in as one row group, "Neuer Code" at its foot in
// ink, then the ones that no longer do (aufgebraucht, abgelaufen, widerrufen),
// kept so she sees who came in with them. Each row: a ticket, the code in
// letter-spaced mono, its label (or weekend) in mono under it, and at the
// right the state as a mono mark over how much of it is used ("3/20" with the
// thin line). A row opens the code.
definePageMeta({ layout: 'tabs' })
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
    <OrgaScreen :title="copy.invites.title" back-to="/orga" :back-label="copy.back">
      <OrgaState
        v-if="store.invitesStatus !== 'ready'"
        :status="store.invitesStatus"
        :error="store.invitesError ?? copy.loadFailed"
        testid="invites"
        @retry="store.loadInvites()"
      />

      <template v-else>
        <template v-for="group in [{ key: 'active', list: active }, { key: 'ended', list: ended }]" :key="group.key">
          <OrgaGroup
            v-if="group.key === 'active' || group.list.length"
            :label="group.key === 'active' ? copy.invites.active : copy.invites.inactive"
            :count="group.list.length"
            :note="group.key === 'ended' ? copy.invites.inactiveNote : undefined"
            :data-testid="`invites.group.${group.key}`"
          >
            <OrgaRow
              v-for="i in group.list"
              :key="i.id"
              :to="`/orga/einladungen/${i.id}`"
              :label="rowLabel(i)"
              :tone="i.state === 'active' ? 'ink' : 'muted'"
              data-testid="invites.row"
              :data-invite-id="i.id"
              :data-code="i.code"
              :data-state="i.state"
            >
              <template #lead><UiIcon name="ticket" :size="18" /></template>
              <span class="block truncate text-body" :class="i.state === 'active' ? 'text-ink' : 'text-ink-muted'">
                <span class="figures tracking-(--text-eyebrow--letter-spacing)">{{ i.code }}</span>
              </span>
              <template #sub>{{ sub(i) }}</template>
              <template #trail>
                <span class="flex shrink-0 flex-col items-end gap-xs whitespace-nowrap" aria-hidden="true">
                  <OrgaBadge :tone="i.state === 'active' ? 'accent' : 'quiet'" data-testid="invites.rowState">
                    {{ copy.invites.states[i.state] }}
                  </OrgaBadge>
                  <span class="flex items-center gap-xs">
                    <span class="w-(--size-avatar)"><OrgaUsage :uses="i.uses" :max="i.maxUses" :done="i.state !== 'active'" /></span>
                    <span class="figures text-meta text-ink-faint" data-testid="invites.rowUsage">{{ copy.invites.usageShort(i.uses, i.maxUses) }}</span>
                  </span>
                </span>
              </template>
            </OrgaRow>
            <OrgaRow v-if="group.key === 'active'" to="/orga/einladungen/neu" :chevron="false" data-testid="invites.add">
              <template #lead><span class="text-ink"><UiIcon name="plus" :size="18" /></span></template>
              <span class="block truncate text-body text-ink">{{ copy.invites.add }}</span>
            </OrgaRow>
          </OrgaGroup>
        </template>
      </template>
    </OrgaScreen>
  </div>
</template>
