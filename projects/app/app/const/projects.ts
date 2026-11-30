import rawVibeProjects from "./projects.json";

export type VibeProjectLocale = "en" | "zh";

export type VibeProjectConfig = {
  id: string;
  title: string;
  repo: `${string}/${string}`;
  href: string;
  description: Record<VibeProjectLocale, string>;
  fallbackStars: number;
};

export type GitHubRepoStats = {
  stars: number;
};

export type VibeProjectItem = VibeProjectConfig & {
  stars: number;
  starsSource: "fallback" | "live";
};

export const vibeProjects: VibeProjectConfig[] = rawVibeProjects as VibeProjectConfig[];

export function createInitialVibeProjects(
  configs: VibeProjectConfig[] = vibeProjects,
): VibeProjectItem[] {
  return configs.map((project) => ({
    ...project,
    stars: project.fallbackStars,
    starsSource: "fallback",
  }));
}

export function resolveVibeProject(
  project: VibeProjectConfig,
  stats: GitHubRepoStats | null,
): VibeProjectItem {
  if (
    stats
    && typeof stats.stars === "number"
    && Number.isInteger(stats.stars)
    && stats.stars >= 0
  ) {
    return {
      ...project,
      stars: stats.stars,
      starsSource: "live",
    };
  }

  return {
    ...project,
    stars: project.fallbackStars,
    starsSource: "fallback",
  };
}

export async function fetchGitHubRepoStats(
  repo: string,
  fetcher: typeof fetch = fetch,
): Promise<GitHubRepoStats | null> {
  try {
    const response = await fetcher(`https://api.github.com/repos/${repo}`, {
      headers: {
        Accept: "application/vnd.github+json",
      },
    });

    if (!response.ok) {
      return null;
    }

    const payload = (await response.json()) as { stargazers_count?: unknown };
    const stars = payload?.stargazers_count;

    if (typeof stars !== "number" || !Number.isInteger(stars) || stars < 0) {
      return null;
    }

    return { stars };
  }
  catch {
    return null;
  }
}
