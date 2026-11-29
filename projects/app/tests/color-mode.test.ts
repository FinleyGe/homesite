import { describe, expect, it } from "vitest";
import { getNextThemeMode, normalizeThemeMode } from "../app/utils/color-mode";

describe("color mode helpers", () => {
  it("normalizes known theme preferences and falls back to system", () => {
    expect(normalizeThemeMode("system")).toBe("system");
    expect(normalizeThemeMode("light")).toBe("light");
    expect(normalizeThemeMode("dark")).toBe("dark");
    expect(normalizeThemeMode(undefined)).toBe("system");
    expect(normalizeThemeMode("sepia")).toBe("system");
  });

  it("cycles theme mode through system -> light -> dark -> system", () => {
    expect(getNextThemeMode("system")).toBe("light");
    expect(getNextThemeMode("light")).toBe("dark");
    expect(getNextThemeMode("dark")).toBe("system");
    expect(getNextThemeMode(undefined)).toBe("light");
  });
});
