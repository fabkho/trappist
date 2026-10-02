<script setup lang="ts">
import { useMemberStore } from '~/stores/member'
import { useProfileStore } from '~/stores/profile'
import { useSessionStore } from '~/stores/session'

// Mounted once in the tab layout. The route is the truth: the sheet is open
// exactly while `?mitglied=<id>` is in the URL, from any tab. A marker (or, in
// M3, an inbox row) only has to navigate to the same route with that query;
// closing the sheet — drag, tap on the dim, Esc — takes the query away again,
// and so does the back button, because the sheet follows the URL either way.
//
// Her own id never opens a sheet: it is her Profil tab.
const route = useRoute()
const router = useRouter()
const store = useMemberStore()
const session = useSessionStore()
const profileStore = useProfileStore()

const memberId = computed(() => {
  const value = route.query.mitglied
  const first = Array.isArray(value) ? value[0] : value
  return typeof first === 'string' && first.length > 0 ? first : null
})

const ownId = computed(() => session.user?.id ?? profileStore.profile?.id ?? null)

const open = ref(false)

watch(
  memberId,
  (id) => {
    if (!id) {
      open.value = false
      return
    }
    if (id === ownId.value) {
      open.value = false
      void router.replace({ path: '/profil' })
      return
    }
    open.value = true
    void store.open(id)
  },
  { immediate: true },
)

/** Take `?mitglied` off the URL and keep everything else. Replace: closing is no step to go back to. */
function dropQuery() {
  if (route.query.mitglied === undefined) return
  const { mitglied: _shown, ...rest } = route.query
  void router.replace({ path: route.path, query: rest, hash: route.hash })
}

function onOpenChange(next: boolean) {
  // Vaul also reports a close it was told about (`open` went false because the
  // query is gone, or her own id is on its way to Profil): only a real close
  // from the open state is hers.
  const wasOpen = open.value
  open.value = next
  if (!next && wasOpen) dropQuery()
}

// The shown member stays in the store through the exit motion, so the sheet
// does not empty out while it leaves; a beat after it is gone, she is forgotten.
let forget: ReturnType<typeof setTimeout> | undefined
watch(open, (isOpen) => {
  clearTimeout(forget)
  if (!isOpen) {
    forget = setTimeout(() => {
      if (!open.value) store.reset()
    }, 600)
  }
})
onBeforeUnmount(() => clearTimeout(forget))
</script>

<template>
  <MemberSheet :open="open" @update:open="onOpenChange" />
</template>
