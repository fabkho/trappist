<script setup lang="ts">
import OScreen from '../../kit/OScreen.vue'
import ONav from '../../kit/ONav.vue'
import OGroup from '../../kit/OGroup.vue'
import ORow from '../../kit/ORow.vue'
import OIcon from '../../kit/OIcon.vue'
import OPill from '../../kit/OPill.vue'
import OAvatar from '../../kit/OAvatar.vue'
import OAlert from '../../kit/OAlert.vue'
import {
  BIRTHDAY_TODAY, CODES, LOG, OPEN_REPORTS, ORGA, ORGANISER, firstName, fmtBirthday, fmtDate, memberById, weekendById,
} from '../../-data'
import { useVariant } from '../../-variant'

/**
 * A member as the Orga sees her: her whole profile in the Kacheln (the same
 * `ProfileBody` the map's sheet draws), and above it what only the Orga sees —
 * since when, with which code, her birthday, her role, her address — and the
 * three things the Orga can do: write to her, change her role, lock her out.
 */
const props = withDefaults(
  defineProps<{ memberId?: string; scroll?: number; overlay?: 'sperren' | 'orga' | 'entziehen' | null }>(),
  { memberId: 'm01', scroll: 0, overlay: null },
)

const v = useVariant()
const m = computed(() => memberById(props.memberId))
const first = computed(() => firstName(m.value.name))
const isAdmin = computed(() => m.value.role === 'admin')
const banned = computed(() => m.value.status === 'banned')
const birthdayToday = computed(() => BIRTHDAY_TODAY.includes(m.value))
const reports = computed(() => OPEN_REPORTS.filter((r) => r.reportedId === m.value.id).length)
const code = computed(() => CODES.find((c) => c.code === m.value.code))
const promoted = computed(() => LOG.find((l) => l.icon === 'crown' && l.what.includes(m.value.name)))

const facts = computed(() => [
  { icon: 'calendar', label: 'Mitglied seit', value: fmtDate(m.value.joined) },
  { icon: 'ticket', label: 'Eingeladen mit', value: m.value.code === '—' ? 'Gründerin' : m.value.code, sub: code.value?.label },
  {
    icon: 'cake',
    label: 'Geburtstag',
    value: fmtBirthday(m.value),
    sub: birthdayToday.value ? 'heute' : m.value.birthday ? undefined : 'freiwillig, nicht ausgefüllt',
  },
  {
    icon: 'star',
    label: 'Rolle',
    value: isAdmin.value ? 'Orga' : 'Mitglied',
    sub: isAdmin.value && promoted.value ? `seit ${fmtDate(promoted.value.at, { short: true })}, von ${ORGANISER}` : undefined,
  },
  ...(reports.value ? [{ icon: 'flag', label: 'Meldungen', value: `${reports.value} offen`, sub: undefined }] : []),
  { icon: 'mail', label: 'E-Mail', value: m.value.email, sub: undefined },
])

const profile = computed(() => ({
  weekends: m.value.weekends.map((id) => weekendById(id).title),
  genres: m.value.genres,
  hate: m.value.hate,
  top: m.value.top,
  about: m.value.about,
}))
const meta = computed(() => `${m.value.age} · ${m.value.city}`)
const roleAction = computed(() => (isAdmin.value ? 'Orga-Rechte entziehen' : 'Zur Orga machen'))
const lastOrga = computed(() => isAdmin.value && ORGA.length === 1)
</script>

<template>
  <OScreen :scroll="scroll">
    <!-- ────────────────────────────── A · Kacheln ────────────────────────────── -->
    <template v-if="v === 'A'">
      <ONav title="" back />
      <div class="flex flex-col gap-sm">
        <AppTile class="flex flex-col gap-md">
          <div class="flex items-center gap-md">
            <span :class="banned ? 'opacity-50 grayscale' : ''"><OAvatar :member="m" size="lg" /></span>
            <div class="min-w-0 flex-1">
              <h2 class="font-serif text-title font-medium break-words text-ink italic">{{ m.name }}</h2>
              <p class="text-label text-ink-muted tabular-nums">{{ meta }}</p>
            </div>
            <span v-if="isAdmin" class="self-start rounded-pill bg-surface-low px-sm py-xs text-overline font-semibold tracking-overline text-ink-muted uppercase">Orga</span>
          </div>
          <div v-if="!banned" class="flex gap-sm">
            <AppButton :block="false" class="flex-1">Nachricht</AppButton>
            <AppButton tone="secondary" :block="false" class="flex-1">{{ isAdmin ? 'Orga-Rechte …' : 'Zur Orga' }}</AppButton>
          </div>
        </AppTile>

        <AppTile v-if="banned" tone="accent" class="flex flex-col gap-sm">
          <div class="flex items-center gap-sm">
            <OIcon name="lock" size="sm" />
            <p class="font-serif text-heading font-medium italic">Gesperrt seit {{ fmtDate(m.banned!.at, { year: false }) }}</p>
          </div>
          <p class="text-label">Von {{ m.banned!.by }}, nach einer Meldung ({{ m.banned!.reason }}). Sie kann sich nicht anmelden und ist für niemanden sichtbar.</p>
          <p class="text-label">Ihre Adresse <span class="font-medium break-all">{{ m.email }}</span> ist für neue Anmeldungen gesperrt.</p>
          <div class="mt-xs"><AppButton tone="secondary">Sperre aufheben</AppButton></div>
        </AppTile>

        <AppTile v-if="birthdayToday" flush class="flex items-center gap-sm px-md py-sm">
          <span class="text-accent"><OIcon name="cake" size="sm" /></span>
          <p class="flex-1 text-label text-ink">Heute ist ihr Geburtstag</p>
          <OPill tone="tertiary">Gratulieren</OPill>
        </AppTile>

        <div class="grid grid-cols-2 gap-sm">
          <AppTile
            v-for="f in facts.filter((x) => x.icon !== 'mail')"
            :key="f.label"
            tone="quiet"
            flush
            class="flex flex-col gap-xs px-md py-sm"
          >
            <p class="flex items-center gap-xs text-caption text-ink-muted"><OIcon :name="f.icon as any" size="xs" />{{ f.label }}</p>
            <p class="text-label font-medium text-ink">{{ f.value }}</p>
            <p v-if="f.sub" class="-mt-xs truncate text-caption text-ink-muted">{{ f.sub }}</p>
          </AppTile>
          <AppTile tone="quiet" flush class="col-span-2 flex flex-col gap-xs px-md py-sm">
            <p class="flex items-center gap-xs text-caption text-ink-muted"><OIcon name="mail" size="xs" />E-Mail · nur für die Orga</p>
            <p class="text-label font-medium break-all text-ink">{{ m.email }}</p>
          </AppTile>
        </div>

        <p class="mt-md mb-xs text-caption font-semibold text-ink-muted">Ihr Profil</p>
        <div :class="banned ? 'opacity-60' : ''">
          <ProfileBody layout="kacheln" v-bind="profile" />
        </div>

        <div v-if="!banned" class="mt-xl flex flex-col items-center gap-xs text-center">
          <AppButton tone="destructive" :block="false">{{ first }} sperren</AppButton>
          <p class="max-w-3/4 text-caption text-ink-faint">Konto gesperrt, Adresse für neue Anmeldungen blockiert. Lässt sich aufheben.</p>
        </div>
      </div>
    </template>

    <!-- ─────────────────────────── B · Abschnitte ──────────────────────────── -->
    <template v-else-if="v === 'B'">
      <ONav title="" back>
        <template #action><span class="flex size-(--size-touch) items-center justify-center text-ink"><OIcon name="more" /></span></template>
      </ONav>
      <header class="-mt-md flex flex-col items-center pb-md text-center">
        <span :class="banned ? 'opacity-50 grayscale' : ''"><OAvatar :member="m" size="xl" /></span>
        <h2 class="mt-sm font-serif text-title font-medium text-ink italic">{{ m.name }}</h2>
        <p class="text-label text-ink-muted tabular-nums">
          {{ meta }}<template v-if="isAdmin"> · <span class="font-semibold text-accent">Orga</span></template>
        </p>
        <p v-if="banned" class="mt-sm flex items-center gap-xs rounded-pill bg-error-soft px-md py-xs text-caption font-medium text-ink">
          <OIcon name="lock" size="xs" />Gesperrt seit {{ fmtDate(m.banned!.at, { year: false }) }}
        </p>
        <div class="mt-md flex gap-sm">
          <template v-if="!banned">
            <OPill tone="primary" icon="chat">Nachricht</OPill>
            <OPill icon="star">{{ isAdmin ? 'Orga-Rechte entziehen' : 'Zur Orga machen' }}</OPill>
          </template>
          <OPill v-else icon="unlock">Sperre aufheben</OPill>
        </div>
      </header>

      <div class="flex flex-col gap-lg">
        <p v-if="banned" class="text-label text-ink-muted">
          {{ m.banned!.by }} hat {{ first }} nach einer Meldung ({{ m.banned!.reason }}) gesperrt. Ihre Daten sind noch da;
          mit <span class="break-all text-ink">{{ m.email }}</span> kann sich niemand neu anmelden.
        </p>

        <OGroup label="Nur für die Orga">
          <ORow v-for="f in facts" :key="f.label" :chevron="false">
            <p class="text-label text-ink-muted">{{ f.label }}</p>
            <template #trail>
              <span class="min-w-0 text-right">
                <span class="block truncate text-label text-ink">{{ f.value }}</span>
                <span v-if="f.sub" class="block truncate text-caption text-ink-muted">{{ f.sub }}</span>
              </span>
            </template>
          </ORow>
        </OGroup>

        <div class="flex flex-col gap-sm" :class="banned ? 'opacity-60' : ''">
          <p class="text-caption font-semibold text-ink-muted">Profil</p>
          <ProfileBody layout="kacheln" v-bind="profile" />
        </div>

        <div v-if="!banned" class="mt-md flex flex-col items-center gap-xs text-center">
          <AppButton tone="destructive" :block="false">Sperren</AppButton>
          <p class="max-w-3/4 text-caption text-ink-faint">Sperrt ihr Konto und ihre Adresse. Du kannst es jederzeit aufheben.</p>
        </div>
      </div>
    </template>

    <!-- ──────────────────────────── C · Liste ──────────────────────────────── -->
    <template v-else>
      <ONav title="Mitglied" back />
      <div class="flex flex-col gap-lg">
        <OGroup>
          <ORow :chevron="false">
            <template #lead><span :class="banned ? 'opacity-50 grayscale' : ''"><OAvatar :member="m" size="lg" /></span></template>
            <p class="font-serif text-heading font-medium text-ink italic">{{ m.name }}</p>
            <template #sub>{{ meta }}</template>
          </ORow>
        </OGroup>

        <OGroup v-if="banned" label="Sperre" :note="`Mit ${m.email} kann sich niemand neu anmelden, solange die Sperre gilt.`">
          <ORow title="Gesperrt seit" :chevron="false">
            <template #lead><span class="text-error"><OIcon name="lock" /></span></template>
            <template #trail><span class="text-body text-ink-muted">{{ fmtDate(m.banned!.at, { short: true }) }}</span></template>
          </ORow>
          <ORow title="Von" :chevron="false">
            <template #lead><span class="text-ink-muted"><OIcon name="person" /></span></template>
            <template #trail><span class="text-body text-ink-muted">{{ m.banned!.by }}</span></template>
          </ORow>
          <ORow title="Anlass" :chevron="true">
            <template #lead><span class="text-ink-muted"><OIcon name="flag" /></span></template>
            <template #trail><span class="text-body text-ink-muted">Meldung</span></template>
          </ORow>
          <ORow title="Sperre aufheben" accent :chevron="false">
            <template #lead><span class="text-accent"><OIcon name="unlock" /></span></template>
          </ORow>
        </OGroup>

        <OGroup v-else label="Kontakt">
          <ORow title="Nachricht schreiben" accent>
            <template #lead><span class="text-accent"><OIcon name="chat" /></span></template>
          </ORow>
          <ORow v-if="birthdayToday" title="Zum Geburtstag gratulieren" accent>
            <template #lead><span class="text-accent"><OIcon name="cake" /></span></template>
          </ORow>
        </OGroup>

        <OGroup label="Konto" note="Geburtstag und E-Mail sieht nur die Orga.">
          <ORow
            v-for="f in facts"
            :key="f.label"
            :title="f.label"
            :sub="f.icon === 'mail' ? f.value : undefined"
            :chevron="f.icon === 'ticket' || f.icon === 'flag'"
          >
            <template #lead><span class="text-ink-muted"><OIcon :name="f.icon as any" /></span></template>
            <template v-if="f.icon !== 'mail'" #trail>
              <span class="min-w-0 truncate text-right text-body text-ink-muted">{{ f.icon === 'calendar' ? fmtDate(m.joined, { short: true }) : f.value }}</span>
            </template>
          </ORow>
        </OGroup>

        <OGroup v-if="!banned" label="Rolle" :note="isAdmin ? 'Es muss immer mindestens eine Orga geben.' : 'Als Orga sieht sie diesen Tab, aber keine Chats.'">
          <ORow :title="roleAction" :accent="!isAdmin" :danger="isAdmin" :chevron="false">
            <template #lead><span :class="isAdmin ? 'text-error' : 'text-accent'"><OIcon name="star" /></span></template>
          </ORow>
        </OGroup>

        <div class="flex flex-col gap-sm" :class="banned ? 'opacity-60' : ''">
          <p class="px-xs text-caption font-semibold text-ink-muted">Profil</p>
          <ProfileBody layout="kacheln" v-bind="profile" />
        </div>

        <OGroup v-if="!banned" note="Sperrt das Konto und die E-Mail-Adresse. Lässt sich jederzeit aufheben.">
          <div class="flex min-h-(--size-row-min) items-center justify-center text-body font-medium text-error">{{ first }} sperren</div>
        </OGroup>
      </div>
    </template>

    <!-- Fragen -->
    <template #overlay>
      <OAlert v-if="overlay === 'sperren'" :title="`${first} sperren?`">
        <template #lead>
          <span class="mx-auto flex size-(--size-avatar-lg) items-center justify-center rounded-pill bg-error-soft text-error"><OIcon name="lock" size="lg" /></span>
        </template>
        <p>Ihr Konto wird gesperrt: {{ first }} kann sich nicht mehr anmelden und verschwindet von der Karte und aus allen Inboxen. Ihre Daten bleiben erhalten.</p>
        <p>Ihre Adresse <span class="break-all text-ink">{{ m.email }}</span> wird für neue Anmeldungen blockiert.</p>
        <p class="text-ink-faint">Du kannst die Sperre jederzeit aufheben.</p>
        <template #actions>
          <AppButton tone="secondary" :block="false" class="flex-1">Abbrechen</AppButton>
          <AppButton tone="destructive" :block="false" class="flex-1">Sperren</AppButton>
        </template>
      </OAlert>

      <OAlert v-else-if="overlay === 'orga'" :title="`${first} zur Orga machen?`">
        <template #lead><span class="mx-auto"><OAvatar :member="m" size="lg" /></span></template>
        <p>{{ first }} bekommt den Orga-Tab und sieht alles, was du hier siehst: Mitglieder, Einladungen, Wochenenden und Meldungen.</p>
        <p>Chats bleiben auch für sie privat. Du kannst es jederzeit zurücknehmen.</p>
        <template #actions>
          <AppButton tone="secondary" :block="false" class="flex-1">Abbrechen</AppButton>
          <AppButton :block="false" class="flex-1">Zur Orga machen</AppButton>
        </template>
      </OAlert>

      <OAlert v-else-if="overlay === 'entziehen'" :title="`${first} die Orga-Rechte entziehen?`">
        <template #lead><span class="mx-auto"><OAvatar :member="m" size="lg" /></span></template>
        <p>{{ first }} bleibt Mitglied, nur der Orga-Tab verschwindet bei ihr. Was sie als Orga getan hat, bleibt im Protokoll.</p>
        <p v-if="lastOrga" class="text-error">Sie ist die letzte Orga. Mach erst jemand anderen zur Orga.</p>
        <template #actions>
          <AppButton tone="secondary" :block="false" class="flex-1">Abbrechen</AppButton>
          <AppButton tone="destructive" :block="false" class="flex-1">Entziehen</AppButton>
        </template>
      </OAlert>
    </template>
  </OScreen>
</template>
