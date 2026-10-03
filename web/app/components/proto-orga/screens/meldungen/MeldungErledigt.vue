<script setup lang="ts">
import OScreen from '../../kit/OScreen.vue'
import ONav from '../../kit/ONav.vue'
import OGroup from '../../kit/OGroup.vue'
import ORow from '../../kit/ORow.vue'
import OIcon from '../../kit/OIcon.vue'
import OAvatar from '../../kit/OAvatar.vue'
import { firstName, fmtDate, fmtWhen, memberById, reportById } from '../../-data'
import { fmtStamp, reporterName } from './-local'
import { useVariant } from '../../-variant'

/**
 * A closed report: the resolution first — who closed it, when, and what she did —
 * the rest read-only. A ban stays reversible, so it carries its own row.
 */
const props = withDefaults(defineProps<{ reportId?: string; scroll?: number }>(), { reportId: 'r4' })

const v = useVariant()

/** The one sentence the Orga area repeats: a report never opens a chat. */
const PRIVACY_SHORT = 'Den Chat dahinter kann niemand lesen, auch die Orga nicht.'
const PRIVACY_PROFILE = 'Die Orga sieht nur den Grund und die Notiz.'
const report = computed(() => reportById(props.reportId))
const member = computed(() => memberById(report.value.reportedId))
const first = computed(() => firstName(member.value.name))
const done = computed(() => report.value.resolved!)
const banned = computed(() => done.value.action === 'gesperrt')
const verb = computed(() => (banned.value ? 'Gesperrt' : 'Erledigt'))
const origin = computed(() => (report.value.fromChat ? 'Aus einem Chat gemeldet' : 'Über das Profil gemeldet'))
/** A member who deleted her account stays in the queue, without her name. */
const noteLabel = computed(() => (report.value.reporterId ? `Notiz von ${reporterName(report.value)}` : 'Notiz der Melderin'))
const privacy = computed(() => (report.value.fromChat ? PRIVACY_SHORT : PRIVACY_PROFILE))
const byLine = computed(() =>
  report.value.reporterId ? `Gemeldet von ${reporterName(report.value)}` : 'Gemeldet von einem gelöschten Mitglied',
)
const line = computed(() => `von ${done.value.by} · ${fmtStamp(done.value.at)}`)
const what = computed(() =>
  banned.value
    ? `${first.value}s Konto ist gesperrt, ihre Daten bleiben erhalten.`
    : 'Die Meldung wurde angesehen, das Konto bleibt unberührt.',
)
</script>

<template>
  <OScreen :scroll="scroll">
    <ONav title="Meldung" back />

    <!-- ────────────────────────────── A · Kacheln ────────────────────────────── -->
    <template v-if="v === 'A'">
      <div class="flex flex-col gap-sm">
        <AppTile class="flex flex-col gap-sm">
          <div class="flex items-center gap-md">
            <span class="flex size-(--size-touch) shrink-0 items-center justify-center rounded-pill bg-surface-low text-ink-muted">
              <OIcon :name="banned ? 'ban' : 'checkCircle'" />
            </span>
            <div class="min-w-0 flex-1">
              <p class="font-serif text-heading font-medium text-ink italic">{{ verb }}</p>
              <p class="truncate text-caption text-ink-muted">{{ line }}</p>
            </div>
          </div>
          <p class="text-caption text-ink-muted">{{ what }}</p>
        </AppTile>

        <AppTile flush class="flex flex-col">
          <div class="flex items-center gap-md p-card">
            <OAvatar :member="member" size="lg" />
            <div class="min-w-0 flex-1">
              <p class="truncate font-serif text-heading font-medium text-ink italic">{{ member.name }}</p>
              <p class="truncate text-caption text-ink-muted">{{ member.city }}</p>
              <p v-if="banned" class="truncate text-caption text-ink-faint">Gesperrt seit {{ fmtDate(done.at) }}</p>
            </div>
          </div>
          <div class="flex items-center gap-sm border-t-(length:--stroke-hairline) border-outline/50 px-card py-sm text-accent">
            <span class="flex-1 text-label font-medium">{{ banned ? 'Sperre aufheben' : 'Profil ansehen' }}</span>
            <OIcon name="chevronRight" size="sm" />
          </div>
        </AppTile>

        <AppTile class="flex flex-col gap-sm">
          <SectionLabel>Grund</SectionLabel>
          <p class="text-body text-ink">{{ report.reason }}</p>
          <SectionLabel class="mt-sm">{{ noteLabel }}</SectionLabel>
          <AppCallout tone="muted">{{ report.note }}</AppCallout>
        </AppTile>

        <AppTile tone="quiet" class="flex flex-col gap-xs">
          <p class="text-caption text-ink-muted">{{ byLine }} · {{ fmtWhen(report.at) }}</p>
          <div class="flex gap-xs">
            <span class="mt-[2px] shrink-0 text-ink-faint"><OIcon name="lock" size="xs" /></span>
            <p class="min-w-0 flex-1 text-caption text-ink-faint">{{ origin }} · {{ privacy }}</p>
          </div>
        </AppTile>
      </div>
    </template>

    <!-- ─────────────────────────── B · Abschnitte ──────────────────────────── -->
    <template v-else-if="v === 'B'">
      <div class="flex flex-col gap-lg">
        <div class="flex flex-col gap-sm border-b-(length:--stroke-hairline) border-outline/60 pb-md">
          <div class="flex items-center gap-md">
            <span class="shrink-0 text-ink-muted"><OIcon :name="banned ? 'ban' : 'checkCircle'" size="lg" /></span>
            <div class="min-w-0 flex-1">
              <p class="font-serif text-title font-medium text-ink italic">{{ verb }}</p>
              <p class="truncate text-label text-ink-muted">{{ line }}</p>
            </div>
          </div>
          <p class="text-caption text-ink-muted">{{ what }}</p>
        </div>

        <div class="flex flex-col gap-sm">
          <SectionLabel>Gemeldetes Mitglied</SectionLabel>
          <div class="flex items-center gap-md">
            <OAvatar :member="member" />
            <div class="min-w-0 flex-1">
              <p class="truncate font-serif text-body font-semibold text-ink italic">{{ member.name }}</p>
              <p class="truncate text-caption text-ink-muted">
                {{ banned ? `Gesperrt seit ${fmtDate(done.at)}` : member.city }}
              </p>
            </div>
            <span class="shrink-0 text-label font-medium text-accent">{{ banned ? 'Sperre aufheben' : 'Profil' }}</span>
          </div>
        </div>

        <div class="flex flex-col gap-md border-y-(length:--stroke-hairline) border-outline/60 py-md">
          <div class="flex flex-col gap-xs">
            <SectionLabel>Grund</SectionLabel>
            <p class="text-body text-ink">{{ report.reason }}</p>
          </div>
          <div class="flex flex-col gap-xs">
            <SectionLabel>{{ noteLabel }}</SectionLabel>
            <AppCallout>{{ report.note }}</AppCallout>
          </div>
        </div>

        <div class="flex flex-col gap-xs">
          <p class="text-caption text-ink-muted">{{ byLine }} · {{ fmtWhen(report.at) }}</p>
          <div class="flex gap-xs">
            <span class="mt-[2px] shrink-0 text-ink-faint"><OIcon name="lock" size="xs" /></span>
            <p class="min-w-0 flex-1 text-caption text-ink-faint">{{ origin }} · {{ privacy }}</p>
          </div>
        </div>
      </div>
    </template>

    <!-- ──────────────────────────── C · Liste ──────────────────────────────── -->
    <template v-else>
      <div class="flex flex-col gap-lg">
        <OGroup label="Ergebnis" :note="what">
          <ORow :title="verb" :sub="line" :chevron="false">
            <template #lead><span class="text-ink-muted"><OIcon :name="banned ? 'ban' : 'checkCircle'" /></span></template>
          </ORow>
          <ORow :sub="banned ? `Gesperrt seit ${fmtDate(done.at)}` : member.city">
            <template #lead><OAvatar :member="member" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ member.name }}</p>
          </ORow>
          <ORow v-if="banned" title="Sperre aufheben" accent>
            <template #lead><span class="text-accent"><OIcon name="unlock" /></span></template>
          </ORow>
        </OGroup>

        <OGroup label="Meldung">
          <ORow title="Grund" :chevron="false">
            <template #trail><span class="text-body text-ink-muted">{{ report.reason }}</span></template>
          </ORow>
          <ORow title="Gemeldet von" :chevron="false">
            <template #trail><span class="text-body text-ink-muted">{{ reporterName(report) }}</span></template>
          </ORow>
          <ORow title="Zeitpunkt" :chevron="false">
            <template #trail><span class="text-body text-ink-muted">{{ fmtWhen(report.at) }}</span></template>
          </ORow>
        </OGroup>

        <OGroup label="Notiz" :note="`${origin}. ${privacy}`">
          <div class="px-card py-md">
            <AppCallout tone="muted">{{ report.note }}</AppCallout>
          </div>
        </OGroup>
      </div>
    </template>
  </OScreen>
</template>
