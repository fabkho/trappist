<script setup lang="ts">
import Detail from './Detail.vue'
import OAlert from '../../kit/OAlert.vue'
import { codeByKey, firstName, joinedWith } from '../../-data'

/** The question before a code is revoked, over its detail screen. */
const c = codeByKey('STILLE26')
const joined = joinedWith(c.code)
const who = joined.map((m) => firstName(m.name)).join(' und ')
</script>

<template>
  <Detail>
    <template #overlay>
      <OAlert :title="`${c.code} widerrufen?`">
        <p>Mit diesem Code kann sich dann niemand mehr anmelden.</p>
        <p>{{ who }} ist schon dabei und bleibt im Kreis. Für das Wochenende kannst du jederzeit einen neuen Code anlegen.</p>
        <template #actions>
          <AppButton tone="secondary" :block="false" class="flex-1">Abbrechen</AppButton>
          <AppButton tone="destructive" :block="false" class="flex-1">Widerrufen</AppButton>
        </template>
      </OAlert>
    </template>
  </Detail>
</template>
