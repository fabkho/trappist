import { defineStore } from 'pinia'
import { communities as copy } from '~/copy/communities'
import { newClientId } from '~/data/chat'
import { createCommunities, descriptionValid } from '~/data/communities'
import { groupCap, pickableMembers, recentConnectionIds, titleValid, type Pickable } from '~/data/groupManage'
import { createGroups } from '~/data/groups'
import { useInboxStore } from '~/stores/inbox'
import { useSessionStore } from '~/stores/session'

/**
 * „Neue Community“ (docs/plans/chat-list-and-communities.md, C2; idea B · Suche zuerst): the create sheet's state. One
 * sheet (no steps): a title (1–60), a description (1–200), an optional picture and the initial members (0–199 others,
 * picked from `addable_members()`, read once when the sheet opens; nobody picked creates it with her alone). `suggestions` are
 * her recent visible 1:1 inbox connections that the picker may offer (the picker shows up to three, then fills by
 * name). `create` resolves to the new conversation's id (the chat's address) or null with `error`. The `clientId` lives
 * as long as one sheet opening, so a retry after a lost answer meets the same community, never a second; a new opening
 * gets a new one.
 */
export const useCommunityNewStore = defineStore('communityNew', () => {
  const open = ref(false)
  /** Everyone she picked as an initial member (the creator is always in; 0 others is a community too). */
  const picked = ref<string[]>([])
  const title = ref('')
  const description = ref('')
  const busy = ref(false)
  const error = ref<string | null>(null)
  /** The picture she chose (a cropped JPEG), kept until „Erstellen“; the community needs to exist before it can go up. */
  const photo = ref<Blob | null>(null)
  const photoUrl = ref<string | null>(null)
  /** Everyone she may add (`addable_members`), by name. */
  const options = ref<Pickable[]>([])
  const optionsLoading = ref(false)
  const optionsError = ref<string | null>(null)
  let optionsSeq = 0
  let clientId = newClientId()

  /** Her recent 1:1 connections that `addable_members()` offers, most recent first (the picker's empty-query suggestions). */
  const inbox = useInboxStore()
  const suggestions = computed(() => {
    const addable = new Set(options.value.map((option) => option.id))
    return recentConnectionIds(inbox.conversations).filter((id) => addable.has(id))
  })

  /** The recent 1:1 connections need the inbox; read it once if the shell's preload has not landed yet. */
  function ensureInbox() {
    const memberId = useSessionStore().user?.id
    if (!memberId) return
    if (inbox.ownerId !== memberId) void inbox.open(memberId)
    else if (inbox.status === 'idle') void inbox.load()
  }

  /** A community takes at most 199 others beside her (cap 200, `group_cap('public')`); nobody at all is allowed too. */
  const maxPicked = computed(() => groupCap('public') - 1)
  const canCreate = computed(
    () =>
      titleValid(title.value) &&
      descriptionValid(description.value) &&
      picked.value.length <= maxPicked.value &&
      !busy.value,
  )

  function setPhoto(blob: Blob | null) {
    if (photoUrl.value) URL.revokeObjectURL(photoUrl.value)
    photo.value = blob
    photoUrl.value = blob ? URL.createObjectURL(blob) : null
  }

  /** Reads the picker's list, or tries again after a failure. */
  async function reload() {
    const seq = ++optionsSeq
    optionsLoading.value = true
    optionsError.value = null
    const client = useBackend()
    if (!client) {
      if (seq !== optionsSeq) return
      options.value = []
      optionsError.value = copy.new.members.loadFailed
      optionsLoading.value = false
      return
    }
    const result = await createGroups(client).addableMembers()
    if (seq !== optionsSeq) return
    optionsLoading.value = false
    if (result.error !== null) {
      options.value = []
      optionsError.value = result.error
      return
    }
    options.value = pickableMembers(result.data)
  }

  /** Clears the form for the next opening (the picture's preview URL goes with it). */
  function resetForm() {
    setPhoto(null)
    picked.value = []
    title.value = ''
    description.value = ''
    error.value = null
    busy.value = false
  }

  /** Opens the sheet from scratch: fields and picture cleared, a fresh `clientId`, the picker's list read. */
  function show() {
    resetForm()
    clientId = newClientId()
    open.value = true
    void reload()
    ensureInbox()
  }

  /** Closes the sheet and resets the form; the next `show()` is a new community with a new `clientId`. */
  function hide() {
    open.value = false
    resetForm()
  }

  /**
   * „Erstellen“. Resolves to the new conversation's id; a refusal leaves `error` set and resolves to null. The picture
   * goes up after the community exists (`set_group_photo`, the group photo path); a refusal leaves it without one and
   * the community opens either way. The inbox reads again quietly so the row is there on arrival.
   */
  async function create(): Promise<string | null> {
    if (!canCreate.value) return null
    const client = useBackend()
    if (!client) return null
    busy.value = true
    error.value = null
    const result = await createCommunities(client).createCommunity({
      title: title.value.trim(),
      description: description.value.trim(),
      members: picked.value,
      clientId,
    })
    busy.value = false
    if (result.error !== null) {
      error.value = result.error
      return null
    }
    if (photo.value) await createGroups(client).setPhoto(result.data.conversationId, photo.value)
    open.value = false
    resetForm()
    void useInboxStore().load()
    return result.data.conversationId
  }

  return {
    open,
    picked,
    title,
    description,
    busy,
    error,
    photo,
    photoUrl,
    options,
    optionsLoading,
    optionsError,
    suggestions,
    maxPicked,
    canCreate,
    show,
    hide,
    close: hide,
    setPhoto,
    reload,
    create,
  }
})
