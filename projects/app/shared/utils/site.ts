export const SITE_URL = "https://www.f1nley.xyz";
export const SITE_NAME = "Finley Ge";
export const SITE_DESCRIPTION =
  "Personal homesite and technical blog of Finley Ge — full-stack developer exploring software, hardware, networking, homelab, and AI tools.";

export type StaticSitePage = {
  path: string;
  title: string;
  description: string;
  markdownPath?: string;
};

export const STATIC_SITE_PAGES: readonly StaticSitePage[] = [
  {
    path: "/",
    title: "Home",
    description:
      "Personal introduction, current focus, tech stack, and contact links",
  },
  {
    path: "/blog",
    title: "Blog",
    description: "Technical notes, product observations, and everyday writing",
  },
  {
    path: "/now",
    title: "Now",
    description: "What Finley Ge is focused on right now",
    markdownPath: "/now.md",
  },
  {
    path: "/uses",
    title: "Uses",
    description:
      "Hardware, peripherals, editors, homelab, and everyday tools",
    markdownPath: "/uses.md",
  },
  {
    path: "/projects",
    title: "Projects",
    description:
      "Curated shelf of small GitHub tools and vibe-coding projects",
  },
  {
    path: "/moments",
    title: "Moments",
    description: "Short updates synced from Mastodon",
  },
  {
    path: "/link-exchange",
    title: "Link Exchange",
    description: "Friends and recommended blogs",
  },
  {
    path: "/donate",
    title: "Donate",
    description: "Support Finley Ge's writing and open-source work",
  },
];

/**
 * Resolves a site-relative path or URL to an absolute canonical URL.
 */
export function toAbsoluteUrl(path: string, siteUrl = SITE_URL): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }

  const base = siteUrl.replace(/\/+$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}

/**
 * Validates a relative blog slug and rejects path traversal or malformed segments.
 */
export function normalizeBlogSlug(slug: string): string | null {
  if (
    !slug
    || slug.trim() !== slug
    || slug.startsWith("/")
    || slug.endsWith("/")
    || slug.includes("\\")
    || slug.includes("\0")
  ) {
    return null;
  }

  const segments = slug.split("/");
  if (
    segments.some(
      (segment) => segment === "" || segment === "." || segment === "..",
    )
  ) {
    return null;
  }

  return slug;
}

/**
 * Converts a canonical blog path (e.g. `/blog/niri`) into its Markdown path (`/blog/niri.md`).
 */
export function toBlogMarkdownPath(blogPath: string): string {
  const normalized = (blogPath.startsWith("/") ? blogPath : `/${blogPath}`)
    .replace(/\/+$/, "")
    .replace(/\.md$/i, "");

  return `${normalized}.md`;
}
