<script setup lang="ts">
import { orga } from '~/copy/orga'
import { OPTION_KINDS, OPTION_LABEL_MAX, type AdminOption, type OptionKind } from '~/data/options'
import { useOptionsStore } from '~/stores/options'

// Profil-Auswahl (owner's test round 2; layout C, the Orga's sub-screens): the genres, drinks and
// hobbies members pick from in the wizard and in Profil bearbeiten. One list at a time (Genres ·
// Drinks · Hobbys, `?liste=`), "Angeboten" in the order members see it — each row its label, how
// many profiles have it in mono, and ↑ ↓ to move it one place —, "Andere" fixed at the end, and
// "Neues Genre" at the foot. A row opens a sheet to rename it or remove it; removing one that
// members have asks first ("Wird von N Mitgliedern genutzt. Trotzdem entfernen?") and retires it:
// it stays on their profiles and in "Entfernt", from where it can be offered again. Every change
// is in the Protokoll.
definePageMeta({ layout: 'tabs' })
useHead({ title: orga.options.title })

const copy = orga.options
const store = useOptionsStore()
const route = useRoute()
const router = useRouter()

onMounted(() => void store.loadAdmin())

const isKind = (v: unknown): v is OptionKind => typeof v === 'string' && (OPTION_KINDS as readonly string[]).includes(v)
const kind = computed<OptionKind>({
  get: () => (isKind(route.query.liste) ? route.query.liste : 'genre'),
  set: (k) => void router.replace({ query: { ...route.query, liste: k } }),
})

const kinds = computed(() => OPTION_KINDS.map((k) => ({ key: k, label: copy.kinds[k], count: store.adminOffered(k).length })))
const offered = computed(() => store.adminOffered(kind.value))
const retired = computed(() => store.adminRetired(kind.value))

// ------------------------------------------------------------------ adding

const adding = ref(false)
const addLabel = ref('')
const addError = ref<string | null>(null)
const addBusy = ref(false)

function openAdd() {
  addLabel.value = ''
  addError.value = null
  adding.value = true
}

async function add() {
  if (addBusy.value) return
  addBusy.value = true
  const result = await store.add(kind.value, addLabel.value)
  addBusy.value = false
  if (result.error !== null) return void (addError.value = result.error)
  adding.value = false
}

// ------------------------------------------------------- renaming, removing

const editing = ref(false)
const current = ref<AdminOption | null>(null)
const editLabel = ref('')
const editError = ref<string | null>(null)
const editBusy = ref(false)

function openEdit(option: AdminOption) {
  current.value = option
  editLabel.value = option.label
  editError.value = null
  editing.value = true
}

const unchanged = computed(() => editLabel.value.trim() === current.value?.label)

async function rename() {
  const option = current.value
  if (!option || editBusy.value) return
  if (unchanged.value) return void (editing.value = false)
  editBusy.value = true
  const done = await store.rename(option.id, editLabel.value)
  editBusy.value = false
  if (done.error) return void (editError.value = done.error)
  editing.value = false
}

const confirming = ref(false)
const confirmCount = ref(0)
const confirmError = ref<string | null>(null)
const removing = ref(false)

/** "Entfernen": how many have it, read fresh; nobody → retired at once, else the question first. */
async function remove() {
  const option = current.value
  if (!option || editBusy.value) return
  editBusy.value = true
  const members = await store.usage(option.id)
  editBusy.value = false
  if (members === null) return void (editError.value = store.adminError ?? orga.loadFailed)
  if (members === 0) {
    editBusy.value = true
    const done = await store.retire(option.id)
    editBusy.value = false
    if (done.error) return void (editError.value = done.error)
    editing.value = false
    return
  }
  confirmCount.value = members
  confirmError.value = null
  editing.value = false
  confirming.value = true
}

async function confirmRemove() {
  const option = current.value
  if (!option || removing.value) return
  removing.value = true
  const done = await store.retire(option.id)
  removing.value = false
  if (done.error) return void (confirmError.value = done.error)
  confirming.value = false
}

// ------------------------------------------------------------- restoring

const restoreError = ref<string | null>(null)
async function restore(option: AdminOption) {
  restoreError.value = null
  const done = await store.restore(option.id)
  if (done.error) restoreError.value = done.error
}

watch(kind, () => {
  restoreError.value = null
  store.moveError = null
})
</script>

<template>
  <div data-testid="options.screen" :data-status="store.adminStatus">
    <OrgaCoreScreen :title="copy.title" back-to="/orga" :back-label="orga.back">
      <template #lead>
        <p class="mt-sm text-body text-ink-muted">{{ copy.lead }}</p>
      </template>

      <OrgaCoreState
        v-if="store.adminStatus !== 'ready'"
        :status="store.adminStatus"
        :error="store.adminError"
        testid="options"
        :rows="6"
        @retry="store.loadAdmin()"
      />

      <template v-else>
        <OrgaCoreSegments v-model="kind" :options="kinds" :label="copy.kindsLabel" testid="options.kind" />

        <ErrorBanner v-if="store.moveError || restoreError" data-testid="options.error">
          {{ store.moveError || restoreError }}
        </ErrorBanner>

        <OrgaCoreGroup :label="copy.offered" :count="offered.length" data-testid="options.offered">
          <!-- The label is the row's button, stretched over the whole row (no button in a button);
               ↑ and ↓ stand above it. -->
          <OrgaCoreRow
            v-for="(option, i) in offered"
            :key="option.id"
            class="relative"
            :chevron="false"
            data-testid="options.row"
            :data-key="option.key"
          >
            <button
              type="button"
              class="block w-full min-w-0 text-left before:absolute before:inset-0 focus-visible:outline-none focus-visible:before:outline-2 focus-visible:before:-outline-offset-2 focus-visible:before:outline-accent active:before:bg-fill-strong"
              data-testid="options.open"
              @click="openEdit(option)"
            >
              <span class="block truncate text-body text-ink">{{ option.label }}</span>
              <span class="mt-xxs block truncate figures text-meta text-ink-faint">{{ copy.members(option.members) }}</span>
            </button>
            <template #trail>
              <span class="relative -mr-sm flex shrink-0 items-center">
                <button
                  type="button"
                  class="flex size-(--size-touch) items-center justify-center text-ink-faint disabled:text-ink-ghost"
                  :disabled="i === 0"
                  :aria-label="copy.up(option.label)"
                  data-testid="options.up"
                  @click.stop="store.move(option.id, -1)"
                >
                  <UiIcon name="down" :size="18" class="rotate-180" />
                </button>
                <button
                  type="button"
                  class="flex size-(--size-touch) items-center justify-center text-ink-faint disabled:text-ink-ghost"
                  :disabled="i === offered.length - 1"
                  :aria-label="copy.down(option.label)"
                  data-testid="options.down"
                  @click.stop="store.move(option.id, 1)"
                >
                  <UiIcon name="down" :size="18" />
                </button>
              </span>
            </template>
          </OrgaCoreRow>
          <OrgaCoreRow :title="copy.other" :sub="copy.otherNote" muted data-testid="options.other" />
          <OrgaCoreRow button :chevron="false" data-testid="options.add" @click="openAdd">
            <template #lead><span class="text-ink"><UiIcon name="plus" :size="18" /></span></template>
            <span class="block text-body text-ink">{{ copy.add[kind] }}</span>
          </OrgaCoreRow>
        </OrgaCoreGroup>

        <OrgaCoreGroup v-if="retired.length" :label="copy.retired" :count="retired.length" :note="copy.retiredNote" data-testid="options.retiredGroup">
          <OrgaCoreRow
            v-for="option in retired"
            :key="option.id"
            button
            :title="option.label"
            :sub="copy.members(option.members)"
            :chevron="false"
            :aria-label="copy.restoreLabel(option.label)"
            data-testid="options.retired"
            :data-key="option.key"
            @click="restore(option)"
          >
            <template #trail>
              <span class="shrink-0 text-footnote text-accent-ink" aria-hidden="true">{{ copy.restore }}</span>
            </template>
          </OrgaCoreRow>
        </OrgaCoreGroup>
      </template>
    </OrgaCoreScreen>

    <UiSheet
      v-model:open="adding"
      :title="copy.add[kind]"
      :action="copy.addAction"
      :action-disabled="addBusy || !addLabel.trim()"
      testid="options.addSheet"
      @action="add"
    >
      <form class="flex flex-col gap-lg" @submit.prevent="add">
        <UiField
          id="option-add-label"
          v-model="addLabel"
          :label="copy.labelField"
          :error="addError"
          error-testid="options.addError"
          :maxlength="OPTION_LABEL_MAX"
          autocapitalize="sentences"
          enterkeyhint="done"
          data-autofocus
          data-testid="options.addLabel"
          @input="addError = null"
        />
      </form>
    </UiSheet>

    <UiSheet
      v-model:open="editing"
      :title="copy.edit(kind)"
      :action="copy.save"
      :action-disabled="editBusy || !editLabel.trim()"
      testid="options.editSheet"
      @action="rename"
    >
      <form class="flex flex-col gap-lg" @submit.prevent="rename">
        <UiField
          id="option-edit-label"
          v-model="editLabel"
          :label="copy.labelField"
          :hint="copy.labelHint"
          :error="editError"
          error-testid="options.editError"
          :maxlength="OPTION_LABEL_MAX"
          autocapitalize="sentences"
          enterkeyhint="done"
          data-testid="options.editLabel"
          @input="editError = null"
        />
        <UiButton tone="danger" block :disabled="editBusy" data-testid="options.remove" @click="remove">{{ copy.remove }}</UiButton>
      </form>
    </UiSheet>

    <UiConfirm
      v-model:open="confirming"
      :title="copy.confirmTitle(confirmCount)"
      :text="current ? copy.confirmText(current.label) : undefined"
      :action="copy.remove"
      :busy="removing"
      :error="confirmError"
      testid="options.confirm"
      @confirm="confirmRemove"
    />
  </div>
</template>
