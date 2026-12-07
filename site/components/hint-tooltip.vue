<script setup lang="ts">
defineProps({
  tooltipId: { type: String, required: true },
  label: { type: String, required: true },
});

const [isDismissed, setDismissed] = useToggle(false);
</script>

<template>
  <span
    class="hint"
    :class="{ 'hint-dismissed': isDismissed }"
    @mouseleave="setDismissed(false)"
    @focusout="setDismissed(false)"
  >
    <button
      type="button"
      class="hint-button"
      :aria-label="label"
      :aria-describedby="tooltipId"
      @keydown.esc="setDismissed(true)"
    >
      <i class="fa-solid fa-circle-question" aria-hidden="true"></i>
    </button>

    <span :id="tooltipId" class="hint-tooltip" role="tooltip">
      <slot />
    </span>
  </span>
</template>

<style lang="scss" scoped>
.hint {
  position: relative;
  display: inline-flex;
  vertical-align: middle;
}

.hint-button {
  display: inline-grid;
  place-items: center;
  padding: 0 0.25rem;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--site-muted);
  line-height: 1;
  cursor: help;

  &:hover {
    color: var(--site-ink);
  }

  &:focus-visible {
    outline: 2px solid var(--site-primary);
    outline-offset: 1px;
  }
}

.hint-tooltip {
  position: absolute;
  bottom: calc(100% + 0.5rem);
  left: 50%;
  z-index: 10;
  width: max-content;
  max-width: 16rem;
  padding: 0.5rem 0.75rem;
  border-radius: 0.5rem;
  background: var(--site-ink);
  color: #fff;
  font-size: 0.8125rem;
  font-weight: 400;
  line-height: 1.4;
  text-align: center;
  opacity: 0;
  visibility: hidden;
  transform: translateX(-50%);
  transition:
    opacity 0.15s,
    visibility 0.15s;
}

.hint:hover .hint-tooltip,
.hint-button:focus + .hint-tooltip {
  opacity: 1;
  visibility: visible;
}

.hint-dismissed .hint-tooltip {
  opacity: 0;
  visibility: hidden;
}
</style>
