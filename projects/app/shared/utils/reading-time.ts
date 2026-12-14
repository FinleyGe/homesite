export type BlogReadingTime = {
  minutes: number;
  words: number;
};

export type ReadingTimeOptions = {
  cjkCharsPerMinute?: number;
  latinWordsPerMinute?: number;
  codeLinesPerMinute?: number;
  mermaidSeconds?: number;
  mathBlockSeconds?: number;
};

export const DEFAULT_CJK_CHARS_PER_MINUTE = 350;
export const DEFAULT_LATIN_WORDS_PER_MINUTE = 200;
export const DEFAULT_CODE_LINES_PER_MINUTE = 60;
export const DEFAULT_MERMAID_SECONDS = 15;
export const DEFAULT_MATH_BLOCK_SECONDS = 10;

const CJK_CHAR_RE =
  /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u309f\u30a0-\u30ff\uac00-\ud7af]/g;
const LATIN_WORD_RE = /[A-Za-z0-9]+(?:['\u2019_-][A-Za-z0-9]+)*/g;
const FENCE_OPEN_RE = /^[ \t]{0,3}(`{3,}|~{3,})([^\n]*)$/;
const FENCE_CLOSE_RE = /^[ \t]{0,3}(`{3,}|~{3,})[ \t]*$/;

/**
 * Removes leading BOM, normalizes line endings, and strips leading YAML frontmatter.
 */
export function stripFrontmatter(raw: string): string {
  const normalized = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  return normalized.replace(
    /^---[ \t]*\n(?:[\s\S]*?\n)?(?:---|\.\.\.)[ \t]*(?:\n|$)/,
    "",
  );
}

/**
 * Extracts fenced code blocks and Mermaid diagrams using a line-by-line state machine.
 */
export function extractFencedCodeBlocks(markdown: string): {
  text: string;
  codeLines: number;
  mermaidCount: number;
} {
  const lines = markdown.split("\n");
  const keptLines: string[] = [];
  let codeLines = 0;
  let mermaidCount = 0;

  let activeFence: {
    char: string;
    length: number;
    isMermaid: boolean;
  } | null = null;

  for (const line of lines) {
    if (!activeFence) {
      const openMatch = line.match(FENCE_OPEN_RE);
      if (openMatch) {
        const fence = openMatch[1] ?? "";
        const info = openMatch[2] ?? "";
        const fenceChar = fence[0] ?? "";

        // CommonMark forbids backticks in the info string of a backtick fence.
        if (fenceChar === "`" && info.includes("`")) {
          keptLines.push(line);
          continue;
        }

        const lang = info.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
        const isMermaid = lang === "mermaid";
        if (isMermaid) {
          mermaidCount += 1;
        }

        activeFence = {
          char: fenceChar,
          length: fence.length,
          isMermaid,
        };
        continue;
      }

      keptLines.push(line);
      continue;
    }

    const closeMatch = line.match(FENCE_CLOSE_RE);
    if (closeMatch) {
      const closingFence = closeMatch[1] ?? "";
      if (
        closingFence[0] === activeFence.char
        && closingFence.length >= activeFence.length
      ) {
        activeFence = null;
        continue;
      }
    }

    if (!activeFence.isMermaid && line.trim().length > 0) {
      codeLines += 1;
    }
  }

  return {
    text: keptLines.join("\n"),
    codeLines,
    mermaidCount,
  };
}

/**
 * Estimates reading time (in whole minutes) and word/character count for Markdown content.
 */
export function estimateReadingTime(
  markdown: string,
  options?: ReadingTimeOptions,
): BlogReadingTime {
  const cjkCharsPerMinute =
    options?.cjkCharsPerMinute ?? DEFAULT_CJK_CHARS_PER_MINUTE;
  const latinWordsPerMinute =
    options?.latinWordsPerMinute ?? DEFAULT_LATIN_WORDS_PER_MINUTE;
  const codeLinesPerMinute =
    options?.codeLinesPerMinute ?? DEFAULT_CODE_LINES_PER_MINUTE;
  const mermaidSeconds = options?.mermaidSeconds ?? DEFAULT_MERMAID_SECONDS;
  const mathBlockSeconds =
    options?.mathBlockSeconds ?? DEFAULT_MATH_BLOCK_SECONDS;

  const withoutFrontmatter = stripFrontmatter(markdown).replace(
    /<!--[\s\S]*?-->/g,
    " ",
  );

  const {
    text: withoutFences,
    codeLines,
    mermaidCount,
  } = extractFencedCodeBlocks(withoutFrontmatter);

  let mathBlocks = 0;
  let text = withoutFences.replace(/\$\$[\s\S]*?\$\$/g, () => {
    mathBlocks += 1;
    return " ";
  });

  let imageCount = 0;
  text = text.replace(/!\[[^\]]*\]\([^)]*\)/g, () => {
    imageCount += 1;
    return " ";
  });
  text = text.replace(/<img\b[^>]*>/gi, () => {
    imageCount += 1;
    return " ";
  });
  text = text.replace(/^::?spotlight-image\b.*$/gm, () => {
    imageCount += 1;
    return " ";
  });

  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  text = text.replace(/\[\^[^\]]+\]:?/g, " ");
  text = text.replace(/https?:\/\/[^\s)>]+/g, " ");
  text = text.replace(/\$([^$\n]+)\$/g, (_, inner: string) => {
    return ` ${inner.replace(/\\[a-zA-Z]+/g, " ")} `;
  });

  text = text.replace(/<[^>]+>/g, " ");
  text = text.replace(/`([^`]+)`/g, "$1");
  text = text.replace(/^\s*\|?[\s:-]+\|[\s|:-]*$/gm, " ");
  text = text.replace(/^:{2,}[a-zA-Z0-9_-]*.*$/gm, " ");

  const cjkChars = (text.match(CJK_CHAR_RE) ?? []).length;
  const withoutCjk = text.replace(CJK_CHAR_RE, " ");
  const latinWords = (withoutCjk.match(LATIN_WORD_RE) ?? []).length;

  let imageSeconds = 0;
  for (let i = 0; i < imageCount; i += 1) {
    imageSeconds += Math.max(3, 12 - i);
  }

  const totalMinutes =
    cjkChars / cjkCharsPerMinute
    + latinWords / latinWordsPerMinute
    + codeLines / codeLinesPerMinute
    + (imageSeconds + mermaidCount * mermaidSeconds + mathBlocks * mathBlockSeconds)
      / 60;

  return {
    minutes: totalMinutes > 0 ? Math.max(1, Math.round(totalMinutes)) : 0,
    words: cjkChars + latinWords,
  };
}

/**
 * Resolves blog reading time, preserving valid frontmatter overrides while falling back to estimation.
 */
export function resolveBlogReadingTime(
  markdown: string,
  existing?: unknown,
  options?: ReadingTimeOptions,
): BlogReadingTime {
  const estimated = estimateReadingTime(markdown, options);

  if (existing && typeof existing === "object") {
    const candidate = existing as { minutes?: unknown; words?: unknown };
    if (
      typeof candidate.minutes === "number"
      && Number.isFinite(candidate.minutes)
      && candidate.minutes >= 0
    ) {
      const words =
        typeof candidate.words === "number"
        && Number.isFinite(candidate.words)
        && candidate.words >= 0
          ? Math.round(candidate.words)
          : estimated.words;

      return {
        minutes: Math.round(candidate.minutes),
        words,
      };
    }
  }

  return estimated;
}

/**
 * Normalizes a readingTime object or number into positive whole minutes for display.
 */
export function resolveReadingTimeMinutes(
  readingTime?: BlogReadingTime | number | null,
): number | null {
  if (typeof readingTime === "number") {
    return Number.isFinite(readingTime) && readingTime > 0
      ? Math.round(readingTime)
      : null;
  }

  if (
    readingTime
    && typeof readingTime === "object"
    && typeof readingTime.minutes === "number"
  ) {
    return Number.isFinite(readingTime.minutes) && readingTime.minutes > 0
      ? Math.round(readingTime.minutes)
      : null;
  }

  return null;
}
