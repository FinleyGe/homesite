export const THEME_MODES = ["system", "light", "dark"] as const;

export type ThemeMode = (typeof THEME_MODES)[number];

export function normalizeThemeMode(preference: string | undefined): ThemeMode {
  if (preference === "light" || preference === "dark" || preference === "system") {
    return preference;
  }

  return "system";
}

export function getNextThemeMode(preference: string | undefined): ThemeMode {
  const current = normalizeThemeMode(preference);
  const currentIndex = THEME_MODES.indexOf(current);
  return THEME_MODES[(currentIndex + 1) % THEME_MODES.length]!;
}
