<script setup lang="ts">
import { profileEditCopy as copy } from '~/copy/profileEdit'
import type { EditRow } from '~/data/profileEdit'
import ProfileRedeemInvite from '../profile/ProfileRedeemInvite.vue'
import StepBio from '../wizard/StepBio.vue'
import StepPhoto from '../wizard/StepPhoto.vue'
import EditSheetAutobuy from './EditSheetAutobuy.vue'
import EditSheetBooks from './EditSheetBooks.vue'
import EditSheetCity from './EditSheetCity.vue'
import EditSheetFields from './EditSheetFields.vue'
import EditSheetRecommend from './EditSheetRecommend.vue'
import EditSheetLink from './EditSheetLink.vue'
import EditSheetPills from './EditSheetPills.vue'
import EditSheetScreens from './EditSheetScreens.vue'
import EditSheetText from './EditSheetText.vue'
import EditSheetWeekends from './EditSheetWeekends.vue'

/**
 * The one sheet of Profil bearbeiten (Libellus' Name and Book links sheets): just the field of the row that
 * opened it, its action „Sichern“ at the top right. The action asks the field's body to `save`: the body checks
 * the field on the device, puts the write on the save queue and answers at once, and the sheet closes (a
 * sentence from the check keeps it open, under the field). Cancel, a swipe down and Back discard. `row` stays
 * what it was while the sheet slides away, so its content does not vanish on the way down; `cycle` changes with
 * every opening, so a body always starts from what is stored now.
 */
const props = defineProps<{ row: EditRow | null; cycle: number }>()
const open = defineModel<boolean>('open', { required: true })

const body = ref<{ save?: () => boolean | Promise<boolean> } | null>(null)

/** Rows whose sheet only shows or does its own thing: the action just closes it. */
const readOnly = computed(() => props.row === 'weekends' || props.row === 'invite')

const title = computed(() => {
  const row = props.row
  if (!row) return ''
  if (row in copy.sheets) return copy.sheets[row as keyof typeof copy.sheets].title
  return copy.rows[row]
})

const busy = ref(false)
async function act() {
  if (readOnly.value) {
    open.value = false
    return
  }
  if (busy.value) return
  busy.value = true
  try {
    if (await body.value?.save?.()) open.value = false
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <UiSheet
    v-model:open="open"
    :title="title"
    testid="profileEdit.sheet"
    :action="readOnly ? copy.done : copy.save"
    :cancel="!readOnly"
    @action="act"
  >
    <template v-if="row">
      <EditSheetText v-if="row === 'name' || row === 'job' || row === 'emojis'" :key="cycle" ref="body" :field="row" @submit="act" />
      <EditSheetText v-else-if="row === 'dreamcity'" :key="cycle" ref="body" field="dreamCity" @submit="act" />
      <EditSheetCity v-else-if="row === 'city'" :key="cycle" ref="body" />
      <StepBio v-else-if="row === 'bio'" :key="cycle" ref="body" mode="edit" />
      <StepPhoto v-else-if="row === 'photo'" :key="cycle" ref="body" mode="edit" />
      <EditSheetPills v-else-if="row === 'genres' || row === 'drinks' || row === 'hobbies'" :key="cycle" ref="body" :kind="row" />
      <EditSheetFields v-else-if="row === 'format' || row === 'subsize' || row === 'pets'" :key="cycle" ref="body" :kind="row" />
      <EditSheetBooks v-else-if="row === 'top' || row === 'hate' || row === 'sub'" :key="cycle" ref="body" :list="row" />
      <EditSheetRecommend v-else-if="row === 'recommend'" :key="cycle" ref="body" />
      <EditSheetAutobuy v-else-if="row === 'autobuy'" :key="cycle" ref="body" />
      <EditSheetScreens v-else-if="row === 'screens'" :key="cycle" ref="body" />
      <EditSheetWeekends v-else-if="row === 'weekends'" :key="cycle" />
      <ProfileRedeemInvite v-else-if="row === 'invite'" :key="cycle" />
      <EditSheetLink v-else :key="cycle" ref="body" :platform="row" @submit="act" />
    </template>
  </UiSheet>
</template>
