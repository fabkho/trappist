<script setup lang="ts">
import { useSafetyStore, type SafetyTarget } from '~/stores/safety'

// Mounted once beside the profile sheet (`MemberSheet.vue`, so in the tab layout
// and on the chat page): the "⋯" menus only start the flow in the store, and
// this draws its steps — the action sheet and the question before a block, the
// report sheet with its thank-you — and leaves the place the member was
// blocked in. She is gone at once: the profile sheet closes (`?mitglied` goes),
// a chat is left for the inbox; if the database refuses, she is brought back
// and the question stands open with its sentence.
const store = useSafetyStore()
const route = useRoute()
const router = useRouter()

const menuOpen = computed(() => store.step === 'menu' || store.step === 'confirm')
const reportOpen = computed(() => store.step === 'report' || store.step === 'thanks')
const name = computed(() => store.target?.name ?? '')

// The sheets keep their content through the exit motion.
const reportView = ref<'report' | 'thanks'>('report')
const menuView = ref<'menu' | 'confirm'>('menu')
watch(
  () => store.step,
  (step) => {
    if (step === 'report' || step === 'thanks') reportView.value = step
    if (step === 'menu' || step === 'confirm') menuView.value = step
  },
)

const inChat = () => route.path.startsWith('/friends/')

/** Gone from here: the chat of a blocked member ends in the inbox, her sheet closes. */
function leave(t: SafetyTarget) {
  // A message of a group: the block is per pair (D6), the group stays where it is.
  if (t.messageId) return
  if (inChat() && (route.query.mitglied === undefined || route.query.mitglied === t.memberId)) {
    void router.replace('/friends')
    return
  }
  if (route.query.mitglied === undefined) return
  const { mitglied: _shown, ...rest } = route.query
  void router.replace({ path: route.path, query: rest, hash: route.hash })
}

/** The database refused: back to where she was. */
function comeBack(from: string) {
  void router.replace(from)
}

async function block() {
  const t = store.target
  if (!t) return
  const from = route.fullPath
  const pending = store.block()
  leave(t)
  if (!(await pending)) comeBack(from)
}
</script>

<template>
  <div>
    <SafetyActionSheet
      :open="menuOpen"
      :step="menuView"
      :name="name"
      :error="store.error"
      @cancel="store.cancel()"
      @block="store.askBlock()"
      @report="store.askReport()"
      @confirm="block"
    />
    <SafetyReportSheet :open="reportOpen" :step="reportView" @cancel="store.cancel()" @block="block" />
  </div>
</template>
