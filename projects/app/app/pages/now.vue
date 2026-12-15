<script setup lang="ts">
import { toAbsoluteUrl } from "#shared/utils/site";

const { t } = useI18n();

const { data } = await useAsyncData("about-now", () =>
  queryCollection("about").where("title", "=", "now").first(),
);

useHead({
  link: [
    {
      rel: "alternate",
      type: "text/markdown",
      href: toAbsoluteUrl("/now.md"),
    },
  ],
});
</script>

<template>
  <AboutNotePage
    eyebrow="/now"
    :title="t('common.now')"
    :description="t('common.nowDescription')"
    title-id="now-title"
  >
    <ContentRenderer v-if="data" :value="data" />
  </AboutNotePage>
</template>
