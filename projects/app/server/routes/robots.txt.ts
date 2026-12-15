import { buildRobotsTxt } from "#shared/utils/crawl-docs";
import { SITE_URL } from "#shared/utils/site";

export default defineEventHandler((event) => {
  setResponseHeader(event, "Content-Type", "text/plain; charset=utf-8");
  return buildRobotsTxt(SITE_URL);
});
