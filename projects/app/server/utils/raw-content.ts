import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import type { StaticMarkdownMeta } from "#shared/utils/crawl-docs";
import { formatStaticMarkdownDocument } from "#shared/utils/crawl-docs";
import {
  normalizeBlogSlug,
  SITE_URL,
  STATIC_SITE_PAGES,
} from "#shared/utils/site";

function isEnoentError(error: unknown): boolean {
  return (
    typeof error === "object"
    && error !== null
    && "code" in error
    && (error as { code?: unknown }).code === "ENOENT"
  );
}

function resolveContentDir(): string {
  const config = useRuntimeConfig();
  const configured =
    typeof config.contentDir === "string" && config.contentDir.trim()
      ? config.contentDir
      : resolve(process.cwd(), "content");

  return resolve(configured);
}

async function readSafeMarkdownFile(
  baseDir: string,
  relativePath: string,
): Promise<string | null> {
  const filePath = resolve(baseDir, relativePath);
  if (!filePath.startsWith(`${baseDir}${sep}`)) {
    return null;
  }

  try {
    return await readFile(filePath, "utf8");
  } catch (error) {
    if (isEnoentError(error)) {
      return null;
    }
    throw error;
  }
}

/**
 * Reads a raw blog Markdown file from `content/blog/<slug>.md` with path traversal protection.
 */
export async function readRawBlogMarkdown(
  slug: string,
): Promise<string | null> {
  const safeSlug = normalizeBlogSlug(slug);
  if (!safeSlug) {
    return null;
  }

  const blogDir = resolve(resolveContentDir(), "blog");
  return readSafeMarkdownFile(blogDir, `${safeSlug}.md`);
}

/**
 * Reads a raw about-collection Markdown file (`now` or `uses`).
 */
export async function readRawAboutMarkdown(
  name: "now" | "uses",
): Promise<string | null> {
  const aboutDir = resolve(resolveContentDir(), "about");
  return readSafeMarkdownFile(aboutDir, `${name}.md`);
}

/**
 * Loads raw Markdown and site metadata for static note pages (`/now`, `/uses`).
 */
export async function loadStaticAboutPageMeta(
  name: "now" | "uses",
): Promise<StaticMarkdownMeta | null> {
  const pagePath = `/${name}`;
  const page = STATIC_SITE_PAGES.find((item) => item.path === pagePath);
  const body = await readRawAboutMarkdown(name);

  if (!page || body === null) {
    return null;
  }

  return {
    title: page.title,
    path: page.path,
    markdownPath: page.markdownPath ?? `/${name}.md`,
    description: page.description,
    body,
  };
}

/**
 * Creates a Nitro event handler serving a static note page as `text/markdown`.
 */
export function createStaticAboutMarkdownHandler(name: "now" | "uses") {
  return defineEventHandler(async (event) => {
    const doc = await loadStaticAboutPageMeta(name);
    if (!doc) {
      throw createError({
        statusCode: 404,
        statusMessage: "Markdown document not found",
      });
    }

    setResponseHeader(event, "Content-Type", "text/markdown; charset=utf-8");
    return formatStaticMarkdownDocument(doc, SITE_URL);
  });
}
