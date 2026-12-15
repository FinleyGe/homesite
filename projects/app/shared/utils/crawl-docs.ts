import { stripFrontmatter } from "./reading-time";
import {
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_URL,
  STATIC_SITE_PAGES,
  toAbsoluteUrl,
  toBlogMarkdownPath,
} from "./site";

export type BlogDocumentMeta = {
  path: string;
  title: string;
  description?: string | null;
  create?: string | null;
  update?: string | null;
  lang?: string | null;
  tags?: readonly string[] | null;
};

export type BlogDocumentWithBody = BlogDocumentMeta & {
  body: string;
};

export type StaticMarkdownMeta = {
  title: string;
  path: string;
  markdownPath: string;
  description?: string;
  body: string;
};

const ISO_DATE_PREFIX_RE = /^(\d{4})[-/](\d{2})[-/](\d{2})/;

/**
 * Collapses whitespace and newlines into a single trimmed line.
 */
export function normalizeSingleLine(value?: string | null): string {
  if (!value) {
    return "";
  }

  return value.replace(/\s+/g, " ").trim();
}

/**
 * Extracts and validates a `YYYY-MM-DD` date prefix from date-like frontmatter strings.
 */
export function normalizeIsoDate(value?: string | null): string | undefined {
  if (!value) {
    return undefined;
  }

  const match = value.trim().match(ISO_DATE_PREFIX_RE);
  if (!match) {
    return undefined;
  }

  const year = match[1];
  const month = Number.parseInt(match[2] ?? "", 10);
  const day = Number.parseInt(match[3] ?? "", 10);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return undefined;
  }

  return `${year}-${match[2]}-${match[3]}`;
}

/**
 * Escapes XML special characters for safe inclusion inside sitemap elements and attributes.
 */
export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Sorts blog entries newest-first by creation/update date, breaking ties deterministically by path.
 */
export function sortBlogsByDateDesc<
  T extends Pick<BlogDocumentMeta, "create" | "update" | "path">,
>(blogs: readonly T[]): T[] {
  return [...blogs].sort((a, b) => {
    const dateA =
      normalizeIsoDate(a.create) ?? normalizeIsoDate(a.update) ?? "";
    const dateB =
      normalizeIsoDate(b.create) ?? normalizeIsoDate(b.update) ?? "";

    if (dateA !== dateB) {
      return dateA > dateB ? -1 : 1;
    }

    return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
  });
}

function getLatestBlogDate(blogs: readonly BlogDocumentMeta[]): string | undefined {
  let latest: string | undefined;

  for (const blog of blogs) {
    const candidate =
      normalizeIsoDate(blog.update) ?? normalizeIsoDate(blog.create);
    if (candidate && (!latest || candidate > latest)) {
      latest = candidate;
    }
  }

  return latest;
}

/**
 * Builds the static `robots.txt` file pointing crawlers to the XML sitemap and `llms.txt`.
 */
export function buildRobotsTxt(siteUrl = SITE_URL): string {
  const sitemapUrl = toAbsoluteUrl("/sitemap.xml", siteUrl);
  const llmsUrl = toAbsoluteUrl("/llms.txt", siteUrl);

  return [
    `# ${SITE_NAME}'s Homesite`,
    `# LLMs index: ${llmsUrl}`,
    "",
    "User-agent: *",
    "Allow: /",
    "",
    `Sitemap: ${sitemapUrl}`,
    "",
  ].join("\n");
}

function renderStaticSitemapUrlEntry(
  loc: string,
  enUrl: string,
  zhUrl: string,
  lastmod?: string,
): string {
  const lines = [
    "  <url>",
    `    <loc>${escapeXml(loc)}</loc>`,
  ];

  if (lastmod) {
    lines.push(`    <lastmod>${escapeXml(lastmod)}</lastmod>`);
  }

  lines.push(
    `    <xhtml:link rel="alternate" hreflang="en" href="${escapeXml(enUrl)}" />`,
    `    <xhtml:link rel="alternate" hreflang="zh" href="${escapeXml(zhUrl)}" />`,
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(enUrl)}" />`,
    "  </url>",
  );

  return lines.join("\n");
}

/**
 * Builds `sitemap.xml` with localized EN/ZH UI pages and canonical blog post URLs.
 */
export function buildSitemapXml(
  blogs: readonly BlogDocumentMeta[],
  siteUrl = SITE_URL,
): string {
  const latestBlogDate = getLatestBlogDate(blogs);
  const urlEntries: string[] = [];

  for (const page of STATIC_SITE_PAGES) {
    const enUrl = toAbsoluteUrl(page.path, siteUrl);
    const zhPath = page.path === "/" ? "/zh" : `/zh${page.path}`;
    const zhUrl = toAbsoluteUrl(zhPath, siteUrl);
    const lastmod =
      page.path === "/" || page.path === "/blog" ? latestBlogDate : undefined;

    urlEntries.push(renderStaticSitemapUrlEntry(enUrl, enUrl, zhUrl, lastmod));
    urlEntries.push(renderStaticSitemapUrlEntry(zhUrl, enUrl, zhUrl, lastmod));
  }

  for (const blog of sortBlogsByDateDesc(blogs)) {
    const loc = toAbsoluteUrl(blog.path, siteUrl);
    const lastmod =
      normalizeIsoDate(blog.update) ?? normalizeIsoDate(blog.create);
    const lines = ["  <url>", `    <loc>${escapeXml(loc)}</loc>`];

    if (lastmod) {
      lines.push(`    <lastmod>${escapeXml(lastmod)}</lastmod>`);
    }

    lines.push("  </url>");
    urlEntries.push(lines.join("\n"));
  }

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...urlEntries,
    "</urlset>",
    "",
  ].join("\n");
}

function buildYamlFrontmatter(lines: readonly string[]): string {
  return ["---", ...lines, "---"].join("\n");
}

/**
 * Formats a blog post as a clean standalone Markdown document with normalized YAML frontmatter.
 */
export function formatBlogMarkdownDocument(
  doc: BlogDocumentWithBody,
  siteUrl = SITE_URL,
): string {
  const title = normalizeSingleLine(doc.title) || doc.path;
  const description = normalizeSingleLine(doc.description);
  const lang = normalizeSingleLine(doc.lang);
  const created = normalizeIsoDate(doc.create);
  const updated = normalizeIsoDate(doc.update);
  const tags = (doc.tags ?? [])
    .map((tag) => normalizeSingleLine(tag))
    .filter(Boolean);

  const metaLines: string[] = [
    `title: ${JSON.stringify(title)}`,
    `url: ${JSON.stringify(toAbsoluteUrl(doc.path, siteUrl))}`,
    `markdown: ${JSON.stringify(toAbsoluteUrl(toBlogMarkdownPath(doc.path), siteUrl))}`,
  ];

  if (description) {
    metaLines.push(`description: ${JSON.stringify(description)}`);
  }

  if (lang) {
    metaLines.push(`lang: ${JSON.stringify(lang)}`);
  }

  if (created) {
    metaLines.push(`created: ${JSON.stringify(created)}`);
  }

  if (updated && updated !== created) {
    metaLines.push(`updated: ${JSON.stringify(updated)}`);
  }

  if (tags.length > 0) {
    metaLines.push("tags:");
    for (const tag of tags) {
      metaLines.push(`  - ${JSON.stringify(tag)}`);
    }
  }

  const frontmatter = buildYamlFrontmatter(metaLines);
  const body = stripFrontmatter(doc.body).trim();

  return body ? `${frontmatter}\n\n${body}\n` : `${frontmatter}\n`;
}

/**
 * Formats a static content page (`/now`, `/uses`) as a standalone Markdown document.
 */
export function formatStaticMarkdownDocument(
  doc: StaticMarkdownMeta,
  siteUrl = SITE_URL,
): string {
  const title = normalizeSingleLine(doc.title) || doc.path;
  const description = normalizeSingleLine(doc.description);

  const metaLines: string[] = [
    `title: ${JSON.stringify(title)}`,
    `url: ${JSON.stringify(toAbsoluteUrl(doc.path, siteUrl))}`,
    `markdown: ${JSON.stringify(toAbsoluteUrl(doc.markdownPath, siteUrl))}`,
  ];

  if (description) {
    metaLines.push(`description: ${JSON.stringify(description)}`);
  }

  const frontmatter = buildYamlFrontmatter(metaLines);
  const body = stripFrontmatter(doc.body).trim();

  return body ? `${frontmatter}\n\n${body}\n` : `${frontmatter}\n`;
}

/**
 * Builds `/llms.txt` following the llmstxt.org index format.
 */
export function buildLlmsTxt(
  blogs: readonly BlogDocumentMeta[],
  siteUrl = SITE_URL,
): string {
  const lines: string[] = [
    `# ${SITE_NAME}`,
    "",
    `> ${SITE_DESCRIPTION}`,
    "",
    `- Canonical site: ${toAbsoluteUrl("/", siteUrl)}`,
    `- Full-text corpus: ${toAbsoluteUrl("/llms-full.txt", siteUrl)}`,
    `- RSS feed: ${toAbsoluteUrl("/blog/rss.xml", siteUrl)}`,
    `- Sitemap: ${toAbsoluteUrl("/sitemap.xml", siteUrl)}`,
    "",
    "Pages are served as pre-rendered HTML at their canonical URLs. All blog posts and selected note pages also provide clean Markdown at their corresponding `.md` URLs.",
    "",
    "## Site Pages",
    "",
  ];

  for (const page of STATIC_SITE_PAGES) {
    const targetUrl = toAbsoluteUrl(page.markdownPath ?? page.path, siteUrl);
    lines.push(`- [${page.title}](${targetUrl}): ${page.description}`);
  }

  lines.push("", "## Blog Posts", "");

  for (const blog of sortBlogsByDateDesc(blogs)) {
    const title = normalizeSingleLine(blog.title) || blog.path;
    const markdownUrl = toAbsoluteUrl(toBlogMarkdownPath(blog.path), siteUrl);
    const description = normalizeSingleLine(blog.description);
    const date = normalizeIsoDate(blog.update) ?? normalizeIsoDate(blog.create);
    const lang = normalizeSingleLine(blog.lang);
    const metaParts = [date, lang].filter(Boolean);
    const metaSuffix =
      metaParts.length > 0 ? ` (${metaParts.join(", ")})` : "";

    if (description) {
      lines.push(
        `- [${title}](${markdownUrl}): ${description}${metaSuffix}`,
      );
    } else {
      lines.push(`- [${title}](${markdownUrl})${metaSuffix}`);
    }
  }

  lines.push("");
  return lines.join("\n");
}

/**
 * Builds `/llms-full.txt` combining note pages and all blog posts in full Markdown.
 */
export function buildLlmsFullTxt(
  blogs: readonly BlogDocumentWithBody[],
  extraPages: readonly StaticMarkdownMeta[],
  siteUrl = SITE_URL,
): string {
  const lines: string[] = [
    `# ${SITE_NAME}`,
    "",
    `> ${SITE_DESCRIPTION}`,
    "",
    `- Canonical site: ${toAbsoluteUrl("/", siteUrl)}`,
    `- LLMs index: ${toAbsoluteUrl("/llms.txt", siteUrl)}`,
    `- RSS feed: ${toAbsoluteUrl("/blog/rss.xml", siteUrl)}`,
    `- Sitemap: ${toAbsoluteUrl("/sitemap.xml", siteUrl)}`,
  ];

  for (const page of extraPages) {
    const title = normalizeSingleLine(page.title) || page.path;
    const description = normalizeSingleLine(page.description);
    const body = stripFrontmatter(page.body).trim();

    lines.push(
      "",
      "---",
      "",
      `## ${title}`,
      "",
      `- URL: ${toAbsoluteUrl(page.path, siteUrl)}`,
      `- Markdown: ${toAbsoluteUrl(page.markdownPath, siteUrl)}`,
    );

    if (description) {
      lines.push(`- Description: ${description}`);
    }

    if (body) {
      lines.push("", body);
    }
  }

  for (const blog of sortBlogsByDateDesc(blogs)) {
    const title = normalizeSingleLine(blog.title) || blog.path;
    const description = normalizeSingleLine(blog.description);
    const created = normalizeIsoDate(blog.create);
    const updated = normalizeIsoDate(blog.update);
    const lang = normalizeSingleLine(blog.lang);
    const tags = (blog.tags ?? [])
      .map((tag) => normalizeSingleLine(tag))
      .filter(Boolean);
    const body = stripFrontmatter(blog.body).trim();

    lines.push(
      "",
      "---",
      "",
      `## ${title}`,
      "",
      `- URL: ${toAbsoluteUrl(blog.path, siteUrl)}`,
      `- Markdown: ${toAbsoluteUrl(toBlogMarkdownPath(blog.path), siteUrl)}`,
    );

    if (created) {
      lines.push(`- Created: ${created}`);
    }

    if (updated && updated !== created) {
      lines.push(`- Updated: ${updated}`);
    }

    if (lang) {
      lines.push(`- Language: ${lang}`);
    }

    if (tags.length > 0) {
      lines.push(`- Tags: ${tags.join(", ")}`);
    }

    if (description) {
      lines.push(`- Description: ${description}`);
    }

    if (body) {
      lines.push("", body);
    }
  }

  lines.push("");
  return lines.join("\n");
}
