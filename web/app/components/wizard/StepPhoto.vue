<script setup lang="ts">
import { wizardCopy as copy } from '~/copy/wizard'
import { useProfileStore } from '~/stores/profile'
import { useWizardStore } from '~/stores/wizard'
import type { StepHandle, WizardMode } from '~/composables/useWizardStep'

/**
 * Step 2, "Foto" (SPEC.md §4.2, field 0, optional). Without a photo her
 * initials on their warm fill already stand for her, and the screen says so.
 * A picked picture is cropped square first; the change (a new photo or its
 * removal) is only sent with "Weiter" / "Speichern", like every other step.
 */
const props = defineProps<{ mode: WizardMode }>()

const profileStore = useProfileStore()
const wizard = useWizardStore()
const { errors, clear, take } = useWizardErrors()

type Change = { kind: 'upload'; photo: Blob; url: string } | { kind: 'remove' } | null
const change = ref<Change>(null)
const cropping = shallowRef<HTMLImageElement | null>(null)
const picker = useTemplateRef<HTMLInputElement>('picker')

const me = computed(() => profileStore.profile)
const shown = computed(() => {
  if (change.value?.kind === 'upload') return change.value.url
  if (change.value?.kind === 'remove') return undefined
  return me.value?.avatarUrl ?? undefined
})

const note = computed(() => {
  if (change.value?.kind === 'upload') {
    return props.mode === 'edit' ? copy.photo.pendingNoteEdit : copy.photo.pendingNote
  }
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
  forget()
  change.value = { kind: 'upload', photo, url: URL.createObjectURL(photo) }
}

function remove() {
  forget()
  delete errors.avatar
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

async function save(): Promise<boolean> {
  clear()
  if (!change.value) return true
  const { kind } = change.value
  const ok = take(
    await wizard.savePhoto(
      kind === 'upload' ? { kind, photo: (change.value as { photo: Blob }).photo } : { kind },
    ),
  )
  if (ok) {
    forget()
    change.value = null
  }
  return ok
}

// With nothing shown and nothing to send, the step's main action is choosing.
const primary = computed(() =>
  !shown.value && !change.value ? { label: copy.photo.choose, run: choose } : null,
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
    <ErrorBanner v-if="errors.form" class="w-full" data-testid="wizardPhoto.error">{{
      errors.form
    }}</ErrorBanner>

    <button
      type="button"
      class="relative rounded-pill focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
      :aria-label="shown ? copy.photo.change : copy.photo.choose"
      data-testid="wizardPhoto.avatar"
      @click="choose"
    >
      <AppAvatar
        v-if="me"
        :member-id="me.id"
        :name="me.name ?? ''"
        :photo="shown"
        size="xl"
        :data-testid="shown ? 'wizardPhoto.photo' : 'wizardPhoto.initials'"
      />
      <span
        class="absolute -right-xs -bottom-xs flex size-(--size-avatar-sm) items-center justify-center rounded-pill bg-accent text-on-accent ring-(length:--spacing-xs) ring-surface"
      >
        <WizardIcon name="camera" :size="18" :stroke="1.7" />
      </span>
    </button>

    <p
      v-if="errors.avatar"
      class="text-center text-caption text-error"
      role="alert"
      data-testid="wizardPhoto.avatarError"
    >
      {{ errors.avatar }}
    </p>

    <AppCard v-if="note && !shown" class="w-full text-center">
      <p class="text-body text-balance text-ink-muted" data-testid="wizardPhoto.note">{{ note }}</p>
    </AppCard>
    <p
      v-else-if="note"
      class="text-center text-body text-balance text-ink-muted"
      data-testid="wizardPhoto.note"
    >
      {{ note }}
    </p>

    <!-- With a photo (or one about to go), the two quiet ways to change it. -->
    <div v-if="shown || change" class="flex w-full flex-col items-center gap-sm">
      <AppButton tone="tertiary" :block="false" data-testid="wizardPhoto.change" @click="choose">
        {{ shown ? copy.photo.change : copy.photo.choose }}
      </AppButton>
      <AppButton
        v-if="shown"
        tone="destructive"
        :block="false"
        data-testid="wizardPhoto.remove"
        @click="remove"
      >
        {{ copy.photo.remove }}
      </AppButton>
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
