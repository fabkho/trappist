import { defineStore } from 'pinia'
import { groups as copy } from '~/copy/groups'
import { newClientId } from '~/data/chat'
import { GROUP_MIN_PICKED, groupCap, pickableMembers, recentConnectionIds, titleValid, type Pickable } from '~/data/groupManage'
import { createGroups } from '~/data/groups'
import { useInboxStore } from '~/stores/inbox'
import { useSessionStore } from '~/stores/session'

/**
 * „Neue Gruppe“ (docs/plans/groups.md, § Groups made by hand, mock g4–g5; idea B · Suche zuerst): the single sheet's
 * state. One sheet per opening: the name (1–60), the optional picture and at least two members picked from
 * `addable_members()` (everyone she may add, not only her connections), read once when the sheet opens; a private
 * group takes at most 29 others beside her (30 with her). `suggestions` are her recent visible 1:1 inbox connections
 * that the picker may offer (the picker shows up to three, then fills by name). `create` resolves to the
 * conversation's id (the chat's address) or null with `error`. The `clientId` lives as long as one sheet opening, so a
 * retry after a lost answer meets the same group, never a second.
 */
export const useGroupNewStore = defineStore('groupNew', () => {
  const open = ref(false)
  const picked = ref<string[]>([])
  const title = ref('')
  const busy = ref(false)
  const error = ref<string | null>(null)
  /** The picture she chose (a cropped JPEG), kept until „Erstellen“; the group needs to exist before it can go up. */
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

  /** At least two others (D13); a private group takes at most 29 others beside her (D4). */
  const maxPicked = computed(() => groupCap() - 1)
  const canCreate = computed(
    () =>
      picked.value.length >= GROUP_MIN_PICKED &&
      picked.value.length <= maxPicked.value &&
      titleValid(title.value) &&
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
      optionsError.value = copy.new.who.loadFailed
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

  function show() {
    setPhoto(null)
    picked.value = []
    title.value = ''
    error.value = null
    busy.value = false
    clientId = newClientId()
    open.value = true
    void reload()
    ensureInbox()
  }

  function close() {
    open.value = false
  }

  /** „Erstellen“. Resolves to the new conversation's id; the list reads again quietly so the row is there on arrival. */
  async function create(): Promise<string | null> {
    if (!canCreate.value) return null
    const client = useBackend()
    if (!client) return null
    busy.value = true
    error.value = null
    const result = await createGroups(client).create(title.value.trim(), picked.value, clientId)
    busy.value = false
    if (result.error !== null) {
      error.value = result.error
      return null
    }
    // The picture goes up now that the group exists (an admin's `set_group_photo`). A refusal leaves the group without one: the
    // info sheet's „Gruppenbild“ tries again; the chat opens either way.
    if (photo.value) await createGroups(client).setPhoto(result.data, photo.value)
    open.value = false
    void useInboxStore().load()
    return result.data
  }

  return {
    open,
    picked,
    title,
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
    close,
    setPhoto,
    reload,
    create,
  }
})
