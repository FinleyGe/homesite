import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  clampAiRatio,
  formatAiRatio,
  getBlogAiSegments,
  normalizeBlogAi,
  resolveBlogAiRatio,
} from "../app/utils/blog-ai";

const blogAiSchema = z
  .object({
    ratio: z.number().min(0).max(100).optional(),
    contributions: z
      .array(
        z.object({
          model: z.string(),
          ratio: z.number().min(0).max(100).optional(),
          note: z.string().optional(),
        }),
      )
      .optional(),
  })
  .optional();

describe("blog AI frontmatter schema", () => {
  it("allows posts without ai metadata", () => {
    expect(blogAiSchema.parse(undefined)).toBeUndefined();
  });

  it("accepts ai concentration and model contributions", () => {
    const parsed = blogAiSchema.parse({
      ratio: 35,
      contributions: [
        {
          model: "Claude Opus 4.6",
          ratio: 25,
          note: "结构梳理与文字润色",
        },
        {
          model: "GPT-5.4",
          ratio: 10,
          note: "代码片段校验",
        },
      ],
    });

    expect(parsed?.ratio).toBe(35);
    expect(parsed?.contributions).toHaveLength(2);
  });

  it("rejects out-of-range ratios", () => {
    expect(() => blogAiSchema.parse({ ratio: -1 })).toThrow();
    expect(() => blogAiSchema.parse({ ratio: 101 })).toThrow();
    expect(() =>
      blogAiSchema.parse({
        contributions: [{ model: "Claude", ratio: 120 }],
      }),
    ).toThrow();
  });
});

describe("blog AI normalization helpers", () => {
  it("returns null when metadata is missing or empty", () => {
    expect(normalizeBlogAi(undefined)).toBeNull();
    expect(normalizeBlogAi(null)).toBeNull();
    expect(normalizeBlogAi({})).toBeNull();
    expect(normalizeBlogAi({ contributions: [] })).toBeNull();
  });

  it("preserves explicit 0% ratio and defaults missing metadata to 0%", () => {
    const result = normalizeBlogAi({ ratio: 0 });
    expect(result).toEqual({
      ratio: 0,
      contributions: [],
    });
    expect(formatAiRatio(result!.ratio!)).toBe("0%");
    expect(getBlogAiSegments(0, [])).toEqual([]);
    expect(resolveBlogAiRatio(undefined)).toBe(0);
    expect(resolveBlogAiRatio(null)).toBe(0);
    expect(resolveBlogAiRatio({})).toBe(0);
    expect(resolveBlogAiRatio({ ratio: 35 })).toBe(35);
  });

  it("derives total ratio from per-model contributions when top-level ratio is omitted", () => {
    const result = normalizeBlogAi({
      contributions: [
        { model: "Claude Opus 4.6", ratio: 22.5, note: "  草稿润色  " },
        { model: "GPT-5.4", ratio: 12.5 },
        { model: "   ", ratio: 10 },
      ],
    });

    expect(result).toEqual({
      ratio: 35,
      contributions: [
        { model: "Claude Opus 4.6", ratio: 22.5, note: "草稿润色" },
        { model: "GPT-5.4", ratio: 12.5, note: null },
      ],
    });
  });

  it("clamps ratios safely", () => {
    expect(clampAiRatio(-5)).toBe(0);
    expect(clampAiRatio(142)).toBe(100);
    expect(clampAiRatio(33.34)).toBe(33.3);
  });

  it("builds progress bar segments for weighted, unweighted, and remainder cases", () => {
    expect(
      getBlogAiSegments(40, [
        { model: "Claude", ratio: null, note: "润色" },
      ]),
    ).toEqual([
      { key: "total", label: "AI", width: 40, toneIndex: 0 },
    ]);

    expect(
      getBlogAiSegments(40, [
        { model: "Claude", ratio: 25, note: null },
        { model: "GPT", ratio: 10, note: null },
      ]),
    ).toEqual([
      { key: "Claude-0", label: "Claude", width: 25, toneIndex: 0 },
      { key: "GPT-1", label: "GPT", width: 10, toneIndex: 1 },
      { key: "other", label: "AI", width: 5, toneIndex: 4 },
    ]);

    expect(
      getBlogAiSegments(30, [
        { model: "Claude", ratio: 40, note: null },
        { model: "GPT", ratio: 20, note: null },
      ]),
    ).toEqual([
      { key: "Claude-0", label: "Claude", width: 20, toneIndex: 0 },
      { key: "GPT-1", label: "GPT", width: 10, toneIndex: 1 },
    ]);
  });
});
