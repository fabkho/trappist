<script setup lang="ts">
// The one gentle question about push notifications (#18; docs/parity.md,
// Inbox): a card at the top of the Inbox, never a dialog, once per device and
// member, only after her first request or message from this device, and only
// while push is possible and off here. "Nicht jetzt" puts it away for good;
// Einstellungen still has the switch. The card itself is `PushOfferCard`,
// shared with the end of sign-up.
</script>

<template>
  <PushOfferCard place="inbox" />
</template>
