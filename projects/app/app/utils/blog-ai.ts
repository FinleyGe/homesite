export type BlogAiContribution = {
  model: string;
  ratio?: number;
  note?: string;
};

export type BlogAiMetadata = {
  ratio?: number;
  contributions?: BlogAiContribution[];
};

export type NormalizedBlogAiContribution = {
  model: string;
  ratio: number | null;
  note: string | null;
};

export type NormalizedBlogAi = {
  ratio: number | null;
  contributions: NormalizedBlogAiContribution[];
};

export type BlogAiProgressSegment = {
  key: string;
  label: string;
  width: number;
  toneIndex: number;
};

export const clampAiRatio = (value: number): number => {
  const clamped = Math.min(100, Math.max(0, value));
  return Math.round(clamped * 10) / 10;
};

export const formatAiRatio = (ratio: number): string => {
  return `${clampAiRatio(ratio)}%`;
};

export const resolveBlogAiRatio = (ai?: BlogAiMetadata | null): number => {
  return normalizeBlogAi(ai)?.ratio ?? 0;
};

export const normalizeBlogAi = (
  ai?: BlogAiMetadata | null,
): NormalizedBlogAi | null => {
  if (!ai) {
    return null;
  }

  const contributions: NormalizedBlogAiContribution[] = [];

  for (const item of ai.contributions ?? []) {
    const model = item.model?.trim();
    if (!model) {
      continue;
    }

    const ratio =
      typeof item.ratio === "number" && Number.isFinite(item.ratio)
        ? clampAiRatio(item.ratio)
        : null;
    const note = item.note?.trim() || null;

    contributions.push({
      model,
      ratio,
      note,
    });
  }

  let ratio: number | null = null;
  if (typeof ai.ratio === "number" && Number.isFinite(ai.ratio)) {
    ratio = clampAiRatio(ai.ratio);
  }
  else {
    const measuredRatios = contributions
      .map((item) => item.ratio)
      .filter((value): value is number => value !== null);

    if (measuredRatios.length > 0) {
      ratio = clampAiRatio(measuredRatios.reduce((sum, value) => sum + value, 0));
    }
  }

  if (ratio === null && contributions.length === 0) {
    return null;
  }

  return {
    ratio,
    contributions,
  };
};

export const getBlogAiSegments = (
  ratio: number,
  contributions: NormalizedBlogAiContribution[],
): BlogAiProgressSegment[] => {
  const normalizedRatio = clampAiRatio(ratio);
  if (normalizedRatio <= 0) {
    return [];
  }

  const weighted = contributions.filter(
    (item): item is NormalizedBlogAiContribution & { ratio: number } =>
      item.ratio !== null && item.ratio > 0,
  );

  if (weighted.length === 0) {
    return [
      {
        key: "total",
        label: "AI",
        width: normalizedRatio,
        toneIndex: 0,
      },
    ];
  }

  const weightedSum = weighted.reduce((sum, item) => sum + item.ratio, 0);
  const scale = weightedSum > normalizedRatio ? normalizedRatio / weightedSum : 1;

  const segments: BlogAiProgressSegment[] = weighted.map((item, index) => ({
    key: `${item.model}-${index}`,
    label: item.model,
    width: Math.round(item.ratio * scale * 100) / 100,
    toneIndex: index % 4,
  }));

  const covered = segments.reduce((sum, segment) => sum + segment.width, 0);
  const remainder = Math.round((normalizedRatio - covered) * 100) / 100;

  if (remainder > 0.05) {
    segments.push({
      key: "other",
      label: "AI",
      width: remainder,
      toneIndex: 4,
    });
  }

  return segments;
};
