<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { groups as copy } from '~/copy/groups'
import { useChatStore } from '~/stores/chat'

// The group's info sheet (docs/plans/groups.md, § UI, g3), read-only in this package: the picture and name, the call's
// book for a group that came from one, one row per member (face, name, „Admin“, „Du“; a tap opens her member sheet where
// block and report are as everywhere), the footnote about who may do what, and „Gruppe verlassen“ behind a question.
// Managing the group (rename, add, remove, roles) is the next package's. Opened from the chat's top bar and from the face of
// a row in Friends, so it reads the group itself (`store.loadGroup`: the cache first, the database quietly after).
const props = defineProps<{ conversationId: string }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ left: [] }>()

const store = useChatStore()
const route = useRoute()
const router = useRouter()

const info = computed(() => store.groupOf(props.conversationId))
const loadFailed = ref<string | null>(null)

watch(
  open,
  async (isOpen) => {
    if (!isOpen) return
    loadFailed.value = null
    const error = await store.loadGroup(props.conversationId)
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

/** A tap on a member opens her member sheet (`?mitglied=`), as everywhere. */
function openMember(id: string) {
  open.value = false
  void router.replace({ query: { ...route.query, mitglied: id } })
}
</script>

<template>
  <UiSheet v-model:open="open" :title="copy.info.title" testid="group.info" :cancel="false" :action="copy.info.close" @action="open = false">
    <div v-if="info" class="flex flex-col gap-lg pb-lg" data-testid="group.infoBody">
      <div class="flex flex-col items-center gap-sm text-center">
        <InboxGroupFace
          size="head"
          :title="info.name"
          :photo-url="info.photoUrl"
          :cover="info.book?.cover ?? null"
          :faces="info.members.filter((m) => m.id !== store.me).slice(0, 2)"
        />
        <h2 class="book-title text-title" data-testid="group.title">{{ info.name }}</h2>
        <p class="figures text-meta text-ink-faint" data-testid="group.meta">{{ copy.head.meta(info.memberCount, info.book !== null) }}</p>
      </div>

      <UiRowGroup v-if="info.book">
        <UiRow :label="copy.info.book" :value="info.book.title" data-testid="group.book" />
      </UiRowGroup>

      <section>
        <h3 class="eyebrow pb-xs" data-testid="group.membersHeading">{{ copy.info.members(info.memberCount) }}</h3>
        <UiRowGroup>
          <template v-for="member in info.members" :key="member.id">
            <UiRow v-if="member.id === store.me" :label="member.name" data-testid="group.member" :data-member-id="member.id">
              <template #lead><MemberAvatar :member-id="member.id" :name="member.name" :photo="member.avatarUrl" size="sm" /></template>
              <span class="figures text-caption">{{ member.role === 'admin' ? `${copy.info.admin} · ` : '' }}{{ copy.info.you }}</span>
            </UiRow>
            <UiRow v-else as="button" :label="member.name" data-testid="group.member" :data-member-id="member.id" @click="openMember(member.id)">
              <template #lead><MemberAvatar :member-id="member.id" :name="member.name" :photo="member.avatarUrl" size="sm" /></template>
              <span v-if="member.role === 'admin'" class="figures text-caption">{{ copy.info.admin }}</span>
              <span class="sr-only">{{ copy.info.openHint }}</span>
            </UiRow>
          </template>
        </UiRowGroup>
      </section>

      <p v-if="!info.canManage" class="text-caption text-ink-faint" data-testid="group.footnote">{{ copy.info.footnote }}</p>

      <UiRowGroup>
        <UiRow as="button" tone="danger" icon="signOut" :label="copy.info.leave" data-testid="group.leave" @click="ask" />
      </UiRowGroup>
    </div>
    <p v-else-if="loadFailed" class="text-subhead text-ink-muted" data-testid="group.infoError">{{ loadFailed }}</p>
    <div v-else class="flex flex-col gap-md" aria-busy="true" data-testid="group.infoLoading">
      <UiSkeleton class="h-(--size-cover-md) w-full rounded-lg" />
    </div>
  </UiSheet>

  <UiConfirm
    v-model:open="confirming"
    :title="copy.info.leaveAsk.title"
    :text="copy.info.leaveAsk.text"
    :action="copy.info.leaveAsk.confirm"
    :busy="leaving"
    :error="leaveError"
    testid="group.leaveConfirm"
    @confirm="leave"
  />
</template>
