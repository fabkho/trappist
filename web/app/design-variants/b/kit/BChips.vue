<template>
  <div class="b-chips"><slot /></div>
</template>

<style scoped>
.b-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--spacing-sm);
}
</style>
