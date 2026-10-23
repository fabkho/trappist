<script setup lang="ts">
import { photoCopy as copy } from '~/copy/photo'

/**
 * Picking a picture and cropping it: a hidden file input and the crop dialog (`PhotoCrop`). `choose()` (exposed) opens the
 * file picker, a picked file is decoded and cropped square, and `picked` hands the cropped JPEG back (≤ `output` px). A file the
 * browser cannot decode is `unreadable`. The caller owns what happens to the picture: the group's sheets send it, the new
 * group's sheet keeps it until "Erstellen".
 */
const props = withDefaults(
  defineProps<{ shape?: 'round' | 'square'; output?: number; title?: string; hint?: string; testid?: string }>(),
  { shape: 'round', output: 1024, title: undefined, hint: undefined, testid: 'photoChoose' },
)
const emit = defineEmits<{ picked: [photo: Blob]; unreadable: [message: string] }>()

const input = useTemplateRef<HTMLInputElement>('input')
const cropping = shallowRef<HTMLImageElement | null>(null)

function choose() {
  input.value?.click()
}
defineExpose({ choose })

async function onPicked(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  target.value = ''
  if (!file) return
  try {
    cropping.value = await loadImage(file)
  } catch {
    emit('unreadable', copy.unreadable)
  }
}

function close() {
  if (cropping.value) URL.revokeObjectURL(cropping.value.src)
  cropping.value = null
}

function onCropped(photo: Blob) {
  close()
  emit('picked', photo)
}

onBeforeUnmount(close)
</script>

<template>
  <input ref="input" type="file" accept="image/*" class="sr-only" tabindex="-1" aria-hidden="true" :data-testid="`${props.testid}.file`" @change="onPicked" />
  <PhotoCrop v-if="cropping" :image="cropping" :shape="shape" :output="output" :title="title" :hint="hint" @cancel="close" @confirm="onCropped" />
</template>
