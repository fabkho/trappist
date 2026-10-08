<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { useProfileStore } from '~/stores/profile'
import { useWizardStore } from '~/stores/wizard'
import { PREVIEW_SHOWN, type StepHandle, type WizardMode } from '~/composables/useWizardStep'

/**
 * Step 2, "Foto" (SPEC.md §4.2, field 0, optional). Without a photo her
 * initials on their warm fill already stand for her, and the screen says so.
 * A picked picture is cropped square first. In the wizard it is sent the
 * moment she takes the crop over ("Übernehmen"), in the background: the avatar
 * shows that it is on its way and "Weiter" does not wait for it. In edit mode
 * the change is sent with "Speichern", like every other section.
 */
const props = defineProps<{ mode: WizardMode }>()

const profileStore = useProfileStore()
const wizard = useWizardStore()
const { errors, clear, take } = useWizardErrors()
useStepRefusal(() => 'photo', props.mode, errors)

const inWizard = props.mode === 'wizard'
/** The preview stands above the form: her face goes there (wizard and edit mode alike). */
const inPreview = inject(PREVIEW_SHOWN, computed(() => false))

// Edit mode only: the change waiting for "Speichern".
type Change = { kind: 'upload'; photo: Blob; url: string } | { kind: 'remove' } | null
const change = ref<Change>(null)
const cropping = shallowRef<HTMLImageElement | null>(null)
const picker = useTemplateRef<HTMLInputElement>('picker')

const me = computed(() => profileStore.profile)
/** Wizard only: the photo on its way, if one is. */
const pending = computed(() => (inWizard ? wizard.pendingPhoto : null))

const shown = computed(() => {
  if (pending.value) return pending.value.url ?? undefined
  if (change.value?.kind === 'upload') return change.value.url
  if (change.value?.kind === 'remove') return undefined
  return me.value?.avatarUrl ?? undefined
})

// What the avatar says about the upload: on its way, waiting for a
// connection, or (for a moment, to screen readers) stored.
const uploadState = computed<'saving' | 'waiting' | 'saved' | null>(() => {
  if (pending.value?.url) return pending.value.state
  return justSaved.value ? 'saved' : null
})
const justSaved = ref(false)
watch(
  () => pending.value?.url ?? null,
  (now, before) => {
    if (now) justSaved.value = false
    else if (before && me.value?.avatarUrl) justSaved.value = true
  },
)

const uploadText = computed(() => {
  if (uploadState.value === 'saving') return copy.photo.uploading
  if (uploadState.value === 'waiting') return copy.photo.uploadWaiting
  if (uploadState.value === 'saved') return copy.photo.uploaded
  return ''
})

// Her name may still be on its way to the database (step 1 is saved in the
// background); the initials follow what she typed.
const displayName = computed(
  () => (inWizard ? wizard.draft.sections.about?.values.name.trim() : null) || me.value?.name || '',
)

const note = computed(() => {
  if (pending.value) return pending.value.url ? copy.photo.savingNote : copy.photo.removedNote
  if (change.value?.kind === 'upload') return copy.photo.pendingNoteEdit
  if (change.value?.kind === 'remove') return copy.photo.removedNote
  return shown.value ? null : copy.photo.initialsNote
})

function choose() {
  picker.value?.click()
}

async function onPicked(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  delete errors.avatar
  try {
    cropping.value = await loadImage(file)
  } catch {
    errors.avatar = copy.photo.unreadable
  }
}

function closeCrop() {
  if (cropping.value) URL.revokeObjectURL(cropping.value.src)
  cropping.value = null
}

function onCropped(photo: Blob) {
  closeCrop()
  delete errors.avatar
  delete errors.form
  if (inWizard) {
    wizard.submitPhoto({ kind: 'upload', photo })
    return
  }
  forget()
  change.value = { kind: 'upload', photo, url: URL.createObjectURL(photo) }
}

function remove() {
  delete errors.avatar
  if (inWizard) {
    if (shown.value) wizard.submitPhoto({ kind: 'remove' })
    return
  }
  forget()
  // Nothing stored yet: dropping the picked picture is all there is to do.
  change.value = me.value?.avatarUrl ? { kind: 'remove' } : null
}

function forget() {
  if (change.value?.kind === 'upload') URL.revokeObjectURL(change.value.url)
}

onBeforeUnmount(() => {
  forget()
  closeCrop()
})

function save(): boolean | Promise<boolean> {
  // The wizard sent the photo when she took it over; nothing waits here.
  if (inWizard) return true
  clear()
  if (!change.value) return true
  const { kind } = change.value
  // Queued and shown on the profile at once; the stored picture replaces it when it is there.
  return wizard
    .submitEditPhoto(
      kind === 'upload' ? { kind, photo: (change.value as { photo: Blob }).photo } : { kind },
    )
    .then((saved) => {
      const ok = take(saved)
      if (ok) {
        forget()
        change.value = null
      }
      return ok
    })
}

// With nothing shown and nothing to send, the step's main action is choosing.
const primary = computed(() =>
  !shown.value && !change.value && !pending.value ? { label: copy.photo.choose, run: choose } : null,
)

defineExpose<StepHandle>({
  save,
  get primary() {
    return primary.value
  },
})
</script>

<template>
  <div class="flex flex-col items-center gap-md">
    <ErrorBanner v-if="errors.form" class="w-full" data-testid="wizardPhoto.error">{{ errors.form }}</ErrorBanner>

    <!-- Her face is the button: in the profile above the sheet (the preview's place for it) where
         there is one, else here, on top. -->
    <Teleport to="#wizard-preview-face" :disabled="!inPreview" defer>
      <button
        type="button"
        class="relative rounded-pill focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
        :aria-label="shown ? copy.photo.change : copy.photo.choose"
        data-testid="wizardPhoto.avatar"
        @click="choose"
      >
        <span class="inline-flex rounded-pill shadow-cover">
          <MemberAvatar
            v-if="me"
            :member-id="me.id"
            :name="displayName"
            :photo="shown"
            size="xl"
            solid
            :data-testid="shown ? 'wizardPhoto.photo' : 'wizardPhoto.initials'"
          />
        </span>
        <!-- On its way: a turning arc around the photo; waiting for a connection: the arc stands still. -->
        <span
          v-if="uploadState === 'saving' || uploadState === 'waiting'"
          class="pointer-events-none absolute -inset-xs rounded-pill border-(length:--stroke-focus) border-accent/20 border-t-accent"
          :class="uploadState === 'saving' ? 'animate-spin motion-reduce:animate-none' : 'border-t-ink-faint'"
          aria-hidden="true"
          data-testid="wizardPhoto.uploadRing"
        />
        <span
          class="absolute -right-xs -bottom-xs flex size-(--size-button-sm) items-center justify-center rounded-pill bg-ink text-on-ink ring-(length:--spacing-xs) ring-surface"
          aria-hidden="true"
        >
          <UiIcon name="camera" :size="16" />
        </span>
      </button>
    </Teleport>

    <!-- Always there, so a screen reader hears the upload's state change. -->
    <p
      class="text-center text-caption text-ink-faint empty:hidden"
      role="status"
      aria-live="polite"
      data-testid="wizardPhoto.uploadState"
      :data-state="uploadState ?? 'none'"
    >{{ uploadText }}</p>
    <p v-if="errors.avatar" class="text-center text-caption text-error" role="alert" data-testid="wizardPhoto.avatarError">
      {{ errors.avatar }}
    </p>
    <p v-if="note" class="text-center text-body text-balance text-ink-muted" data-testid="wizardPhoto.note">{{ note }}</p>

    <!-- With a photo (or one about to go), the two quiet ways to change it. -->
    <div v-if="shown || change" class="flex flex-wrap justify-center gap-sm">
      <UiButton tone="quiet" size="md" data-testid="wizardPhoto.change" @click="choose">
        {{ shown ? copy.photo.change : copy.photo.choose }}
      </UiButton>
      <UiButton v-if="shown" tone="danger" size="md" data-testid="wizardPhoto.remove" @click="remove">
        {{ copy.photo.remove }}
      </UiButton>
    </div>

    <input
      ref="picker"
      type="file"
      accept="image/*"
      class="sr-only"
      tabindex="-1"
      aria-hidden="true"
      data-testid="wizardPhoto.file"
      @change="onPicked"
    />

    <WizardCrop v-if="cropping" :image="cropping" @cancel="closeCrop" @confirm="onCropped" />
  </div>
</template>
