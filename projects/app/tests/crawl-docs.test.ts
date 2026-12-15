import { describe, expect, it } from "vitest";
import {
  buildLlmsFullTxt,
  buildLlmsTxt,
  buildRobotsTxt,
  buildSitemapXml,
  formatBlogMarkdownDocument,
  formatStaticMarkdownDocument,
} from "../shared/utils/crawl-docs";
import {
  normalizeBlogSlug,
  SITE_URL,
  STATIC_SITE_PAGES,
  toAbsoluteUrl,
  toBlogMarkdownPath,
} from "../shared/utils/site";

describe("site URL and slug helpers", () => {
  it("resolves absolute URLs cleanly", () => {
    expect(toAbsoluteUrl("/")).toBe(`${SITE_URL}/`);
    expect(toAbsoluteUrl("blog/niri")).toBe(`${SITE_URL}/blog/niri`);
    expect(toAbsoluteUrl("/blog/niri", `${SITE_URL}/`)).toBe(
      `${SITE_URL}/blog/niri`,
    );
    expect(toAbsoluteUrl("https://example.com/feed.xml")).toBe(
      "https://example.com/feed.xml",
    );
  });

  it("normalizes blog markdown paths", () => {
    expect(toBlogMarkdownPath("/blog/niri")).toBe("/blog/niri.md");
    expect(toBlogMarkdownPath("/blog/niri/")).toBe("/blog/niri.md");
    expect(toBlogMarkdownPath("/blog/niri.md")).toBe("/blog/niri.md");
    expect(toBlogMarkdownPath("blog/nested/post")).toBe(
      "/blog/nested/post.md",
    );
  });

  it("validates blog slugs and rejects traversal or malformed segments", () => {
    expect(normalizeBlogSlug("niri")).toBe("niri");
    expect(normalizeBlogSlug("nested/post-name")).toBe("nested/post-name");

    expect(normalizeBlogSlug("")).toBeNull();
    expect(normalizeBlogSlug("   ")).toBeNull();
    expect(normalizeBlogSlug(" niri")).toBeNull();
    expect(normalizeBlogSlug("/niri")).toBeNull();
    expect(normalizeBlogSlug("niri/")).toBeNull();
    expect(normalizeBlogSlug("../secret")).toBeNull();
    expect(normalizeBlogSlug("a/../b")).toBeNull();
    expect(normalizeBlogSlug("./niri")).toBeNull();
    expect(normalizeBlogSlug("a//b")).toBeNull();
    expect(normalizeBlogSlug("a\\b")).toBeNull();
    expect(normalizeBlogSlug("niri\0")).toBeNull();
  });
});

describe("buildRobotsTxt", () => {
  it("emits valid RFC 9309 directives without blocking /_nuxt/", () => {
    const robots = buildRobotsTxt();

    expect(robots).toContain("User-agent: *");
    expect(robots).toContain("Allow: /");
    expect(robots).toContain(`Sitemap: ${SITE_URL}/sitemap.xml`);
    expect(robots).toContain(`# LLMs index: ${SITE_URL}/llms.txt`);
    expect(robots).not.toContain("Disallow: /_nuxt");
    expect(robots.endsWith("\n")).toBe(true);
  });
});

describe("buildSitemapXml", () => {
  it("includes localized EN/ZH UI pages, canonical blog URLs, escaped XML, and newest-first order", () => {
    const xml = buildSitemapXml([
      {
        path: "/blog/older-post",
        title: "Older & Post",
        create: "2024-01-10",
      },
      {
        path: "/blog/newer-post&special",
        title: "Newer Post",
        create: "2026-12-01",
        update: "2026/12/10",
      },
    ]);

    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain(
      'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
    );
    expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');

    // Home and /zh pair with hreflang links and latest blog lastmod
    expect(xml).toContain(`<loc>${SITE_URL}/</loc>`);
    expect(xml).toContain(`<loc>${SITE_URL}/zh</loc>`);
    expect(xml).toContain(
      `<xhtml:link rel="alternate" hreflang="en" href="${SITE_URL}/" />`,
    );
    expect(xml).toContain(
      `<xhtml:link rel="alternate" hreflang="zh" href="${SITE_URL}/zh" />`,
    );
    expect(xml).toContain(
      `<xhtml:link rel="alternate" hreflang="x-default" href="${SITE_URL}/" />`,
    );
    expect(xml).toContain("<lastmod>2026-12-10</lastmod>");

    for (const page of STATIC_SITE_PAGES) {
      const zhPath = page.path === "/" ? "/zh" : `/zh${page.path}`;
      expect(xml).toContain(`<loc>${SITE_URL}${page.path}</loc>`);
      expect(xml).toContain(`<loc>${SITE_URL}${zhPath}</loc>`);
    }

    // Blog posts are canonicalized without /zh/blog/ duplication and XML-escaped
    const newerLoc = `<loc>${SITE_URL}/blog/newer-post&amp;special</loc>`;
    const olderLoc = `<loc>${SITE_URL}/blog/older-post</loc>`;
    expect(xml).toContain(newerLoc);
    expect(xml).toContain(olderLoc);
    expect(xml).not.toContain("/zh/blog/");
    expect(xml.indexOf(newerLoc)).toBeLessThan(xml.indexOf(olderLoc));
  });
});

describe("Markdown document formatters", () => {
  it("formats a blog post with clean YAML frontmatter, strips internal metadata, and preserves body", () => {
    const raw = `---
lang: zh
create: 2026-05-29
update: 2026-05-29
tags:
  - 同乐会
  - "tech:notes"
coverGenerated:
  provider: openai
  model: gpt-image-2
  acceptedVersion: 1
---

# 塑造人生观的几句话

正文第一段。
`;

    const formatted = formatBlogMarkdownDocument({
      path: "/blog/words-that-shape-my-outlook-of-life",
      title: "塑造人生观的几句话\n副标题",
      description: "第一行摘要\n  第二行摘要",
      create: "2026-05-29",
      update: "2026-05-29",
      lang: "zh",
      tags: ["同乐会", "tech:notes"],
      body: raw,
    });

    expect(formatted).toContain('title: "塑造人生观的几句话 副标题"');
    expect(formatted).toContain(
      `url: "${SITE_URL}/blog/words-that-shape-my-outlook-of-life"`,
    );
    expect(formatted).toContain(
      `markdown: "${SITE_URL}/blog/words-that-shape-my-outlook-of-life.md"`,
    );
    expect(formatted).toContain('description: "第一行摘要 第二行摘要"');
    expect(formatted).toContain('lang: "zh"');
    expect(formatted).toContain('created: "2026-05-29"');
    expect(formatted).not.toContain("updated:");
    expect(formatted).not.toContain("coverGenerated");
    expect(formatted).toContain('  - "同乐会"\n  - "tech:notes"');
    expect(formatted).toContain("# 塑造人生观的几句话\n\n正文第一段。\n");
  });

  it("includes updated date when different from created date", () => {
    const formatted = formatBlogMarkdownDocument({
      path: "/blog/niri",
      title: "Niri",
      create: "2024-09-01",
      update: "2024-09-15",
      body: "---\ntitle: Niri\n---\n\nHello world.",
    });

    expect(formatted).toContain('created: "2024-09-01"');
    expect(formatted).toContain('updated: "2024-09-15"');
  });

  it("formats static Markdown documents cleanly", () => {
    const formatted = formatStaticMarkdownDocument({
      title: "Now",
      path: "/now",
      markdownPath: "/now.md",
      description: "Current focus",
      body: "---\ntitle: now\n---\n\n### Status\n\n- Building tools\n",
    });

    expect(formatted).toBe(
      [
        "---",
        'title: "Now"',
        `url: "${SITE_URL}/now"`,
        `markdown: "${SITE_URL}/now.md"`,
        'description: "Current focus"',
        "---",
        "",
        "### Status",
        "",
        "- Building tools",
        "",
      ].join("\n"),
    );
  });
});

describe("buildLlmsTxt and buildLlmsFullTxt", () => {
  it("generates an llms.txt index ordered newest-first with single-line metadata", () => {
    const llms = buildLlmsTxt([
      {
        path: "/blog/old-note",
        title: "Old Note",
        create: "2023-05-05",
        lang: "zh",
      },
      {
        path: "/blog/new-note",
        title: "New\nNote",
        description: "Summary\nwith line break",
        create: "2026-12-01",
        lang: "en",
      },
    ]);

    expect(llms).toContain("# Finley Ge");
    expect(llms).toContain(`- Full-text corpus: ${SITE_URL}/llms-full.txt`);
    expect(llms).toContain(`- [Now](${SITE_URL}/now.md):`);
    expect(llms).toContain(`- [Uses](${SITE_URL}/uses.md):`);

    const newLine = `- [New Note](${SITE_URL}/blog/new-note.md): Summary with line break (2026-12-01, en)`;
    const oldLine = `- [Old Note](${SITE_URL}/blog/old-note.md) (2023-05-05, zh)`;
    expect(llms).toContain(newLine);
    expect(llms).toContain(oldLine);
    expect(llms.indexOf(newLine)).toBeLessThan(llms.indexOf(oldLine));
  });

  it("generates llms-full.txt including static pages and full stripped blog bodies", () => {
    const full = buildLlmsFullTxt(
      [
        {
          path: "/blog/first",
          title: "First Post",
          create: "2024-01-01",
          lang: "zh",
          tags: ["go"],
          body: "---\ntitle: First Post\n---\n\nFirst body content.",
        },
        {
          path: "/blog/second",
          title: "Second Post",
          create: "2026-01-01",
          lang: "en",
          tags: ["linux", "wayland"],
          body: "---\ntitle: Second Post\n---\n\nSecond body content.",
        },
      ],
      [
        {
          title: "Now",
          path: "/now",
          markdownPath: "/now.md",
          description: "What I am focused on",
          body: "---\ntitle: now\n---\n\nNow body content.",
        },
      ],
    );

    expect(full).toContain("## Now");
    expect(full).toContain(`- Markdown: ${SITE_URL}/now.md`);
    expect(full).toContain("Now body content.");

    expect(full).toContain("## Second Post");
    expect(full).toContain("- Tags: linux, wayland");
    expect(full).toContain("Second body content.");

    expect(full).toContain("## First Post");
    expect(full).toContain("First body content.");
    expect(full.indexOf("## Second Post")).toBeLessThan(
      full.indexOf("## First Post"),
    );
  });
});
