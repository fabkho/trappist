<script setup lang="ts">
import OScreen from '../../kit/OScreen.vue'
import ONav from '../../kit/ONav.vue'
import OGroup from '../../kit/OGroup.vue'
import ORow from '../../kit/ORow.vue'
import OIcon from '../../kit/OIcon.vue'
import OAvatar from '../../kit/OAvatar.vue'
import OAlert from '../../kit/OAlert.vue'
import { firstName, fmtDate, fmtWhen, memberById, reportById } from '../../-data'
import { openAbout, reporterName } from './-local'
import { useVariant } from '../../-variant'

/**
 * One open report: who is reported, why, the note, where it came from — and the
 * three ways out. `confirm` lays the Sperren question over it.
 */
const props = withDefaults(defineProps<{ reportId?: string; confirm?: boolean; scroll?: number }>(), {
  reportId: 'r1',
  confirm: false,
})

const v = useVariant()

/** The one sentence the Orga area repeats: a report never opens a chat. */
const PRIVACY_CHAT = 'Der Chat bleibt privat. Niemand kann ihn öffnen, auch die Orga nicht.'
const PRIVACY_PROFILE = 'Du siehst nur den Grund und die Notiz, nichts aus ihren Gesprächen.'
const report = computed(() => reportById(props.reportId))
const member = computed(() => memberById(report.value.reportedId))
const first = computed(() => firstName(member.value.name))
const origin = computed(() => (report.value.fromChat ? 'Aus einem Chat gemeldet' : '\u00dcber das Profil gemeldet'))
const privacy = computed(() => (report.value.fromChat ? PRIVACY_CHAT : PRIVACY_PROFILE))
const history = computed(() => {
  const n = openAbout(member.value.id).length
  return n > 1 ? `${n}. offene Meldung über ${first.value}` : `Erste Meldung über ${first.value}`
})
</script>

<template>
  <OScreen :scroll="scroll">
    <ONav title="Meldung" back />

    <!-- ────────────────────────────── A · Kacheln ────────────────────────────── -->
    <template v-if="v === 'A'">
      <div class="flex flex-col gap-sm">
        <AppTile flush class="flex flex-col">
          <div class="flex items-center gap-md p-card">
            <OAvatar :member="member" size="lg" />
            <div class="min-w-0 flex-1">
              <p class="truncate font-serif text-heading font-medium text-ink italic">{{ member.name }}</p>
              <p class="truncate text-caption text-ink-muted">{{ member.city }}</p>
              <p class="truncate text-caption text-ink-faint">Mitglied seit {{ fmtDate(member.joined, { short: true }) }}</p>
            </div>
          </div>
          <div class="flex items-center gap-sm border-t-(length:--stroke-hairline) border-outline/50 px-card py-sm text-accent">
            <span class="flex-1 text-label font-medium">Profil ansehen</span>
            <OIcon name="chevronRight" size="sm" />
          </div>
        </AppTile>

        <AppTile class="flex flex-col gap-sm">
          <SectionLabel>Grund</SectionLabel>
          <p class="text-body text-ink">{{ report.reason }}</p>
          <div class="-mx-card mt-xs flex items-center gap-sm border-t-(length:--stroke-hairline) border-outline/50 px-card pt-sm">
            <OAvatar :member="memberById(report.reporterId!)" size="sm" />
            <p class="min-w-0 flex-1 truncate text-caption text-ink-muted">
              Gemeldet von <span class="font-serif font-semibold text-ink italic">{{ reporterName(report) }}</span>
            </p>
            <span class="shrink-0 text-caption text-ink-faint">{{ fmtWhen(report.at) }}</span>
          </div>
          <p class="-mb-xs text-caption text-ink-faint">{{ history }}</p>
        </AppTile>

        <AppTile class="flex flex-col gap-sm">
          <SectionLabel>Notiz</SectionLabel>
          <AppCallout tone="muted">{{ report.note }}</AppCallout>
        </AppTile>

        <AppTile tone="quiet" class="flex gap-sm">
          <span class="mt-[1px] shrink-0 text-ink-muted"><OIcon name="lock" size="sm" /></span>
          <div class="min-w-0 flex-1">
            <p class="text-caption font-semibold text-ink">{{ origin }}</p>
            <p class="mt-xs text-caption text-ink-muted">{{ privacy }}</p>
          </div>
        </AppTile>

        <div class="mt-sm flex flex-col gap-xs">
          <AppButton>Erledigt</AppButton>
          <p class="px-md text-center text-caption text-ink-faint">Wird mit deinem Namen und dem Datum abgelegt.</p>
          <AppButton tone="tertiary">Nachricht an {{ first }}</AppButton>
        </div>
        <AppButton tone="destructive">{{ first }} sperren</AppButton>
      </div>
    </template>

    <!-- ─────────────────────────── B · Abschnitte ──────────────────────────── -->
    <template v-else-if="v === 'B'">
      <div class="flex flex-col gap-lg">
        <div class="flex items-center gap-md">
          <OAvatar :member="member" size="lg" />
          <div class="min-w-0 flex-1">
            <p class="truncate font-serif text-title font-medium text-ink italic">{{ member.name }}</p>
            <p class="truncate text-caption text-ink-muted">{{ member.city }} · Mitglied seit {{ fmtDate(member.joined, { short: true }) }}</p>
            <p class="mt-xs text-label font-medium text-accent">Profil ansehen</p>
          </div>
        </div>

        <div class="flex flex-col gap-md border-y-(length:--stroke-hairline) border-outline/60 py-md">
          <div class="flex flex-col gap-xs">
            <SectionLabel>Grund</SectionLabel>
            <p class="text-body text-ink">{{ report.reason }}</p>
          </div>
          <div class="flex flex-col gap-xs">
            <SectionLabel>Notiz von {{ reporterName(report) }}</SectionLabel>
            <AppCallout>{{ report.note }}</AppCallout>
          </div>
        </div>

        <div class="flex flex-col gap-sm">
          <SectionLabel>Gemeldet von</SectionLabel>
          <div class="flex items-center gap-sm">
            <OAvatar :member="memberById(report.reporterId!)" size="sm" />
            <p class="min-w-0 flex-1 truncate font-serif text-body font-semibold text-ink italic">{{ reporterName(report) }}</p>
            <span class="shrink-0 text-caption text-ink-muted">{{ fmtWhen(report.at) }}</span>
          </div>
          <p class="text-caption text-ink-faint">{{ history }}</p>
        </div>

        <div class="flex gap-sm border-t-(length:--stroke-hairline) border-outline/60 pt-md">
          <span class="mt-[1px] shrink-0 text-ink-muted"><OIcon name="lock" size="sm" /></span>
          <div class="min-w-0 flex-1">
            <p class="text-caption font-semibold text-ink">{{ origin }}</p>
            <p class="mt-xs text-caption text-ink-muted">{{ privacy }}</p>
          </div>
        </div>

        <div class="flex flex-col gap-xs">
          <AppButton>Erledigt</AppButton>
          <p class="px-md text-center text-caption text-ink-faint">Wird mit deinem Namen und dem Datum abgelegt.</p>
          <AppButton tone="tertiary">Nachricht an {{ first }}</AppButton>
          <AppButton tone="destructive">{{ first }} sperren</AppButton>
        </div>
      </div>
    </template>

    <!-- ──────────────────────────── C · Liste ──────────────────────────────── -->
    <template v-else>
      <div class="flex flex-col gap-lg">
        <OGroup>
          <ORow :sub="`${member.city} · Mitglied seit ${fmtDate(member.joined, { short: true })}`" :chevron="false">
            <template #lead><OAvatar :member="member" /></template>
            <p class="truncate font-serif text-body font-semibold text-ink italic">{{ member.name }}</p>
          </ORow>
          <ORow title="Profil ansehen" accent>
            <template #lead><span class="text-accent"><OIcon name="person" /></span></template>
          </ORow>
        </OGroup>

        <OGroup label="Meldung" :note="history">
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

        <OGroup label="Notiz">
          <div class="px-card py-md">
            <AppCallout tone="muted">{{ report.note }}</AppCallout>
          </div>
          <div class="flex gap-sm px-card py-md">
            <span class="mt-[2px] shrink-0 text-ink-muted"><OIcon name="lock" size="sm" /></span>
            <div class="min-w-0 flex-1">
              <p class="text-caption font-semibold text-ink">{{ origin }}</p>
              <p class="mt-xs text-caption text-ink-muted">{{ privacy }}</p>
            </div>
          </div>
        </OGroup>

        <div class="flex flex-col gap-xs">
          <AppButton>Erledigt</AppButton>
          <p class="px-md text-center text-caption text-ink-faint">Wird mit deinem Namen und dem Datum abgelegt.</p>
          <AppButton tone="tertiary">Nachricht an {{ first }}</AppButton>
          <AppButton tone="destructive">{{ first }} sperren</AppButton>
        </div>
      </div>
    </template>

    <!-- The question before the weightiest action. -->
    <template v-if="confirm" #overlay>
      <OAlert :title="`${first} sperren?`">
        <template #lead>
          <span class="flex justify-center"><OAvatar :member="member" size="lg" /></span>
        </template>
        <p>Ihr Konto wird gesperrt: {{ first }} kann sich nicht mehr anmelden und verschwindet von der Karte und aus allen Inboxen.</p>
        <p>Ihre Daten bleiben erhalten, du kannst die Sperre später wieder aufheben.</p>
        <p>Mit {{ member.email }} kann sich niemand neu anmelden.</p>
        <p>{{ first }} erfährt keinen Grund. Beim nächsten Öffnen sieht sie, dass ihr Konto gesperrt ist.</p>
        <p class="text-ink-faint">Die Meldung wird als „Gesperrt“ abgelegt.</p>
        <template #actions>
          <AppButton tone="secondary">Abbrechen</AppButton>
          <AppButton tone="destructive">Sperren</AppButton>
        </template>
      </OAlert>
    </template>
  </OScreen>
</template>
