<script setup lang="ts">
import { shell } from '~/copy/shell'

definePageMeta({ layout: 'tabs', pageTransition: { name: 'tab', mode: 'out-in' } })
useHead({ title: shell.tabs.inbox })
</script>

<template>
  <div>
    <ShellGate kind="inbox">
      <ShellNavBar :title="shell.inbox.heading" />
      <!-- Conversations and requests arrive with their own issues. -->
      <ShellEmptyState icon="inbox" :title="shell.inbox.title" :text="shell.inbox.text" data-testid="inbox.placeholder" />
    </ShellGate>
  </div>
</template>
