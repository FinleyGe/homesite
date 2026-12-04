<script setup lang="ts">
import { Bot, PenFountain } from "@vicons/carbon";
import { onClickOutside } from "@vueuse/core";
import {
  formatAiRatio,
  getBlogAiSegments,
  normalizeBlogAi,
  resolveBlogAiRatio,
  type BlogAiMetadata,
} from "~/utils/blog-ai";

const props = withDefaults(
  defineProps<{
    ai?: BlogAiMetadata | null;
    compact?: boolean;
  }>(),
  {
    ai: null,
    compact: false,
  },
);

const { t } = useI18n();
const popoverId = useId();
const rootRef = ref<HTMLElement | null>(null);

const isHovered = ref(false);
const isFocused = ref(false);
const isPinned = ref(false);
let closeTimer: ReturnType<typeof setTimeout> | null = null;

const normalized = computed(() => normalizeBlogAi(props.ai));
const ratio = computed(() => resolveBlogAiRatio(props.ai));
const contributions = computed(() => normalized.value?.contributions ?? []);
const isZero = computed(
  () =>
    ratio.value === 0
    && (normalized.value?.ratio === 0 || contributions.value.length === 0),
);

const ratioLabel = computed(() => formatAiRatio(ratio.value));

const segments = computed(() =>
  getBlogAiSegments(ratio.value, contributions.value),
);

const contributionItems = computed(() => {
  let weightedIndex = 0;

  return contributions.value.map((item, index) => {
    const isWeighted = item.ratio !== null && item.ratio > 0;
    const toneIndex = isWeighted ? weightedIndex++ % 4 : 0;

    return {
      ...item,
      key: `${item.model}-${index}`,
      toneIndex,
      ratioText: item.ratio === null ? null : formatAiRatio(item.ratio),
    };
  });
});

const hasPopover = computed(
  () => contributions.value.length > 0 || ratio.value === 0,
);

const isOpen = computed(
  () => hasPopover.value && (isHovered.value || isFocused.value || isPinned.value),
);

const clearCloseTimer = () => {
  if (closeTimer) {
    clearTimeout(closeTimer);
    closeTimer = null;
  }
};

const handleMouseEnter = () => {
  if (!hasPopover.value) {
    return;
  }

  clearCloseTimer();
  isHovered.value = true;
};

const handleMouseLeave = () => {
  clearCloseTimer();
  closeTimer = setTimeout(() => {
    isHovered.value = false;
  }, 100);
};

const handleFocusIn = () => {
  if (!hasPopover.value) {
    return;
  }

  isFocused.value = true;
};

const handleFocusOut = (event: FocusEvent) => {
  const nextTarget = event.relatedTarget as Node | null;
  if (!rootRef.value?.contains(nextTarget)) {
    isFocused.value = false;
  }
};

const togglePinned = () => {
  if (!hasPopover.value) {
    return;
  }

  isPinned.value = !isPinned.value;
};

const closeAll = () => {
  clearCloseTimer();
  isHovered.value = false;
  isFocused.value = false;
  isPinned.value = false;
};

onClickOutside(rootRef, closeAll);

onBeforeUnmount(() => {
  clearCloseTimer();
});
</script>

<template>
  <div
    ref="rootRef"
    class="ai-meter"
    :class="{
      'ai-meter--compact': compact,
      'is-open': isOpen,
    }"
    @mouseenter="handleMouseEnter"
    @mouseleave="handleMouseLeave"
    @focusin="handleFocusIn"
    @focusout="handleFocusOut"
    @keydown.escape="closeAll"
  >
    <component
      :is="hasPopover ? 'button' : 'div'"
      :type="hasPopover ? 'button' : undefined"
      class="ai-meter__trigger"
      :class="{
        'ai-meter__trigger--interactive': hasPopover,
        'ai-meter__trigger--zero': isZero,
      }"
      :aria-expanded="hasPopover ? isOpen : undefined"
      :aria-controls="hasPopover ? popoverId : undefined"
      :aria-label="
        hasPopover
          ? isZero
            ? t('blog.aiZeroAria')
            : t('blog.aiContributionsAria', { ratio: ratioLabel })
          : undefined
      "
      @click="togglePinned"
    >
      <template v-if="isZero">
        <PenFountain
          class="ai-meter__icon ai-meter__icon--zero"
          aria-hidden="true"
        />
        <span
          class="ai-meter__zero-label"
          :class="{ 'ai-meter__value--hint': hasPopover }"
        >
          {{ t("blog.aiNone") }}
        </span>
      </template>

      <template v-else>
        <Bot class="ai-meter__icon" aria-hidden="true" />

        <span
          class="ai-meter__track"
          role="progressbar"
          :aria-label="t('blog.aiConcentration')"
          :aria-valuenow="ratio"
          aria-valuemin="0"
          aria-valuemax="100"
          :aria-valuetext="ratioLabel"
        >
          <span
            v-for="segment in segments"
            :key="segment.key"
            class="ai-meter__segment"
            :class="`ai-meter__segment--tone-${segment.toneIndex}`"
            :style="{ width: `${segment.width}%` }"
          />
        </span>

        <span
          class="ai-meter__value"
          :class="{ 'ai-meter__value--hint': hasPopover }"
        >
          {{ ratioLabel }}
        </span>
      </template>
    </component>

    <div
      v-if="hasPopover"
      :id="popoverId"
      class="ai-meter__popover"
      role="region"
      :aria-label="t('blog.aiConcentration')"
    >
      <div class="ai-meter__popover-header">
        <span class="ai-meter__popover-title">{{ t("blog.aiConcentration") }}</span>
        <span class="ai-meter__popover-total">{{ ratioLabel }}</span>
      </div>

      <ul v-if="contributionItems.length" class="ai-meter__list">
        <li
          v-for="item in contributionItems"
          :key="item.key"
          class="ai-meter__item"
        >
          <span
            class="ai-meter__swatch"
            :class="`ai-meter__swatch--tone-${item.toneIndex}`"
            aria-hidden="true"
          />

          <div class="ai-meter__item-body">
            <div class="ai-meter__item-row">
              <span class="ai-meter__model">{{ item.model }}</span>
              <span v-if="item.ratioText" class="ai-meter__item-ratio">
                {{ item.ratioText }}
              </span>
            </div>

            <p v-if="item.note" class="ai-meter__item-note">
              {{ item.note }}
            </p>
          </div>
        </li>
      </ul>

      <p v-else class="ai-meter__empty">
        {{ t("blog.aiZeroNote") }}
      </p>
    </div>
  </div>
</template>

<style scoped>
.ai-meter {
  --ai-tone-0: var(--color-accent);
  --ai-tone-1: var(--color-warning);
  --ai-tone-2: #4d6b7a;
  --ai-tone-3: #58765f;
  --ai-tone-4: var(--color-text-muted);

  position: relative;
  display: inline-flex;
  align-items: center;
  justify-self: start;
  width: fit-content;
  max-width: 100%;
}

:global(.dark) .ai-meter,
:global(.dark-mode) .ai-meter {
  --ai-tone-2: #7ea2b3;
  --ai-tone-3: #7da687;
}

.ai-meter__trigger {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 30px;
  max-width: 100%;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xs);
  background-color: var(--color-bg);
  color: var(--color-text-secondary);
  font: inherit;
  font-size: 0.8125rem;
  line-height: 1;
  padding: 0 10px;
  text-align: left;
  transition:
    border-color 150ms var(--ease-out),
    background-color 150ms var(--ease-out),
    color 150ms var(--ease-out);
}

.ai-meter--compact .ai-meter__trigger {
  gap: 7px;
  min-height: 28px;
  background-color: var(--color-surface);
  font-size: 0.75rem;
  padding: 0 8px;
}

.ai-meter__trigger--zero {
  gap: 6px;
}

.ai-meter__trigger--interactive {
  cursor: pointer;
}

.ai-meter__trigger--interactive:hover,
.ai-meter.is-open .ai-meter__trigger--interactive {
  border-color: var(--color-border-strong);
  background-color: var(--color-surface);
  color: var(--color-text);
}

.ai-meter__icon {
  flex-shrink: 0;
  width: 15px;
  height: 15px;
  color: var(--color-text-muted);
}

.ai-meter--compact .ai-meter__icon {
  width: 14px;
  height: 14px;
}

.ai-meter__icon--zero {
  color: var(--color-positive);
}

.ai-meter__zero-label {
  flex-shrink: 0;
  color: inherit;
  font-size: 0.75rem;
  font-weight: 500;
  line-height: 1;
}

.ai-meter__track {
  display: flex;
  flex-shrink: 0;
  width: 96px;
  height: 6px;
  overflow: hidden;
  border-radius: 999px;
  background-color: var(--color-surface-raised);
  box-shadow: inset 0 0 0 1px var(--color-border);
}

.ai-meter--compact .ai-meter__track {
  width: 64px;
  height: 5px;
}

.ai-meter__segment {
  display: block;
  height: 100%;
  transition: width 220ms var(--ease-out);
}

.ai-meter__segment + .ai-meter__segment {
  box-shadow: inset 1px 0 0 var(--color-surface);
}

.ai-meter__segment--tone-0,
.ai-meter__swatch--tone-0 {
  background-color: var(--ai-tone-0);
}

.ai-meter__segment--tone-1,
.ai-meter__swatch--tone-1 {
  background-color: var(--ai-tone-1);
}

.ai-meter__segment--tone-2,
.ai-meter__swatch--tone-2 {
  background-color: var(--ai-tone-2);
}

.ai-meter__segment--tone-3,
.ai-meter__swatch--tone-3 {
  background-color: var(--ai-tone-3);
}

.ai-meter__segment--tone-4,
.ai-meter__swatch--tone-4 {
  background-color: var(--ai-tone-4);
}

.ai-meter__value {
  flex-shrink: 0;
  color: var(--color-text);
  font-family: var(--font-code);
  font-size: 0.75rem;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.ai-meter__value--hint {
  text-decoration: underline dotted var(--color-border-strong);
  text-underline-offset: 3px;
}

.ai-meter__popover {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  z-index: 30;
  min-width: 240px;
  width: max-content;
  max-width: min(320px, calc(100vw - 48px));
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-md);
  background-color: var(--color-surface);
  box-shadow: var(--shadow-md);
  padding: 12px 14px;
  opacity: 0;
  pointer-events: none;
  transform: translateY(4px);
  visibility: hidden;
  transition:
    opacity 150ms var(--ease-out),
    transform 150ms var(--ease-out),
    visibility 150ms var(--ease-out);
}

.ai-meter__popover::before {
  content: "";
  position: absolute;
  top: -10px;
  right: 0;
  left: 0;
  height: 10px;
}

.ai-meter.is-open .ai-meter__popover {
  opacity: 1;
  pointer-events: auto;
  transform: translateY(0);
  visibility: visible;
}

.ai-meter__popover-header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--color-border);
}

.ai-meter__popover-title {
  color: var(--color-text-muted);
  font-size: 0.75rem;
  font-weight: 500;
}

.ai-meter__popover-total {
  color: var(--color-text);
  font-family: var(--font-code);
  font-size: 0.75rem;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.ai-meter__list {
  display: grid;
  gap: 10px;
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
}

.ai-meter__item {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.ai-meter__swatch {
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  margin-top: 5px;
  border-radius: 999px;
}

.ai-meter__item-body {
  min-width: 0;
  flex: 1 1 auto;
}

.ai-meter__item-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.ai-meter__model {
  color: var(--color-text);
  font-family: var(--font-code);
  font-size: 0.75rem;
  font-weight: 500;
  line-height: 1.45;
  overflow-wrap: anywhere;
}

.ai-meter__item-ratio {
  flex-shrink: 0;
  color: var(--color-text-secondary);
  font-family: var(--font-code);
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
}

.ai-meter__item-note {
  margin: 2px 0 0;
  color: var(--color-text-muted);
  font-size: 0.75rem;
  line-height: 1.5;
}

.ai-meter__empty {
  margin: 10px 0 0;
  color: var(--color-text-secondary);
  font-size: 0.8125rem;
  line-height: 1.5;
}
</style>
