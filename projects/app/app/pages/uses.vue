<script setup lang="ts">
import { toAbsoluteUrl } from "#shared/utils/site";

const { t } = useI18n();

const { data } = await useAsyncData("about-uses", () =>
  queryCollection("about").where("title", "=", "uses").first(),
);

useHead({
  link: [
    {
      rel: "alternate",
      type: "text/markdown",
      href: toAbsoluteUrl("/uses.md"),
    },
  ],
});
</script>

<template>
  <AboutNotePage
    eyebrow="/uses"
    :title="t('common.uses')"
    :description="t('common.usesDescription')"
    title-id="uses-title"
  >
    <ContentRenderer v-if="data" :value="data" />
  </AboutNotePage>
</template>
