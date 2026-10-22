<script setup lang="ts">
import { feed as copy } from '~/copy/feed'
import type { FeedPost } from '~/data/feed'
import type { ReactionEmoji } from '~/data/reactions'
import { isCutOff, previewBody } from './body'
import { useFeedStore } from '~/stores/feed'
import { useSessionStore } from '~/stores/session'
import { postTime } from './time'

// One post as a card (docs/plans/feed.md, variant A, the owner's choice; mock a1): `surface-raised`, `rounded-lg`,
// a hairline and `shadow-raised` like Friends' request card, her face and name (serif italic) over a mono line
// (how long ago · Alle / Nur Freunde · bearbeitet), the text in the serif, then the reactions as quiet chips (hers in
// the accent wash) and a heart that opens the reaction capsule. The „⋯“ is the menu. Libellus has no post card: this
// one is built from its parts (the raised card of Home's reading card, UiIcon, the serif).
//
// A book post (r10-feed-book) shows its book (`FeedBookReading`, `FeedBookQuote`, or a call, `FeedBookCall`) with her words as the
// body; the viewer's own shelf adds a quiet hint (`FeedBookShelf`).
//
// A photo post (wave F3) shows its photos under the caption (`FeedImages`: the grid for one to four, a tap shows one
// whole in the viewer); its caption is optional, so a card may have no text at all.
//
// A post the Orga hid is greyed for its author with the sentence why, and offers the menu only (delete). In the list the
// text is cut at ten lines and ends on „… mehr“ (r10-feed-more): the cue shows all of it in place, while a tap on
// the text itself still opens the post; on the post's own page it is whole.
const props = withDefaults(defineProps<{ post: FeedPost; reacting?: boolean; whole?: boolean; voting?: boolean }>(), {
  reacting: false,
  whole: false,
  voting: false,
})
const emit = defineEmits<{
  open: []
  member: []
  menu: []
  react: [emoji: ReactionEmoji]
  bar: []
  closeBar: []
  reactors: []
  vote: [optionIds: string[]]
  voters: []
}>()

const time = computed(() => postTime(props.post.createdAt))

// A call's group chat: the card (`FeedBookCall`) is props and emits, the store answers.
const feedStore = useFeedStore()
const session = useSessionStore()
const route = useRoute()
const router = useRouter()
/** The post's own page, opened by the invitation's push (`/feed/<id>?gruppenchat`): the prompt, or the chat if she is in. */
const promptRequested = computed(() => props.whole && route.query.gruppenchat !== undefined)
async function chatThen(call: (post: FeedPost) => Promise<string | null>) {
  const conversation = await call(props.post)
  if (conversation) await router.push(`/friends/${conversation}`)
}
function openChat() {
  const id = props.post.book?.groupId
  if (id) void router.push(`/friends/${id}`)
}
const names = copy.card
const preview = computed(() => previewBody(props.post.body))

// The cut body and its cue (r10-feed-more): the preview is one paragraph, the whole text keeps its paragraphs.
// `cut` is measured from the box — only a body that really overflows gets a cue — and, once measured, it stays,
// so the expanded text keeps the way back. A tap on the cue toggles in place.
const open = ref(false)
const cut = ref(false)
const bodyEl = ref<HTMLElement | null>(null)

function measure() {
  const el = bodyEl.value
  if (el != null && !open.value) cut.value = isCutOff(el.scrollHeight, el.clientHeight)
}

function toggle() {
  open.value = !open.value
  void nextTick(measure)
}

// Measured again whenever the text's own box changes (the list opens a card's room over `standard`, the viewport
// turns, the serif lands): at the first paint the card may not have its height yet — `MemberSheet`'s idiom.
let observer: ResizeObserver | undefined
onMounted(() => {
  observer = new ResizeObserver(measure)
  if (bodyEl.value) observer.observe(bodyEl.value)
  measure()
  // The serif lands after the first paint and wraps differently: measure again once it is there.
  void document.fonts?.ready.then(measure)
})
onBeforeUnmount(() => observer?.disconnect())
watch(preview, () => void nextTick(measure))
</script>

<template>
  <article
    class="relative flex flex-col rounded-lg bg-surface-raised p-inset shadow-raised edge-faint"
    :class="post.hidden && 'opacity-70'"
    data-testid="feed.post"
    :data-post-id="post.id"
    :data-visibility="post.visibility"
    :data-hidden="post.hidden || undefined"
  >
    <header class="flex items-center gap-ms">
      <button
        type="button"
        class="shrink-0 rounded-pill"
        :aria-label="copy.card.face(post.authorName)"
        data-testid="feed.face"
        @click="emit('member')"
      >
        <MemberAvatar :member-id="post.authorId" :name="post.authorName" :photo="post.avatarUrl" size="md" />
      </button>
      <div class="flex min-w-0 flex-1 flex-col">
        <span class="book-title truncate text-callout italic" data-testid="feed.author">{{ post.authorName }}</span>
        <span class="figures flex min-w-0 items-center gap-xs whitespace-nowrap text-meta text-ink-faint" data-testid="feed.meta">
          <span>{{ time }}</span>
          <span aria-hidden="true">·</span>
          <UiIcon :name="post.visibility === 'all' ? 'globe' : 'people'" :size="12" />
          <span data-testid="feed.visibility">{{ names.visibility[post.visibility] }}</span>
          <template v-if="post.editedAt">
            <span aria-hidden="true">·</span>
            <span data-testid="feed.edited">{{ copy.card.edited }}</span>
          </template>
        </span>
      </div>
      <button
        type="button"
        class="-mr-xs flex size-(--size-touch) shrink-0 items-center justify-center rounded-pill text-ink-faint"
        :aria-label="copy.card.menu(post.authorName)"
        aria-haspopup="dialog"
        data-testid="feed.menu"
        @click="emit('menu')"
      >
        <UiIcon name="more" :size="22" />
      </button>
    </header>

    <p v-if="post.hidden" class="mt-sm rounded-md bg-fill px-md py-sm text-caption text-ink-muted" data-testid="feed.hiddenNote">
      {{ copy.card.hidden }}
    </p>

    <!-- A book post (r10-feed-book): the book, its status and what that adds come first; her words follow as the body, except
         for a call „Wer liest mit?“, which opens with her words and ends on the book and the answer row. -->
    <FeedBookQuote v-if="post.book?.status === 'quote'" :post="post" />
    <FeedBookReading v-else-if="post.book && post.book.status !== 'buddy'" :post="post" />

    <!-- A poll (wave F4): the question and its answers take the body's place; its result is the database's to show. -->
    <FeedPoll
      v-if="post.poll"
      class="mt-sm"
      :post="post"
      :busy="voting"
      :whole="whole"
      @vote="(ids) => emit('vote', ids)"
      @voters="emit('voters')"
      @open="emit('open')"
    />
    <p v-else-if="whole && post.body" :class="post.book ? 'mt-md' : 'mt-sm'" class="font-serif text-callout break-words whitespace-pre-line text-ink" data-testid="feed.body">
      {{ post.body }}
    </p>
    <div v-else-if="post.body" class="relative" :class="post.book && post.book.status !== 'buddy' ? 'mt-md' : 'mt-sm'">
      <button
        type="button"
        class="block w-full text-left"
        :aria-label="copy.card.open(post.authorName)"
        data-testid="feed.open"
        @click="emit('open')"
      >
        <!-- The preview is one paragraph, so a paragraph break never leaves the cue alone on a line. -->
        <span
          ref="bodyEl"
          class="font-serif text-callout break-words text-ink"
          :class="open ? 'block whitespace-pre-line' : 'line-clamp-10'"
          data-testid="feed.body"
          >{{ open ? post.body : preview }}</span
        >
      </button>
      <!-- Her way in: „… mehr“ at the end of the cut text's last line, and the way back once it is whole. The cue
           is a sibling of the text (a button in a button is no button), so a tap on the words still opens the post. -->
      <button
        v-if="cut"
        type="button"
        class="whitespace-nowrap text-left text-caption text-ink-faint"
        :class="open ? 'mt-xs block' : 'more-cue absolute right-0 bottom-0 pl-xl'"
        :aria-expanded="open"
        :aria-label="open ? copy.card.lessLabel(post.authorName) : copy.card.moreLabel(post.authorName)"
        data-testid="feed.more"
        @click="toggle"
      >
        <span v-if="!open" aria-hidden="true">… </span>{{ open ? copy.card.less : copy.card.more }}
      </button>
    </div>

    <FeedBookCall
      v-if="post.book?.status === 'buddy'"
      :post="post"
      :me-id="session.user?.id ?? null"
      :busy="feedStore.joiningId === post.id"
      :chat-busy="feedStore.chatBusyId === post.id"
      :preview="feedStore.groupPreviews[post.id] ?? null"
      :prompt="promptRequested"
      @open-book="feedStore.openBook(post)"
      @open-joiners="feedStore.openJoiners(post)"
      @set-joined="(joined) => feedStore.setJoined(post, joined)"
      @create-chat="feedStore.askCreate(post)"
      @join-chat="chatThen(feedStore.joinGroup)"
      @open-chat="openChat"
      @dismiss-chat="feedStore.dismissGroup(post)"
      @prompt-opened="feedStore.loadGroupPreview(post)"
    />
    <FeedBookShelf v-if="post.book" :book="post.book" :mine="post.mine" />

    <!-- A photo post: its photos under the caption (wave F3), a tap shows one whole. -->
    <FeedImages v-if="post.images.length > 0" class="mt-sm" :images="post.images" :name="post.authorName" />

    <FeedReactionRow
      v-if="!post.hidden"
      class="mt-md"
      :post="post"
      :reacting="reacting"
      :comments="!whole"
      @comments="emit('open')"
      @react="(emoji) => emit('react', emoji)"
      @bar="emit('bar')"
      @close-bar="emit('closeBar')"
      @reactors="emit('reactors')"
    />
  </article>
</template>

<style scoped>
/* The cue sits on the last line of the cut text; the card's own surface fades in behind it from the left, so the
   words under it run out instead of stopping at a hard edge (the veil pattern of `friends/[id].vue`'s floor: a
   scrim, not one of the lit gradients the design forbids). Its line box is the body's, so the small word sits on
   the same baseline as the words it closes. */
.more-cue {
  background: linear-gradient(to right, transparent, var(--color-surface-raised) var(--spacing-xl));
  line-height: var(--text-callout--line-height);
}

/* It reads as an inline word but is tapped like a button: the cue reaches a thumb up and to the left, never down
   onto the reactions under it. */
.more-cue::after {
  content: '';
  position: absolute;
  inset: calc(var(--spacing-sm) * -1) 0 0 calc(var(--spacing-sm) * -1);
}
</style>
