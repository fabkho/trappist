import { defineStore } from 'pinia'
import { newClientId } from '~/data/chat'
import { GROUP_MAX_MEMBERS, GROUP_MIN_PICKED, pickableMembers, titleValid, type Pickable } from '~/data/groupManage'
import { createGroups } from '~/data/groups'
import { useInboxStore } from '~/stores/inbox'

/**
 * „Neue Gruppe“ (docs/plans/groups.md, § Groups made by hand, mock g4–g5): the two-step sheet's state. Step 1 „Wer ist dabei?“
 * picks at least two of her connections (D13; the list is the 1:1 rows the inbox holds, so it costs no request), step 2
 * „Name und Bild“ names the group. `create` resolves to the conversation's id (the chat's address) or null with `error`.
 * The `clientId` lives as long as one sheet opening, so a retry after a lost answer meets the same group, never a second.
 */
export type NewGroupStep = 'who' | 'name'

export const useGroupNewStore = defineStore('groupNew', () => {
  const open = ref(false)
  const step = ref<NewGroupStep>('who')
  const picked = ref<string[]>([])
  const title = ref('')
  const busy = ref(false)
  const error = ref<string | null>(null)
  let clientId = newClientId()

  /** Her connections, by name, as the picker lists them. */
  const options = computed<Pickable[]>(() => pickableMembers(useInboxStore().conversations))
  /** „Weiter“ waits for two (D13). */
  const canContinue = computed(() => picked.value.length >= GROUP_MIN_PICKED && picked.value.length <= GROUP_MAX_MEMBERS - 1)
  const canCreate = computed(() => canContinue.value && titleValid(title.value) && !busy.value)

  function show() {
    picked.value = []
    title.value = ''
    step.value = 'who'
    error.value = null
    busy.value = false
    clientId = newClientId()
    open.value = true
  }

  function close() {
    open.value = false
  }

  /** „Weiter“: only with two or more. */
  function next(): boolean {
    if (!canContinue.value) return false
    error.value = null
    step.value = 'name'
    return true
  }

  /** „Zurück“ in step 2: the choice and the name stay. */
  function back() {
    error.value = null
    step.value = 'who'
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
    open.value = false
    void useInboxStore().load()
    return result.data
  }

  return { open, step, picked, title, busy, error, options, canContinue, canCreate, show, close, next, back, create }
})
