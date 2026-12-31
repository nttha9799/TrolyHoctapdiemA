import { getVnDateString } from "@/lib/timetable";

export type SeasonalTheme = "default" | "noel" | "tet";

/**
 * Picks the default seasonal theme for first-time devices based on Vietnam date (UTC+7):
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
