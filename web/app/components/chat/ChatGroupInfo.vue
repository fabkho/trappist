<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from 'vue'
import { buddyRead as buddyCopy } from '~/copy/buddyRead'
import { groups as copy } from '~/copy/groups'
import { communities as communityCopy } from '~/copy/communities'
import { GROUP_TITLE_MAX, hasActions, memberActions, pickableMembers, roomLeft, titleValid, type Pickable } from '~/data/groupManage'
import { createGroups, type GroupMember } from '~/data/groups'
import type { ChapterPlan } from '#layers/chat/app/types/adapter'
import type { BookDraftBook } from '~/data/bookMoment'
import { useBuddyReadStore } from '~/stores/buddyRead'
import { useChatStore } from '~/stores/chat'
import { useCommunitiesStore } from '~/stores/communities'

// The group's info sheet (docs/plans/groups.md, § UI, g3), read-only in this package: the picture and name, the call's
// book for a group that came from one, one row per member (face, name, „Admin“, „Du“; a tap opens her member sheet where
// block and report are as everywhere), the footnote about who may do what, and „Gruppe verlassen“ behind a question.
// Admins also manage it (G4): „Name ändern“, „Mitglieder hinzufügen“ (everyone she may add, `GroupMemberPicker`), and a ⋯ on a
// member's row with „Zum Admin machen“ / „Als Admin entfernen“ / „Aus der Gruppe entfernen“ (D5: several admins are normal, the
// last one stays: `memberActions`). A member sees none of it. Opened from the chat's top bar and from the face of a row in
// Friends, so it reads the group itself (`store.loadGroup`: the cache first, the database quietly after).
const props = defineProps<{ conversationId: string }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ left: [] }>()

const store = useChatStore()
const buddy = useBuddyReadStore()
const route = useRoute()
const router = useRouter()

const info = computed(() => store.groupOf(props.conversationId))
const loadFailed = ref<string | null>(null)
const actionError = ref<string | null>(null)

/** A public group is a community: its own words, description, notify switch and no buddy reads (docs/plans/chat-list-and-communities.md, C2). */
const isCommunity = computed(() => info.value?.visibility === 'public')
const infoTitle = computed(() => (isCommunity.value ? communityCopy.info.title : copy.info.title))
const meta = computed(() =>
  info.value ? copy.head.meta(info.value.memberCount, info.value.book !== null, info.value.visibility ?? 'private') : '',
)
const leaveLabel = computed(() => (isCommunity.value ? communityCopy.info.leave : copy.info.leave))
const leaveAsk = computed(() => (isCommunity.value ? communityCopy.info.leaveAsk : copy.info.leaveAsk))
const footnote = computed(() => (isCommunity.value ? communityCopy.info.footnote : copy.info.footnote))
const addFull = computed(() => (isCommunity.value ? communityCopy.info.addSheet.full : copy.info.addSheet.full))
const addNone = computed(() => (isCommunity.value ? communityCopy.info.addSheet.none : copy.info.addSheet.none))

/** A community's info shows only a short roster preview; „Alle N Mitglieder“ unfolds the rest without pushing settings down. */
const rosterOpen = ref(false)
const shownMembers = computed(() =>
  isCommunity.value && !rosterOpen.value ? (info.value?.members ?? []).slice(0, 3) : (info.value?.members ?? []),
)
const allMembersLabel = computed(() =>
  rosterOpen.value ? communityCopy.info.fewerMembers : communityCopy.info.allMembers(info.value?.memberCount ?? 0),
)

/** Her own notifications opt-in (a community only): optimistic, put back with the refusal sentence when the database says no. */
const notify = ref(true)
const notifyBusy = ref(false)
watch(
  () => [open.value, info.value?.notify, info.value?.conversationId] as const,
  ([isOpen, value]) => {
    if (isOpen) notify.value = value ?? true
  },
  { immediate: true },
)
async function toggleNotify() {
  if (notifyBusy.value || !isCommunity.value) return
  const before = notify.value
  const next = !before
  notifyBusy.value = true
  actionError.value = null
  notify.value = next
  const error = await useCommunitiesStore().setNotify(props.conversationId, next)
  notifyBusy.value = false
  if (error) {
    notify.value = before
    actionError.value = error
  }
}

watch(
  open,
  async (isOpen) => {
    if (!isOpen) return
    loadFailed.value = null
    actionError.value = null
    const error = await store.loadGroup(props.conversationId)
    // A community has no buddy reads: skip the list read (the database refuses them anyway).
    if (info.value?.visibility !== 'public') void buddy.loadList(props.conversationId)
    // What was cached stays on screen; only an empty sheet has to say it failed.
    if (error && !info.value) loadFailed.value = error
  },
  { immediate: true },
)

const confirming = ref(false)
const leaving = ref(false)
const leaveError = ref<string | null>(null)

function ask() {
  leaveError.value = null
  confirming.value = true
}

async function leave() {
  if (leaving.value) return
  leaving.value = true
  leaveError.value = null
  const error = await store.leaveGroup(props.conversationId)
  leaving.value = false
  if (error) {
    leaveError.value = error
    return
  }
  confirming.value = false
  open.value = false
  emit('left')
}

// ------------------------------------------------------------------ buddy reads (G12)

/** The group's reads in three groups: the active ones, „Abgeschlossen“, „Frühere Buddy-Reads“ (archived). */
const reads = computed(() => buddy.lists[props.conversationId] ?? [])
const activeReads = computed(() => reads.value.filter((r) => r.status === 'active'))
const finishedReads = computed(() => reads.value.filter((r) => r.status === 'finished'))
const archivedReads = computed(() => reads.value.filter((r) => r.status === 'archived'))
/** At most three at once (the database says so too). */
const buddyFull = computed(() => activeReads.value.length >= 3)

function openRead(readId: string) {
  open.value = false
  void navigateTo(`/friends/${props.conversationId}/lesen/${readId}`)
}
const summaryLine = (read: { readThroughTitle: string | null; unread: number }) =>
  [read.readThroughTitle ? buddyCopy.pill.through(read.readThroughTitle) : buddyCopy.pill.notStarted, read.unread > 0 ? buddyCopy.news(read.unread) : null].filter(Boolean).join(' · ')

const newOpen = ref(false)
const newBusy = ref(false)
const newError = ref<string | null>(null)
function askNew() {
  newError.value = null
  newOpen.value = true
}
/** „Starten“: the read is made, then divided when she gave a number; either way she lands on its screen. */
async function startRead(plan: ChapterPlan | null, book: BookDraftBook | null) {
  if (newBusy.value || !book) return
  newBusy.value = true
  newError.value = null
  const made = await buddy.start(props.conversationId, book, newClientId)
  if (made.error !== null) {
    newError.value = made.error
    newBusy.value = false
    return
  }
  // The same try again (a lost answer) finds the same read; the next sheet opening makes a new one.
  newClientId = newId()
  await buddy.load(made.id, { force: true })
  if (plan) newError.value = await buddy.divide(made.id, plan)
  newBusy.value = false
  newOpen.value = false
  open.value = false
  void navigateTo(`/friends/${props.conversationId}/lesen/${made.id}`)
}
const newId = () => globalThis.crypto.randomUUID()
let newClientId = newId()

// ------------------------------------------------------------------ management (admins)

const me = computed(() => store.me)
const actionsOf = (member: GroupMember) => (info.value ? memberActions(info.value, member, me.value) : { makeAdmin: false, removeAdmin: false, remove: false })

/** The ⋯ menu of one member's row. */
const menuFor = ref<GroupMember | null>(null)
const menuOpen = computed({
  get: () => menuFor.value !== null,
  set: (value: boolean) => !value && (menuFor.value = null),
})
const menuKept = ref<GroupMember | null>(null)
watch(menuFor, (next) => next && (menuKept.value = next))
const menuActions = computed(() => (menuKept.value ? actionsOf(menuKept.value) : null))

async function setAdmin(admin: boolean) {
  const member = menuFor.value
  if (!member) return
  menuFor.value = null
  actionError.value = await store.setGroupAdmin(props.conversationId, member.id, admin)
}

const removing = ref<GroupMember | null>(null)
const removeOpen = computed({
  get: () => removing.value !== null,
  set: (value: boolean) => !value && !removeBusy.value && (removing.value = null),
})
const removeKept = ref<GroupMember | null>(null)
watch(removing, (next) => next && (removeKept.value = next))
const removeBusy = ref(false)
const removeError = ref<string | null>(null)

function askRemove() {
  removeError.value = null
  removing.value = menuFor.value
  menuFor.value = null
}

async function remove() {
  const member = removing.value
  if (!member || removeBusy.value) return
  removeBusy.value = true
  removeError.value = await store.removeGroupMember(props.conversationId, member.id)
  removeBusy.value = false
  if (!removeError.value) removing.value = null
}

/** The picture (admins): „Gruppenbild“ → a file, the crop, then the upload; „Bild entfernen“ for one that is set. */
const photoChoose = useTemplateRef<{ choose: () => void }>('photoChoose')
const photoBusy = ref(false)

async function sendPhoto(photo: Blob) {
  if (photoBusy.value) return
  photoBusy.value = true
  actionError.value = await store.setGroupPhoto(props.conversationId, photo)
  photoBusy.value = false
}

async function removePhoto() {
  if (photoBusy.value) return
  photoBusy.value = true
  actionError.value = await store.removeGroupPhoto(props.conversationId)
  photoBusy.value = false
}

/** „Name ändern“. */
const renameOpen = ref(false)
const renameTitle = ref('')
const renameBusy = ref(false)
const renameError = ref<string | null>(null)

function askRename() {
  renameTitle.value = info.value?.name ?? ''
  renameError.value = null
  renameOpen.value = true
}

async function saveRename() {
  if (renameBusy.value || !titleValid(renameTitle.value)) return
  renameBusy.value = true
  renameError.value = await store.renameGroup(props.conversationId, renameTitle.value.trim())
  renameBusy.value = false
  if (!renameError.value) renameOpen.value = false
}

/** „Mitglieder hinzufügen“: everyone she may add who is not in the group yet (`addable_members`). */
const addOpen = ref(false)
const addPicked = ref<string[]>([])
const addBusy = ref(false)
const addError = ref<string | null>(null)
const addable = ref<Pickable[]>([])
const addLoading = ref(false)
const addLoadError = ref<string | null>(null)
let addSeq = 0
const room = computed(() => (info.value ? roomLeft(info.value.memberCount, info.value.visibility) : 0))
const addOptions = computed(() => pickableMembers(addable.value, new Set((info.value?.members ?? []).map((m) => m.id))))

/** Reads everyone she may add; the sheet shows loading/error/retry around it. */
async function loadAdd() {
  const seq = ++addSeq
  addLoading.value = true
  addLoadError.value = null
  const client = useBackend()
  if (!client) {
    if (seq !== addSeq) return
    addable.value = []
    addLoadError.value = copy.info.addSheet.loadFailed
    addLoading.value = false
    return
  }
  const result = await createGroups(client).addableMembers()
  if (seq !== addSeq) return
  addLoading.value = false
  if (result.error !== null) {
    addable.value = []
    addLoadError.value = result.error
    return
  }
  addable.value = result.data
}

async function askAdd() {
  addPicked.value = []
  addError.value = null
  addOpen.value = true
  void loadAdd()
}

async function saveAdd() {
  if (addBusy.value || !addPicked.value.length) return
  addBusy.value = true
  addError.value = await store.addGroupMembers(props.conversationId, addPicked.value)
  addBusy.value = false
  if (!addError.value) addOpen.value = false
}

/** A tap on a member opens her member sheet (`?mitglied=`), as everywhere. */
function openMember(id: string) {
  open.value = false
  void router.replace({ query: { ...route.query, mitglied: id } })
}
</script>

<template>
  <UiSheet v-model:open="open" :title="infoTitle" testid="group.info" :cancel="false" :action="copy.info.close" @action="open = false">
    <div v-if="info" class="flex flex-col gap-lg pb-lg" data-testid="group.infoBody">
      <div class="flex flex-col items-center gap-sm text-center">
        <!-- An admin taps the picture to change it (the same flow as the „Gruppenbild“ row); a member's is not a button. -->
        <button
          v-if="info.canManage"
          type="button"
          class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-pill"
          :disabled="photoBusy"
          :aria-label="copy.info.photo.tap"
          data-testid="group.picture"
          @click="photoChoose?.choose()"
        >
          <InboxGroupFace
            size="head"
            :title="info.name"
            :photo-url="info.photoUrl"
            :cover="info.book?.cover ?? null"
            :faces="info.members.filter((m) => m.id !== store.me).slice(0, 2)"
          />
        </button>
        <template v-else>
          <InboxGroupFace
            size="head"
            :title="info.name"
            :photo-url="info.photoUrl"
            :cover="info.book?.cover ?? null"
            :faces="info.members.filter((m) => m.id !== store.me).slice(0, 2)"
          />
        </template>
        <h2 class="book-title text-title" data-testid="group.title">{{ info.name }}</h2>
        <p v-if="isCommunity && info.description" class="text-caption text-ink-muted" data-testid="group.description">{{ info.description }}</p>
        <p class="figures flex items-center gap-xxs text-meta text-ink-faint" data-testid="group.meta">
          <span
            v-if="isCommunity"
            class="inline-flex items-center"
            role="img"
            :aria-label="communityCopy.marks.public"
            data-testid="group.publicMark"
          >
            <UiIcon name="globe" :size="13" aria-hidden="true" />
          </span>
          {{ meta }}
        </p>
      </div>

      <UiRowGroup v-if="info.book">
        <UiRow :label="copy.info.book" :value="info.book.title" data-testid="group.book" />
      </UiRowGroup>

      <!-- Buddy reads (G12): the group's reads, and for admins „Neuer Buddy-Read“ (D21). -->
      <section v-if="!isCommunity && (reads.length || info.canManage)" data-testid="group.buddy">
        <h3 class="eyebrow pb-xs">{{ buddyCopy.info.heading }}</h3>
        <UiRowGroup>
          <UiRow
            v-for="read in activeReads"
            :key="read.id"
            as="button"
            chevron
            :label="read.book.title"
            data-testid="group.buddyRow"
            :data-read-id="read.id"
            :aria-label="buddyCopy.info.row(read.book.title, read.unread)"
            @click="openRead(read.id)"
          >
            <span class="figures text-caption">{{ summaryLine(read) }}</span>
          </UiRow>
          <UiRow v-if="info.canManage && !buddyFull" as="button" icon="plus" :label="buddyCopy.info.new" data-testid="group.buddyNew" @click="askNew" />
        </UiRowGroup>
        <p v-if="info.canManage && buddyFull" class="pt-xs text-caption text-ink-faint" data-testid="group.buddyFull">{{ buddyCopy.info.full }}</p>
      </section>
      <section v-if="!isCommunity && finishedReads.length" data-testid="group.buddyFinished">
        <h3 class="eyebrow pb-xs">{{ buddyCopy.info.finished }}</h3>
        <UiRowGroup>
          <UiRow v-for="read in finishedReads" :key="read.id" as="button" chevron :label="read.book.title" data-testid="group.buddyRow" :data-read-id="read.id" @click="openRead(read.id)" />
        </UiRowGroup>
      </section>
      <section v-if="!isCommunity && archivedReads.length" data-testid="group.buddyArchived">
        <h3 class="eyebrow pb-xs">{{ buddyCopy.info.earlier }}</h3>
        <UiRowGroup>
          <UiRow v-for="read in archivedReads" :key="read.id" as="button" chevron :label="read.book.title" data-testid="group.buddyRow" :data-read-id="read.id" @click="openRead(read.id)" />
        </UiRowGroup>
      </section>

      <UiRowGroup v-if="info.canManage">
        <UiRow
          as="button"
          :label="copy.info.photo.row"
          :value="info.photoUrl ? copy.info.photo.change : copy.info.photo.choose"
          chevron
          :disabled="photoBusy"
          data-testid="group.photo"
          @click="photoChoose?.choose()"
        />
        <UiRow v-if="info.photoUrl" as="button" tone="danger" :label="copy.info.photo.remove" :disabled="photoBusy" data-testid="group.photoRemove" @click="removePhoto" />
        <UiRow as="button" :label="copy.info.rename" :value="info.name" chevron data-testid="group.rename" @click="askRename" />
      </UiRowGroup>

      <ErrorBanner v-if="actionError" data-testid="group.actionError">{{ actionError }}</ErrorBanner>

      <section>
        <h3 class="eyebrow pb-xs" data-testid="group.membersHeading">{{ copy.info.members(info.memberCount) }}</h3>
        <UiRowGroup>
          <template v-for="member in shownMembers" :key="member.id">
            <UiRow v-if="member.id === store.me && !hasActions(actionsOf(member))" :label="member.name" data-testid="group.member" :data-member-id="member.id">
              <template #lead><MemberAvatar :member-id="member.id" :name="member.name" :photo="member.avatarUrl" size="sm" /></template>
              <span class="figures text-caption">{{ member.role === 'admin' ? `${copy.info.admin} · ` : '' }}{{ copy.info.you }}</span>
            </UiRow>
            <!-- An admin's view of another member, or of herself while another admin stays: the face opens the member sheet (not hers), the ⋯ the entries. -->
            <UiRow v-else-if="hasActions(actionsOf(member))" :label="member.name" data-testid="group.member" :data-member-id="member.id">
              <template #lead>
                <MemberAvatar v-if="member.id === store.me" :member-id="member.id" :name="member.name" :photo="member.avatarUrl" size="sm" />
                <button v-else type="button" class="rounded-pill" data-testid="group.memberOpen" @click="openMember(member.id)">
                  <MemberAvatar :member-id="member.id" :name="member.name" :photo="member.avatarUrl" size="sm" />
                  <span class="sr-only">{{ member.name }}{{ copy.info.openHint }}</span>
                </button>
              </template>
              <span v-if="member.role === 'admin' || member.id === store.me" class="figures text-caption">{{ member.role === 'admin' ? copy.info.admin : '' }}{{ member.role === 'admin' && member.id === store.me ? ' · ' : '' }}{{ member.id === store.me ? copy.info.you : '' }}</span>
              <template #trailing>
                <button
                  type="button"
                  class="-mr-sm flex size-(--size-touch) shrink-0 items-center justify-center rounded-pill text-ink-muted"
                  :aria-label="copy.info.more(member.name)"
                  data-testid="group.memberMenu"
                  :data-member-id="member.id"
                  @click="menuFor = member"
                >
                  <UiIcon name="more" :size="20" />
                </button>
              </template>
            </UiRow>
            <UiRow v-else as="button" :label="member.name" data-testid="group.member" :data-member-id="member.id" @click="openMember(member.id)">
              <template #lead><MemberAvatar :member-id="member.id" :name="member.name" :photo="member.avatarUrl" size="sm" /></template>
              <span v-if="member.role === 'admin'" class="figures text-caption">{{ copy.info.admin }}</span>
              <span class="sr-only">{{ copy.info.openHint }}</span>
            </UiRow>
          </template>
          <UiRow
            v-if="isCommunity && ((info?.memberCount ?? 0) > 3 || (info?.members.length ?? 0) > 3)"
            as="button"
            :label="allMembersLabel"
            chevron
            :aria-expanded="rosterOpen"
            data-testid="group.allMembers"
            @click="rosterOpen = !rosterOpen"
          />
          <UiRow v-if="info.canManage && room > 0" as="button" icon="plus" :label="copy.info.add" data-testid="group.add" @click="askAdd" />
        </UiRowGroup>
        <p v-if="info.canManage && room === 0" class="pt-xs text-caption text-ink-faint" data-testid="group.full">{{ addFull }}</p>
      </section>

      <section v-if="isCommunity" class="flex flex-col gap-sm" data-testid="group.communitySettings">
        <h3 class="eyebrow pb-xs">{{ communityCopy.info.settings }}</h3>
        <UiRowGroup>
          <UiRow
            as="button"
            role="switch"
            :aria-checked="notify"
            :disabled="notifyBusy"
            icon="bell"
            :label="communityCopy.info.notifications"
            data-testid="group.notify"
            @click="toggleNotify"
          >
            <UiSwitch :on="notify" />
          </UiRow>
          <ChatGroupMute :conversation-id="conversationId" :muted-until="info.mutedUntil" :community="true" inline />
        </UiRowGroup>
        <p class="text-caption text-ink-faint" data-testid="group.notifyNote">{{ communityCopy.info.notificationsNote }}</p>
      </section>

      <ChatGroupMute v-if="!isCommunity" :conversation-id="conversationId" :muted-until="info.mutedUntil" />

      <p v-if="!info.canManage && !isCommunity" class="text-caption text-ink-faint" data-testid="group.footnote">{{ footnote }}</p>

      <UiRowGroup>
        <UiRow as="button" tone="danger" icon="signOut" :label="leaveLabel" data-testid="group.leave" @click="ask" />
      </UiRowGroup>
    </div>
    <p v-else-if="loadFailed" class="text-subhead text-ink-muted" data-testid="group.infoError">{{ loadFailed }}</p>
    <div v-else class="flex flex-col gap-md" aria-busy="true" data-testid="group.infoLoading">
      <UiSkeleton class="h-(--size-cover-md) w-full rounded-lg" />
    </div>
  </UiSheet>

  <BuddyChaptersSheet v-if="info?.canManage && !isCommunity" v-model:open="newOpen" mode="new" :busy="newBusy" :error="newError" @submit="startRead" />

  <UiConfirm
    v-model:open="confirming"
    :title="leaveAsk.title"
    :text="leaveAsk.text"
    :action="leaveAsk.confirm"
    :busy="leaving"
    :error="leaveError"
    testid="group.leaveConfirm"
    @confirm="leave"
  />

  <!-- One member's entries (admins). -->
  <UiSheet v-model:open="menuOpen" :title="menuKept?.name ?? ''" testid="group.menu">
    <UiRowGroup v-if="menuKept && menuActions" class="mb-lg">
      <UiRow v-if="menuActions.makeAdmin" as="button" icon="people" :label="copy.info.makeAdmin" data-testid="group.makeAdmin" @click="setAdmin(true)" />
      <UiRow v-if="menuActions.removeAdmin" as="button" icon="people" :label="copy.info.removeAdmin" data-testid="group.removeAdmin" @click="setAdmin(false)" />
      <UiRow v-if="menuActions.remove" as="button" tone="danger" icon="signOut" :label="copy.info.remove" data-testid="group.remove" @click="askRemove" />
    </UiRowGroup>
  </UiSheet>

  <UiConfirm
    v-model:open="removeOpen"
    :title="copy.info.removeAsk.title(removeKept?.name ?? '')"
    :text="copy.info.removeAsk.text"
    :action="copy.info.removeAsk.confirm"
    :busy="removeBusy"
    :error="removeError"
    testid="group.removeConfirm"
    @confirm="remove"
  />

  <PhotoChoose
    ref="photoChoose"
    shape="round"
    :output="1024"
    :title="copy.info.photo.cropTitle"
    :hint="copy.info.photo.cropHint"
    testid="group.photoChoose"
    @picked="sendPhoto"
    @unreadable="(message) => (actionError = message)"
  />

  <UiSheet
    v-model:open="renameOpen"
    :title="copy.info.renameSheet.title"
    testid="group.renameSheet"
    :action="copy.info.renameSheet.save"
    :action-disabled="renameBusy || !titleValid(renameTitle)"
    @action="saveRename"
  >
    <form class="flex flex-col gap-md pb-lg" @submit.prevent="saveRename">
      <UiField
        id="group-rename"
        v-model="renameTitle"
        :label="copy.info.renameSheet.label"
        :maxlength="GROUP_TITLE_MAX"
        autocomplete="off"
        enterkeyhint="done"
        data-autofocus
        data-testid="group.renameField"
      />
      <ErrorBanner v-if="renameError" data-testid="group.renameError">{{ renameError }}</ErrorBanner>
    </form>
  </UiSheet>

  <UiSheet
    v-model:open="addOpen"
    :title="copy.info.addSheet.title"
    testid="group.addSheet"
    :action="copy.info.addSheet.save"
    :action-disabled="addBusy || addLoading || !addPicked.length"
    @action="saveAdd"
  >
    <div class="flex flex-col gap-md pb-lg">
      <p v-if="addLoading" role="status" class="text-subhead text-ink-muted" data-testid="group.addLoading">{{ copy.info.addSheet.loading }}</p>
      <div v-else-if="addLoadError" class="flex flex-col gap-sm" data-testid="group.addLoadFailed">
        <ErrorBanner>{{ addLoadError }}</ErrorBanner>
        <UiButton tone="secondary" size="md" data-testid="group.addRetry" @click="loadAdd()">{{ copy.info.addSheet.retry }}</UiButton>
      </div>
      <p v-else-if="!addOptions.length" class="text-subhead text-ink-muted" data-testid="group.addNone">{{ addNone }}</p>
      <GroupMemberPicker v-else v-model="addPicked" :options="addOptions" :min="1" :max="room" testid="group.addPicker" />
      <ErrorBanner v-if="addError" data-testid="group.addError">{{ addError }}</ErrorBanner>
    </div>
  </UiSheet>
</template>
