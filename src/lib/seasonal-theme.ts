import { getVnDateString } from "@/lib/timetable";

export type SeasonalTheme = "default" | "noel" | "tet";

export const SEASONAL_ROLLOUT_STORAGE_KEY = "tha_seasonal_theme_rollout";

/**
 * Picks the default seasonal theme for Vietnam date (UTC+7):
 * - Dec 10 – Dec 26: Noel (Christmas)
 * - Dec 27 – Feb 29: Tết Nguyên Đán / New Year season
 * - Mar 1 – Dec 9: Default THA theme
 */
export function getDefaultSeasonalThemeByDate(now = new Date()): SeasonalTheme {
  const vnDate = getVnDateString(0, now);
  const parts = vnDate.split("-");
  const month = Number(parts[1]);
  const day = Number(parts[2]);

  if (!Number.isFinite(month) || !Number.isFinite(day)) {
    return "default";
  }
  if (month === 12 && day >= 10 && day <= 26) {
    return "noel";
  }
  if ((month === 12 && day >= 27) || month === 1 || month === 2) {
    return "tet";
  }
  return "default";
}

/**
 * Returns a versioned key per seasonal campaign (e.g. "2027-tet", "2026-noel")
 * so each new season automatically rolls out once over stale cached preferences.
 */
export function getSeasonalRolloutKey(now = new Date()): string {
  const vnDate = getVnDateString(0, now);
  const parts = vnDate.split("-");
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const theme = getDefaultSeasonalThemeByDate(now);

  if (!Number.isFinite(year) || !Number.isFinite(month)) {
    return theme;
  }
  if (theme === "tet") {
    const tetYear = month === 12 ? year + 1 : year;
    return `${tetYear}-tet`;
  }
  return `${year}-${theme}`;
}

/**
 * Resolves the effective seasonal theme on page load/refresh:
 * - Forces the current season's theme when `storedRollout` does not match this season's rollout key.
 * - Preserves manual overrides chosen inside the current season.
 */
export function resolveSeasonalThemeForSession(
  storedTheme: string | null,
  storedRollout: string | null,
  now = new Date()
): { theme: SeasonalTheme; rolloutKey: string; forced: boolean } {
  const rolloutKey = getSeasonalRolloutKey(now);
  const seasonalDefault = getDefaultSeasonalThemeByDate(now);

  if (storedRollout !== rolloutKey) {
    return { theme: seasonalDefault, rolloutKey, forced: true };
  }

  if (
    storedTheme === "default" ||
    storedTheme === "noel" ||
    storedTheme === "tet"
  ) {
    return { theme: storedTheme, rolloutKey, forced: false };
  }

  return { theme: seasonalDefault, rolloutKey, forced: true };
}
