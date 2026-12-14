import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  estimateReadingTime,
  extractFencedCodeBlocks,
  resolveBlogReadingTime,
  resolveReadingTimeMinutes,
  stripFrontmatter,
} from "../shared/utils/reading-time";

const readingTimeSchema = z
  .object({
    minutes: z.number().int().min(0),
    words: z.number().int().min(0),
  })
  .optional();

describe("blog readingTime frontmatter schema", () => {
  it("allows posts without readingTime metadata", () => {
    expect(readingTimeSchema.parse(undefined)).toBeUndefined();
  });

  it("accepts valid readingTime objects including zero for empty drafts", () => {
    expect(readingTimeSchema.parse({ minutes: 5, words: 1200 })).toEqual({
      minutes: 5,
      words: 1200,
    });
    expect(readingTimeSchema.parse({ minutes: 0, words: 0 })).toEqual({
      minutes: 0,
      words: 0,
    });
  });

  it("rejects negative or non-integer values", () => {
    expect(() => readingTimeSchema.parse({ minutes: -1, words: 10 })).toThrow();
    expect(() => readingTimeSchema.parse({ minutes: 1, words: -5 })).toThrow();
    expect(() => readingTimeSchema.parse({ minutes: 1.5, words: 10 })).toThrow();
    expect(() => readingTimeSchema.parse({ minutes: 1, words: 10.2 })).toThrow();
  });
});

describe("estimateReadingTime", () => {
  it("returns zero for empty content and frontmatter-only drafts", () => {
    expect(estimateReadingTime("")).toEqual({ minutes: 0, words: 0 });
    expect(
      estimateReadingTime(`---
lang: zh
create: 2026-12-11
tags:
---
`),
    ).toEqual({ minutes: 0, words: 0 });
  });

  it("excludes frontmatter metadata fields such as coverAlt, description, and ai notes", () => {
    const markdown = `---
lang: zh
create: 2026-12-11
tags:
  - test
coverAlt: 一段很长的封面图片替代文本描述，不应该计入正文阅读时间和字数统计。
description: 这是一段摘要描述，用来验证 frontmatter 内容会被彻底剔除。
ai:
  ratio: 50
  contributions:
    - model: Claude
      ratio: 50
      note: 这段模型贡献说明也不应该被统计进正文字数。
---

正文只有十个汉字而已。
`;

    expect(stripFrontmatter(markdown).trim()).toBe("正文只有十个汉字而已。");
    expect(estimateReadingTime(markdown)).toEqual({
      minutes: 1,
      words: 10,
    });
  });

  it("clamps short English posts to a minimum of 1 minute", () => {
    const result = estimateReadingTime(
      "This is a very short English troubleshooting note with twenty words in total for testing.",
    );

    expect(result.minutes).toBe(1);
    expect(result.words).toBe(15);
  });

  it("estimates pure Chinese and mixed Chinese/English prose accurately", () => {
    const chineseOnly = "中".repeat(700);
    expect(estimateReadingTime(chineseOnly)).toEqual({
      minutes: 2,
      words: 700,
    });

    const mixed = `${"测".repeat(350)} ${Array.from({ length: 200 }, () => "word").join(" ")}`;
    expect(estimateReadingTime(mixed)).toEqual({
      minutes: 2,
      words: 550,
    });
  });

  it("counts fenced code blocks by non-empty lines and handles edge fence forms", () => {
    const codeLines = Array.from({ length: 60 }, (_, idx) => `const v${idx} = ${idx};`).join("\n");
    const markdown = `${"码".repeat(350)}

~~~python

${codeLines}

~~~
`;

    expect(estimateReadingTime(markdown)).toEqual({
      minutes: 2,
      words: 350,
    });

    const edgeFences = `
  \`\`\`js
const indented = true;
  \`\`\`

\`\`\`
\`\`\`

\`\`\`ts
const unclosed = 1;
const stillCode = 2;
`;
    expect(extractFencedCodeBlocks(edgeFences)).toEqual({
      text: "\n\n",
      codeLines: 3,
      mermaidCount: 0,
    });

    const inlineAtStart = "```inline code``` words after";
    expect(extractFencedCodeBlocks(inlineAtStart)).toEqual({
      text: "```inline code``` words after",
      codeLines: 0,
      mermaidCount: 0,
    });
    expect(estimateReadingTime(inlineAtStart).words).toBe(4);
  });

  it("accounts for Mermaid diagrams using visual time instead of diagram syntax words", () => {
    const block = "```mermaid\nflowchart TD\n  A[Start Node] --> B[End Node]\n```\n";
    const eightDiagrams = block.repeat(8);

    expect(estimateReadingTime(eightDiagrams)).toEqual({
      minutes: 2,
      words: 0,
    });
  });

  it("applies decaying Medium-style viewing time for images and ignores image URLs", () => {
    const markdownImages = Array.from(
      { length: 12 },
      (_, i) => `![alt ${i}](https://cdn.example.com/images/long/path/pic-${i}.png)`,
    ).join("\n");
    const htmlImg = '<img src="https://example.com/photo.jpg" alt="photo" />';
    const mdcImg = ':spotlight-image{src="/images/demo.png" alt="demo"}';
    const linkedImg = "[![thumb](https://example.com/thumb.png)](https://example.com/full)";

    const combined = [markdownImages, htmlImg, mdcImg, linkedImg].join("\n");
    // 15 images: 12+11+10+9+8+7+6+5+4+3 + 5*3 = 90s = 1.5 min -> rounds to 2 min
    expect(estimateReadingTime(combined)).toEqual({
      minutes: 2,
      words: 0,
    });
  });

  it("keeps link anchor text while stripping URLs, bare links, footnotes, and HTML comments", () => {
    const markdown = `
Read [the official guide](https://example.com/very/long/documentation/url?ref=blog) first.
Also see https://another.example.com/foo/bar/baz for details[^1].

<!-- this comment contains many hidden words that should never be counted -->

[^1]: Footnote text
`;

    expect(estimateReadingTime(markdown)).toEqual({
      minutes: 1,
      words: 11,
    });
  });

  it("handles display math blocks and strips LaTeX commands inside inline math", () => {
    const displayMath = "$$\\int_0^\\infty e^{-x^2} dx = \\frac{\\sqrt{\\pi}}{2}$$\n".repeat(9);
    // 9 * 10s = 90s = 1.5 min -> rounds to 2 min
    expect(estimateReadingTime(displayMath)).toEqual({
      minutes: 2,
      words: 0,
    });

    const inlineMath = "公式：$工作总量 = 效率 \\times 工作时间$";
    expect(estimateReadingTime(inlineMath)).toEqual({
      minutes: 1,
      words: 12,
    });
  });
});

describe("resolveBlogReadingTime", () => {
  it("falls back to estimation when existing metadata is missing or invalid", () => {
    const body = "测".repeat(700);
    expect(resolveBlogReadingTime(body, undefined)).toEqual({
      minutes: 2,
      words: 700,
    });
    expect(resolveBlogReadingTime(body, { minutes: -3 })).toEqual({
      minutes: 2,
      words: 700,
    });
    expect(resolveBlogReadingTime(body, { minutes: Number.NaN })).toEqual({
      minutes: 2,
      words: 700,
    });
  });

  it("preserves explicit frontmatter minutes and falls back to estimated words when omitted", () => {
    const body = "测".repeat(700);
    expect(resolveBlogReadingTime(body, { minutes: 8.6 })).toEqual({
      minutes: 9,
      words: 700,
    });
    expect(resolveBlogReadingTime(body, { minutes: 0, words: 0 })).toEqual({
      minutes: 0,
      words: 0,
    });
    expect(resolveBlogReadingTime(body, { minutes: 4, words: 999 })).toEqual({
      minutes: 4,
      words: 999,
    });
  });
});

describe("resolveReadingTimeMinutes", () => {
  it("normalizes valid objects and numbers and rejects zero or non-finite values", () => {
    expect(resolveReadingTimeMinutes({ minutes: 5, words: 800 })).toBe(5);
    expect(resolveReadingTimeMinutes({ minutes: 2.6, words: 500 })).toBe(3);
    expect(resolveReadingTimeMinutes(4)).toBe(4);
    expect(resolveReadingTimeMinutes(1.4)).toBe(1);
    expect(resolveReadingTimeMinutes({ minutes: 0, words: 0 })).toBeNull();
    expect(resolveReadingTimeMinutes(0)).toBeNull();
    expect(resolveReadingTimeMinutes(-2)).toBeNull();
    expect(resolveReadingTimeMinutes(Number.NaN)).toBeNull();
    expect(resolveReadingTimeMinutes(null)).toBeNull();
    expect(resolveReadingTimeMinutes(undefined)).toBeNull();
  });
});
