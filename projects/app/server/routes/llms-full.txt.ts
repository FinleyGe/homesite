import { queryCollection } from "@nuxt/content/server";
import type { BlogDocumentWithBody } from "#shared/utils/crawl-docs";
import { buildLlmsFullTxt } from "#shared/utils/crawl-docs";
import { SITE_URL } from "#shared/utils/site";
import {
  loadStaticAboutPageMeta,
  readRawBlogMarkdown,
} from "../utils/raw-content";

export default defineEventHandler(async (event) => {
  const blogs = await queryCollection(event, "blog")
    .select("path", "title", "description", "create", "update", "lang", "tags")
    .all();

  const [aboutPages, rawBodies] = await Promise.all([
    Promise.all([loadStaticAboutPageMeta("now"), loadStaticAboutPageMeta("uses")]),
    Promise.all(
      blogs.map(async (blog) => {
        const slug = blog.path.replace(/^\/blog\//, "");
        return readRawBlogMarkdown(slug);
      }),
    ),
  ]);

  const extraPages = aboutPages.filter(
    (page): page is NonNullable<typeof page> => page !== null,
  );

  const blogsWithBody: BlogDocumentWithBody[] = [];
  for (let i = 0; i < blogs.length; i += 1) {
    const blog = blogs[i];
    const body = rawBodies[i];
    if (blog && body !== null && body !== undefined) {
      blogsWithBody.push({ ...blog, body });
    }
  }

  setResponseHeader(event, "Content-Type", "text/plain; charset=utf-8");
  return buildLlmsFullTxt(blogsWithBody, extraPages, SITE_URL);
});
