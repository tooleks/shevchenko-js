<script setup lang="ts">
import { useStatusAnnouncer } from '~/composables/announcer';

const { message: announcement } = useStatusAnnouncer();
</script>

<template>
  <div class="site">
    <SiteHeader />
    <main>
      <slot />
    </main>
    <SiteFooter />
    <AboutModal />
    <ContactUsModal />
    <div class="visually-hidden" aria-live="polite" aria-atomic="true">{{ announcement }}</div>
  </div>
</template>
