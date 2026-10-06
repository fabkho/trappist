<script setup lang="ts">
import ContentIcon from '~/components/orga/content/ContentIcon.vue'
import { calendarDay, firstName, fmtDate, fmtRange } from '~/components/orga/core/format'
import { genreNames } from '~/copy/genres'
import { hasHandles, hasMore } from '~/data/more'
import { orga } from '~/copy/orga'
import { useOrgaStore } from '~/stores/orga'
import { useSessionStore } from '~/stores/session'

// One member for the Orga (spec 4.6, #25; Orga prototype C, "Mitglied"): her
// face, name, age and city; for the host "Nachricht schreiben" (and on her
// birthday "Zum Geburtstag gratulieren"); what only the Orga sees (E-Mail,
// Mitglied seit, Einladung, Geburtstag, Rolle, Meldungen über sie); her profile
// in the Kacheln (`ProfileBody`); and at the foot, alone in `error`, "… sperren".
// Her weekends stand in their own group above the profile: the Orga removes
// one there and adds one of the active weekends (logged in the Protokoll); the
// host is at every weekend and has one line instead.
// A banned member shows the ban instead of the contact, with "Sperre
// aufheben". Never her chats, never her phone: the database gives neither.
definePageMeta({ layout: 'tabs', pageTransition: { name: 'push', mode: 'out-in' } })

const store = useOrgaStore()
const session = useSessionStore()
const route = useRoute()

const id = computed(() => String(route.params.id))
watch(id, (next) => void store.loadMember(next), { immediate: true })

const m = computed(() => (store.member?.id === id.value ? store.member : null))
const displayName = computed(() => m.value?.name ?? m.value?.email ?? '')
const first = computed(() => firstName(m.value?.name) || displayName.value)
useHead(() => ({ title: m.value?.name ?? orga.member.title }))

const isSelf = computed(() => m.value?.id === session.user?.id)

const meta = computed(() => {
  const v = m.value
  if (!v) return ''
  if (!v.completed && v.role !== 'admin') return orga.member.incomplete
  return [v.age != null ? String(v.age) : null, v.city].filter(Boolean).join(' · ')
})

const birthdayToday = computed(() => {
  const b = m.value?.birthDate
  if (!b) return false
  const d = calendarDay(b)
  const now = new Date()
  return d.getDate() === now.getDate() && d.getMonth() === now.getMonth()
})

/** The host writes to any member she can see: complete, not banned, not herself. */
const canWrite = computed(() => store.isHost && !!m.value && m.value.completed && !m.value.banned && !isSelf.value)

const role = computed(() => {
  const v = m.value
  if (!v) return ''
  return v.isHost ? orga.member.roles.host : orga.member.roles[v.role]
})

const missing = computed(() => {
  const v = m.value
  if (!v || v.completed || v.missing.length === 0) return null
  return orga.member.missing(v.missing.map((k) => orga.member.missingKeys[k] ?? k))
})

// ------------------------------------------------------------ her weekends

const picking = ref(false)
watch(id, () => {
  picking.value = false
})

/** The active weekends she is not linked to yet, as the Orga may add them. */
const addable = computed(() => {
  const mine = new Set(m.value?.weekends.map((w) => w.id) ?? [])
  return store.weekendOptions.filter((w) => !mine.has(w.id))
})

function startPicking() {
  picking.value = true
  store.memberWeekendError = null
  void store.loadWeekendOptions()
}

async function addWeekend(weekendId: string) {
  if (!m.value) return
  if (await store.changeMemberWeekend(m.value.id, weekendId, true)) picking.value = false
}

async function removeWeekend(weekendId: string) {
  if (!m.value) return
  await store.changeMemberWeekend(m.value.id, weekendId, false)
}

const profile = computed(() => {
  const v = m.value
  if (!v) return null
  return {
    // Her weekends have their own group above (with add and remove).
    weekends: [],
    host: false,
    genres: genreNames(v.genres, v.genreOther),
    hate: v.hateBooks,
    top: v.topBooks,
    about: v.bio,
    more: v.more,
    handles: v.handles,
  }
})
const hasProfile = computed(() => {
  const p = profile.value
  return !!p && (p.genres.length > 0 || p.hate.length > 0 || p.top.length > 0 || !!p.about || hasMore(p.more) || hasHandles(p.handles))
})

async function write() {
  if (!m.value) return
  const conversation = await store.conversationFor(m.value.id)
  if (conversation) await navigateTo(`/inbox/${conversation}`)
}

function ban() {
  if (!m.value) return
  store.startBan({ memberId: m.value.id, name: displayName.value, email: m.value.email })
}
</script>

<template>
  <div data-testid="orgaMember.screen" :data-status="store.memberStatus">
    <ShellNavBar :title="orga.member.title" back-to="/orga/mitglieder" :back-label="orga.member.back" />

    <OrgaCoreState
      v-if="!m"
      :status="store.memberStatus"
      :error="store.memberError"
      testid="orgaMember"
      :rows="4"
      @retry="store.loadMember(id)"
    />

    <div v-else class="flex flex-col gap-lg" :data-banned="m.banned || undefined">
      <!-- Head -->
      <AppCard class="flex items-center gap-md">
        <span :class="m.banned ? 'opacity-50 grayscale' : ''">
          <AppAvatar :member-id="m.id" :name="displayName" :city="m.city ?? undefined" :photo="m.avatarUrl ?? undefined" size="lg" />
        </span>
        <div class="min-w-0 flex-1">
          <h2
            class="truncate"
            :class="m.name ? 'font-serif text-heading font-medium text-ink italic' : 'text-body text-ink break-all'"
            data-testid="orgaMember.name"
          >
            {{ displayName }}
          </h2>
          <p v-if="meta" class="text-caption text-ink-muted" data-testid="orgaMember.meta">{{ meta }}</p>
          <p class="mt-xs flex flex-wrap gap-xs">
            <OrgaCoreBadge v-if="m.isHost" tone="accent" data-testid="orgaMember.badgeHost">{{ orga.members.badges.host }}</OrgaCoreBadge>
            <OrgaCoreBadge v-else-if="m.role === 'admin'">{{ orga.members.badges.admin }}</OrgaCoreBadge>
            <OrgaCoreBadge v-if="m.hidden" data-testid="orgaMember.badgeHidden">{{ orga.members.badges.hidden }}</OrgaCoreBadge>
            <OrgaCoreBadge v-if="m.banned" tone="error" data-testid="orgaMember.badgeBanned">{{ orga.members.badges.banned }}</OrgaCoreBadge>
          </p>
        </div>
      </AppCard>

      <!-- Sperre -->
      <OrgaCoreGroup v-if="m.banned" :label="orga.member.ban.heading" :note="orga.member.ban.note(m.email)" data-testid="orgaMember.ban">
        <OrgaCoreRow :title="orga.member.ban.since">
          <template #lead><span class="text-error"><OrgaCoreIcon name="lock" /></span></template>
          <template #trail>
            <span class="shrink-0 text-body text-ink-muted" data-testid="orgaMember.bannedAt">{{ m.bannedAt ? fmtDate(m.bannedAt, { short: true }) : '' }}</span>
          </template>
        </OrgaCoreRow>
        <OrgaCoreRow v-if="m.bannedByName" :title="orga.member.ban.by">
          <template #lead><OrgaCoreIcon name="person" /></template>
          <template #trail><span class="min-w-0 truncate text-body text-ink-muted" data-testid="orgaMember.bannedBy">{{ m.bannedByName }}</span></template>
        </OrgaCoreRow>
        <OrgaCoreRow v-if="m.banReason" :title="orga.member.ban.reason" :sub="m.banReason" data-testid="orgaMember.banReason">
          <template #lead><OrgaCoreIcon name="flag" /></template>
        </OrgaCoreRow>
        <OrgaCoreRow
          button
          accent
          :title="store.unbanBusy ? orga.member.ban.lifting : orga.member.ban.lift"
          :disabled="store.unbanBusy"
          :aria-busy="store.unbanBusy || undefined"
          data-testid="orgaMember.unban"
          @click="store.unban(m.id)"
        >
          <template #lead><OrgaCoreIcon name="unlock" /></template>
        </OrgaCoreRow>
      </OrgaCoreGroup>
      <p v-if="store.unbanError" class="-mt-md px-xs text-caption text-error" role="alert" data-testid="orgaMember.unbanError">
        {{ store.unbanError }}
      </p>

      <!-- Kontakt: the host only -->
      <OrgaCoreGroup v-if="canWrite" :label="orga.member.contact">
        <OrgaCoreRow
          button
          accent
          :title="orga.member.write"
          :disabled="store.writeBusy !== null"
          data-testid="orgaMember.write"
          @click="write"
        >
          <template #lead><OrgaCoreIcon name="chat" /></template>
        </OrgaCoreRow>
        <OrgaCoreRow
          v-if="birthdayToday"
          button
          accent
          :title="orga.member.congratulate"
          :disabled="store.writeBusy !== null"
          data-testid="orgaMember.congratulate"
          @click="write"
        >
          <template #lead><OrgaCoreIcon name="cake" /></template>
        </OrgaCoreRow>
      </OrgaCoreGroup>
      <p v-if="store.writeError" class="-mt-md px-xs text-caption text-error" role="alert" data-testid="orgaMember.writeError">
        {{ store.writeError }}
      </p>

      <!-- Konto: what only the Orga sees -->
      <OrgaCoreGroup :label="orga.member.account" :note="orga.member.privateNote" data-testid="orgaMember.account">
        <OrgaCoreRow :title="orga.member.email" :sub="m.email" data-testid="orgaMember.email">
          <template #lead><OrgaCoreIcon name="mail" /></template>
        </OrgaCoreRow>
        <OrgaCoreRow :title="orga.member.joined">
          <template #lead><OrgaCoreIcon name="calendar" /></template>
          <template #trail>
            <span class="shrink-0 text-body text-ink-muted" data-testid="orgaMember.joined">{{ fmtDate(m.joinedAt, { short: true }) }}</span>
          </template>
        </OrgaCoreRow>
        <OrgaCoreRow :title="orga.member.invite" :sub="m.invite?.label ?? undefined">
          <template #lead><OrgaCoreIcon name="ticket" /></template>
          <template #trail>
            <span class="shrink-0 text-body text-ink-muted" data-testid="orgaMember.invite">{{ m.invite?.code ?? orga.member.noInvite }}</span>
          </template>
        </OrgaCoreRow>
        <OrgaCoreRow :title="orga.member.birthday">
          <template #lead><OrgaCoreIcon name="cake" /></template>
          <template #trail>
            <span class="shrink-0 text-body text-ink-muted" data-testid="orgaMember.birthday">
              {{ m.birthDate ? fmtDate(m.birthDate) : orga.member.noBirthday }}
            </span>
          </template>
        </OrgaCoreRow>
        <OrgaCoreRow :title="orga.member.role">
          <template #lead><OrgaCoreIcon name="star" /></template>
          <template #trail><span class="shrink-0 text-body text-ink-muted" data-testid="orgaMember.role">{{ role }}</span></template>
        </OrgaCoreRow>
        <OrgaCoreRow :to="m.reports > 0 ? `/orga/meldungen?mitglied=${m.id}` : undefined" :title="orga.member.reports" data-testid="orgaMember.reportsRow">
          <template #lead><OrgaCoreIcon name="flag" /></template>
          <template #trail>
            <span class="shrink-0 text-body text-ink-muted" data-testid="orgaMember.reports">{{ orga.member.reportsValue(m.reports, m.openReports) }}</span>
          </template>
        </OrgaCoreRow>
      </OrgaCoreGroup>

      <!-- Wochenenden: hers, removable; add one of the active ones -->
      <OrgaCoreGroup
        :label="orga.member.weekends.heading"
        :count="m.isHost ? undefined : m.weekends.length"
        :note="m.isHost ? undefined : orga.member.weekends.note"
        data-testid="orgaMember.weekends"
      >
        <OrgaCoreRow v-if="m.isHost" :title="orga.member.weekends.host" data-testid="orgaMember.weekendsHost">
          <template #lead><OrgaCoreIcon name="calendar" /></template>
        </OrgaCoreRow>
        <template v-else>
          <OrgaCoreRow
            v-for="w in m.weekends"
            :key="w.id"
            :title="w.title"
            :sub="w.isActive ? fmtRange(w.startsOn, w.endsOn) : `${fmtRange(w.startsOn, w.endsOn)} · ${orga.member.weekends.retired}`"
            :muted="store.memberWeekendBusy === w.id"
            data-testid="orgaMember.weekend"
            :data-weekend="w.id"
          >
            <template #lead><OrgaCoreIcon name="calendar" /></template>
            <template #trail>
              <button
                type="button"
                class="-mr-sm flex h-(--size-touch) shrink-0 items-center rounded-pill px-sm text-label font-medium text-error focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
                :aria-label="orga.member.weekends.removeLabel(w.title)"
                :disabled="store.memberWeekendBusy !== null"
                data-testid="orgaMember.weekendRemove"
                @click="removeWeekend(w.id)"
              >
                {{ orga.member.weekends.remove }}
              </button>
            </template>
          </OrgaCoreRow>
          <OrgaCoreRow v-if="m.weekends.length === 0 && !picking" :title="orga.member.weekends.none" muted data-testid="orgaMember.weekendsNone">
            <template #lead><OrgaCoreIcon name="calendar" /></template>
          </OrgaCoreRow>

          <template v-if="picking">
            <OrgaCoreRow :title="orga.member.weekends.pick" muted data-testid="orgaMember.weekendPick" />
            <p v-if="store.weekendOptionsStatus === 'loading' && !store.weekendOptions.length" class="px-card py-sm text-caption text-ink-muted">
              {{ orga.loading }}
            </p>
            <p
              v-else-if="store.weekendOptionsStatus === 'ready' && addable.length === 0"
              class="px-card py-sm text-caption text-ink-muted"
              data-testid="orgaMember.weekendAllAdded"
            >
              {{ orga.member.weekends.allAdded }}
            </p>
            <OrgaCoreRow
              v-for="w in addable"
              :key="w.id"
              button
              :title="w.title"
              :sub="fmtRange(w.startsOn, w.endsOn)"
              :disabled="store.memberWeekendBusy !== null"
              :aria-label="orga.member.weekends.addLabel(w.title)"
              data-testid="orgaMember.weekendOption"
              :data-weekend="w.id"
              @click="addWeekend(w.id)"
            >
              <template #lead><span class="text-accent"><ContentIcon name="plus" /></span></template>
            </OrgaCoreRow>
            <OrgaCoreRow button accent :title="orga.member.weekends.cancel" data-testid="orgaMember.weekendCancel" @click="picking = false" />
          </template>
          <OrgaCoreRow v-else button accent :title="orga.member.weekends.add" data-testid="orgaMember.weekendAdd" @click="startPicking">
            <template #lead><ContentIcon name="plus" /></template>
          </OrgaCoreRow>
        </template>
      </OrgaCoreGroup>
      <p v-if="store.memberWeekendError" class="-mt-md px-xs text-caption text-error" role="alert" data-testid="orgaMember.weekendError">
        {{ store.memberWeekendError }}
      </p>

      <!-- Profil -->
      <section class="flex flex-col gap-sm" :class="m.banned ? 'opacity-60' : ''" data-testid="orgaMember.profile">
        <SectionLabel class="px-xs">{{ orga.member.profile }}</SectionLabel>
        <p v-if="missing" class="px-xs text-caption text-ink-muted" data-testid="orgaMember.missing">{{ missing }}</p>
        <ProfileBody v-if="profile && hasProfile" layout="kacheln" v-bind="profile" />
        <p v-else-if="!missing" class="px-xs text-caption text-ink-muted">{{ orga.member.emptyProfile }}</p>
      </section>

      <!-- Alone at the foot, in `error` (docs/DESIGN.md §6). -->
      <div v-if="!m.banned" class="mt-lg flex flex-col items-center gap-xs text-center">
        <AppButton tone="destructive" data-testid="orgaMember.banStart" @click="ban">
          {{ orga.member.ban.action(first) }}
        </AppButton>
        <p class="max-w-3/4 text-caption text-ink-faint">{{ orga.member.ban.hint }}</p>
      </div>
    </div>

    <OrgaCoreBanSheet />
  </div>
</template>
