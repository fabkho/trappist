<script setup lang="ts">
import { calendarDay, firstName, fmtDate, fmtRange } from '~/components/orga/format'
import { genreNames } from '~/copy/genres'
import type { AdminConnection } from '~/data/admin'
import { hasHandles, hasMore } from '~/data/more'
import { orga } from '~/copy/orga'
import { weekendLabel } from '~/copy/volumes'
import { useOrgaStore } from '~/stores/orga'
import { useSessionStore } from '~/stores/session'

// One member for the Orga (spec 4.6, #25; layout C, docs/design-sketches/orga,
// "Mitglied"): her head as in the profile (face, name in the serif, one mono line:
// age · city), for the host two quiet pills under it, "Nachricht" and (on her
// birthday) "Gratulieren"; what only the Orga sees (E-Mail, Mitglied seit,
// Einladung, Geburtstag, Rolle, Meldungen über sie) as a row group; who she is
// connected with („Verbunden mit“: accepted ones, since when, which Volumes they
// share; never a message); her weekends
// as another, where the Orga removes one and adds one of the active weekends
// (logged in the Protokoll; the host is at every weekend and has one line
// instead); her profile as the members see it (`ProfileBody`); and at the foot,
// plain in `error`, "… sperren" with its sentence under it.
// A banned member shows the ban group instead of the contact, with "Sperre
// aufheben". Never her chats, never her phone: the database gives neither.
definePageMeta({ layout: 'tabs' })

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

/**
 * „seit 12. Okt. · Volume 2 gemeinsam“, or the two weekends when there is none in common. A weekend
 * with a title of its own reads as that title („Weekend London“, owner's round r10).
 */
function connectionLine(c: AdminConnection): string {
  const since = fmtDate(c.since, { short: true, year: new Date(c.since).getFullYear() !== new Date().getFullYear() })
  const mine = (m.value?.weekends ?? []).map(weekendLabel)
  const list = (names: string[]) => names.join(' · ')
  const weekends = c.sharedWeekends.length
    ? orga.member.connections.shared(list(c.sharedWeekends))
    : mine.length && c.weekends.length
      ? orga.member.connections.cross(list(mine), list(c.weekends))
      : ''
  return orga.member.connections.line(since, weekends)
}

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
  if (conversation) await navigateTo(`/friends/${conversation}`)
}

function ban() {
  if (!m.value) return
  store.startBan({ memberId: m.value.id, name: displayName.value, email: m.value.email })
}
</script>

<template>
  <div data-testid="orgaMember.screen" :data-status="store.memberStatus">
    <OrgaScreen :title="orga.member.title" back-to="/orga/mitglieder" :back-label="orga.member.back" bar>
      <template v-if="m" #lead>
        <!-- Head: her face, her name in the serif, age · city in mono, the marks under it. -->
        <div class="flex items-center gap-md" :data-banned="m.banned || undefined">
          <span :class="m.banned ? 'opacity-50 grayscale' : ''">
            <MemberAvatar :member-id="m.id" :name="displayName" :photo="m.avatarUrl" size="xl" />
          </span>
          <div class="min-w-0 flex-1">
            <h1
              class="text-large-title break-words"
              :class="m.name ? 'book-title text-ink' : 'text-ink break-all'"
              data-testid="orgaMember.name"
            >
              {{ displayName }}
            </h1>
            <p v-if="m.job" class="mt-xxs text-subhead break-words text-ink-muted" data-testid="orgaMember.job">{{ m.job }}</p>
            <p v-if="meta" class="figures mt-xs text-meta text-ink-faint" data-testid="orgaMember.meta">{{ meta }}</p>
            <p v-if="m.isHost || m.role === 'admin' || m.hidden || m.banned" class="mt-sm flex flex-wrap gap-xs">
              <OrgaBadge v-if="m.isHost" tone="accent" data-testid="orgaMember.badgeHost">{{ orga.members.badges.host }}</OrgaBadge>
              <OrgaBadge v-else-if="m.role === 'admin'">{{ orga.members.badges.admin }}</OrgaBadge>
              <OrgaBadge v-if="m.hidden" data-testid="orgaMember.badgeHidden">{{ orga.members.badges.hidden }}</OrgaBadge>
              <OrgaBadge v-if="m.banned" tone="error" data-testid="orgaMember.badgeBanned">{{ orga.members.badges.banned }}</OrgaBadge>
            </p>
          </div>
        </div>

        <!-- Kontakt: the host only, two quiet pills side by side. -->
        <div v-if="canWrite" class="mt-md flex gap-sm">
          <UiButton
            tone="quiet"
            size="md"
            class="flex-1"
            :disabled="store.writeBusy !== null"
            :aria-busy="store.writeBusy !== null"
            data-testid="orgaMember.write"
            @click="write"
          >
            <UiIcon name="chat" :size="16" />{{ orga.member.writeShort }}
          </UiButton>
          <UiButton
            v-if="birthdayToday"
            tone="quiet"
            size="md"
            class="flex-1"
            :disabled="store.writeBusy !== null"
            :aria-busy="store.writeBusy !== null"
            :aria-label="orga.member.congratulate"
            data-testid="orgaMember.congratulate"
            @click="write"
          >
            <UiIcon name="cake" :size="16" />{{ orga.member.congratulateShort }}
          </UiButton>
        </div>
        <p v-if="store.writeError" class="mt-sm text-caption text-error" role="alert" data-testid="orgaMember.writeError">
          {{ store.writeError }}
        </p>
      </template>

      <OrgaState
        v-if="!m"
        :status="store.memberStatus"
        :error="store.memberError"
        testid="orgaMember"
        :rows="4"
        @retry="store.loadMember(id)"
      />

      <template v-else>
        <!-- Sperre -->
        <OrgaGroup v-if="m.banned" :label="orga.member.ban.heading" :note="orga.member.ban.note(m.email)" data-testid="orgaMember.ban">
          <OrgaRow :title="orga.member.ban.since">
            <template #lead><UiIcon name="lock" :size="18" /></template>
            <template #trail>
              <span class="shrink-0 text-body text-ink-muted" data-testid="orgaMember.bannedAt">{{ m.bannedAt ? fmtDate(m.bannedAt, { short: true }) : '' }}</span>
            </template>
          </OrgaRow>
          <OrgaRow v-if="m.bannedByName" :title="orga.member.ban.by">
            <template #lead><UiIcon name="person" :size="18" /></template>
            <template #trail><span class="min-w-0 truncate text-body text-ink-muted" data-testid="orgaMember.bannedBy">{{ m.bannedByName }}</span></template>
          </OrgaRow>
          <OrgaRow v-if="m.banReason" :title="orga.member.ban.reason" :sub="m.banReason" wrap data-testid="orgaMember.banReason">
            <template #lead><UiIcon name="flag" :size="18" /></template>
          </OrgaRow>
          <OrgaRow
            button
            tone="accent"
            :title="store.unbanBusy ? orga.member.ban.lifting : orga.member.ban.lift"
            :disabled="store.unbanBusy"
            :aria-busy="store.unbanBusy || undefined"
            data-testid="orgaMember.unban"
            @click="store.unban(m.id)"
          >
            <template #lead><UiIcon name="unlock" :size="24" /></template>
          </OrgaRow>
        </OrgaGroup>
        <p v-if="store.unbanError" class="-mt-md text-caption text-error" role="alert" data-testid="orgaMember.unbanError">
          {{ store.unbanError }}
        </p>

        <!-- Konto: what only the Orga sees -->
        <OrgaGroup :label="orga.member.account" :note="orga.member.privateNote" data-testid="orgaMember.account">
          <OrgaRow :title="orga.member.email" :sub="m.email" data-testid="orgaMember.email">
            <template #lead><UiIcon name="mail" :size="18" /></template>
          </OrgaRow>
          <OrgaRow :title="orga.member.joined">
            <template #lead><UiIcon name="calendar" :size="18" /></template>
            <template #trail>
              <span class="shrink-0 text-body text-ink-muted" data-testid="orgaMember.joined">{{ fmtDate(m.joinedAt, { short: true }) }}</span>
            </template>
          </OrgaRow>
          <OrgaRow :title="orga.member.invite" :sub="m.invite?.label ?? undefined">
            <template #lead><UiIcon name="ticket" :size="18" /></template>
            <template #trail>
              <span class="shrink-0 figures text-body text-ink-muted" data-testid="orgaMember.invite">{{ m.invite?.code ?? orga.member.noInvite }}</span>
            </template>
          </OrgaRow>
          <OrgaRow :title="orga.member.birthday">
            <template #lead><UiIcon name="cake" :size="18" /></template>
            <template #trail>
              <span class="shrink-0 text-body text-ink-muted" data-testid="orgaMember.birthday">
                {{ m.birthDate ? fmtDate(m.birthDate) : orga.member.noBirthday }}
              </span>
            </template>
          </OrgaRow>
          <OrgaRow :title="orga.member.role">
            <template #lead><UiIcon name="star" :size="18" /></template>
            <template #trail><span class="shrink-0 text-body text-ink-muted" data-testid="orgaMember.role">{{ role }}</span></template>
          </OrgaRow>
          <OrgaRow :to="m.reports > 0 ? `/orga/meldungen?mitglied=${m.id}` : undefined" :title="orga.member.reports" data-testid="orgaMember.reportsRow">
            <template #lead><UiIcon name="flag" :size="18" /></template>
            <template #trail>
              <span class="shrink-0 text-body text-ink-muted" data-testid="orgaMember.reports">{{ orga.member.reportsValue(m.reports, m.openReports) }}</span>
            </template>
          </OrgaRow>
        </OrgaGroup>

        <!-- Verbunden mit: her accepted connections, only for the Orga (never a message) -->
        <OrgaGroup
          :label="orga.member.connections.heading"
          :count="m.connections.length"
          :note="orga.member.connections.note"
          data-testid="orgaMember.connections"
        >
          <OrgaRow v-if="m.connections.length === 0" :title="orga.member.connections.none" muted data-testid="orgaMember.connectionsNone" />
          <OrgaRow
            v-for="c in m.connections"
            :key="c.id"
            :to="`/orga/mitglieder/${c.id}`"
            :title="c.name ?? orga.members.noName"
            :sub="connectionLine(c)"
            data-testid="orgaMember.connection"
            :data-member-id="c.id"
          >
            <template #lead>
              <MemberAvatar :member-id="c.id" :name="c.name ?? ''" :photo="c.avatarUrl" size="sm" />
            </template>
          </OrgaRow>
        </OrgaGroup>

        <!-- Wochenenden: hers, removable; add one of the active ones -->
        <OrgaGroup
          :label="orga.member.weekends.heading"
          :count="m.isHost ? undefined : m.weekends.length"
          :note="m.isHost ? undefined : orga.member.weekends.note"
          data-testid="orgaMember.weekends"
        >
          <OrgaRow v-if="m.isHost" :title="orga.member.weekends.host" data-testid="orgaMember.weekendsHost">
            <template #lead><UiIcon name="calendar" :size="18" /></template>
          </OrgaRow>
          <template v-else>
            <OrgaRow
              v-for="w in m.weekends"
              :key="w.id"
              :title="weekendLabel(w)"
              :sub="w.isActive ? fmtRange(w.startsOn, w.endsOn) : `${fmtRange(w.startsOn, w.endsOn)} · ${orga.member.weekends.retired}`"
              :muted="store.memberWeekendBusy === w.id"
              data-testid="orgaMember.weekend"
              :data-weekend="w.id"
            >
              <template #trail>
                <button
                  type="button"
                  class="-mr-sm flex h-(--size-touch) shrink-0 items-center rounded-pill px-sm text-caption font-medium text-error focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
                  :aria-label="orga.member.weekends.removeLabel(weekendLabel(w))"
                  :disabled="store.memberWeekendBusy !== null"
                  data-testid="orgaMember.weekendRemove"
                  @click="removeWeekend(w.id)"
                >
                  {{ orga.member.weekends.remove }}
                </button>
              </template>
            </OrgaRow>
            <OrgaRow v-if="m.weekends.length === 0 && !picking" :title="orga.member.weekends.none" muted data-testid="orgaMember.weekendsNone" />

            <template v-if="picking">
              <OrgaRow :title="orga.member.weekends.pick" muted data-testid="orgaMember.weekendPick" />
              <p v-if="store.weekendOptionsStatus === 'loading' && !store.weekendOptions.length" class="px-inset py-sm text-caption text-ink-muted">
                {{ orga.loading }}
              </p>
              <p
                v-else-if="store.weekendOptionsStatus === 'ready' && addable.length === 0"
                class="px-inset py-sm text-caption text-ink-muted"
                data-testid="orgaMember.weekendAllAdded"
              >
                {{ orga.member.weekends.allAdded }}
              </p>
              <OrgaRow
                v-for="w in addable"
                :key="w.id"
                button
                :title="weekendLabel(w)"
                :sub="fmtRange(w.startsOn, w.endsOn)"
                :disabled="store.memberWeekendBusy !== null"
                :aria-label="orga.member.weekends.addLabel(weekendLabel(w))"
                data-testid="orgaMember.weekendOption"
                :data-weekend="w.id"
                @click="addWeekend(w.id)"
              >
                <template #lead><UiIcon name="plus" :size="18" /></template>
              </OrgaRow>
              <OrgaRow button tone="accent" :title="orga.member.weekends.cancel" data-testid="orgaMember.weekendCancel" @click="picking = false" />
            </template>
            <OrgaRow v-else button tone="accent" :title="orga.member.weekends.add" data-testid="orgaMember.weekendAdd" @click="startPicking">
              <template #lead><UiIcon name="plus" :size="18" /></template>
            </OrgaRow>
          </template>
        </OrgaGroup>
        <p v-if="store.memberWeekendError" class="-mt-md text-caption text-error" role="alert" data-testid="orgaMember.weekendError">
          {{ store.memberWeekendError }}
        </p>

        <!-- Profil -->
        <section class="flex flex-col gap-sm" :class="m.banned ? 'opacity-60' : ''" data-testid="orgaMember.profile">
          <h2 class="eyebrow">{{ orga.member.profile }}</h2>
          <p v-if="missing" class="text-caption text-ink-muted" data-testid="orgaMember.missing">{{ missing }}</p>
          <ProfileBody v-if="profile && hasProfile" v-bind="profile" />
          <p v-else-if="!missing" class="text-caption text-ink-muted">{{ orga.member.emptyProfile }}</p>
        </section>

        <!-- Alone at the foot, plain in `error`, its sentence under it. -->
        <div v-if="!m.banned" class="mt-lg flex flex-col items-center gap-xs text-center">
          <UiButton tone="plain" size="md" class="text-error!" data-testid="orgaMember.banStart" @click="ban">
            {{ orga.member.ban.action(first) }}
          </UiButton>
          <p class="max-w-3/4 text-caption text-ink-muted">{{ orga.member.ban.hint }}</p>
        </div>
      </template>
    </OrgaScreen>

    <OrgaBanSheet />
  </div>
</template>
