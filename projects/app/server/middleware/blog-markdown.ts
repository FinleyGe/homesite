import { queryCollection } from "@nuxt/content/server";
import { formatBlogMarkdownDocument } from "#shared/utils/crawl-docs";
import { normalizeBlogSlug, SITE_URL } from "#shared/utils/site";
import { readRawBlogMarkdown } from "../utils/raw-content";

export default defineEventHandler(async (event) => {
  if (event.method !== "GET" && event.method !== "HEAD") {
    return;
  }

  const { pathname } = getRequestURL(event);
  if (!pathname.startsWith("/blog/") || !pathname.endsWith(".md")) {
    return;
  }

  const rawSegment = pathname.slice("/blog/".length, -".md".length);
  let decodedSlug: string;
  try {
    decodedSlug = decodeURIComponent(rawSegment);
  } catch {
    throw createError({
      statusCode: 404,
      statusMessage: "Blog markdown not found",
    });
  }

  const safeSlug = normalizeBlogSlug(decodedSlug);
  if (!safeSlug) {
    throw createError({
      statusCode: 404,
      statusMessage: "Blog markdown not found",
    });
  }

  const [blog, rawBody] = await Promise.all([
    queryCollection(event, "blog")
      .path(`/blog/${safeSlug}`)
      .select("path", "title", "description", "create", "update", "lang", "tags")
      .first(),
    readRawBlogMarkdown(safeSlug),
  ]);

  if (!blog || rawBody === null) {
    throw createError({
      statusCode: 404,
      statusMessage: "Blog markdown not found",
    });
  }

  setResponseHeader(event, "Content-Type", "text/markdown; charset=utf-8");
  return formatBlogMarkdownDocument({ ...blog, body: rawBody }, SITE_URL);
});
