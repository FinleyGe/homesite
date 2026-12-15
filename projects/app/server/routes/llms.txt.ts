import { queryCollection } from "@nuxt/content/server";
import { buildLlmsTxt } from "#shared/utils/crawl-docs";
import { SITE_URL } from "#shared/utils/site";

export default defineEventHandler(async (event) => {
  const blogs = await queryCollection(event, "blog")
    .select("path", "title", "description", "create", "update", "lang", "tags")
    .all();

  setResponseHeader(event, "Content-Type", "text/plain; charset=utf-8");
  return buildLlmsTxt(blogs, SITE_URL);
});
