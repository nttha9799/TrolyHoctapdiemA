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

const MALE_MIDDLE_WORDS = new Set([
  "van",
  "duc",
  "manh",
  "quang",
  "tuan",
  "quoc",
  "trong",
  "tien",
  "huu",
  "ba",
  "cong",
  "the",
  "duy",
]);

const FEMALE_MIDDLE_WORDS = new Set([
  "thi",
  "ngoc",
  "thu",
  "thao",
  "hoai",
  "kieu",
  "kim",
  "mai",
  "lan",
  "huong",
  "bich",
  "my",
  "dieu",
  "quynh",
  "phuong",
  "thuy",
  "tuyet",
  "cam",
  "nhu",
  "tuong",
]);

const MALE_GIVEN_NAMES = new Set([
  "nam",
  "huy",
  "hung",
  "dung",
  "tuan",
  "quan",
  "minh",
  "duc",
  "long",
  "khoa",
  "khang",
  "phuc",
  "phong",
  "son",
  "hai",
  "dat",
  "trung",
  "cuong",
  "hoang",
  "viet",
  "loc",
  "thinh",
  "tai",
  "binh",
  "tung",
  "hieu",
  "tri",
  "bao",
  "kiet",
  "vu",
  "thang",
  "toan",
  "hiep",
  "nghia",
  "duy",
  "bach",
  "lam",
  "chien",
  "thien",
  "phat",
  "manh",
  "vinh",
  "sang",
  "kha",
]);

const FEMALE_GIVEN_NAMES = new Set([
  "ha",
  "linh",
  "trang",
  "huong",
  "huyen",
  "thao",
  "phuong",
  "ngoc",
  "nhi",
  "nhung",
  "lan",
  "mai",
  "hoa",
  "yen",
  "vy",
  "vi",
  "tram",
  "trinh",
  "thu",
  "thuy",
  "hang",
  "nga",
  "ngan",
  "my",
  "mi",
  "quynh",
  "nhu",
  "han",
  "cham",
  "chi",
  "chau",
  "dao",
  "diem",
  "dieu",
  "giang",
  "hanh",
  "hien",
  "hoai",
  "hong",
  "kieu",
  "lien",
  "loan",
  "ly",
  "na",
  "nha",
  "oanh",
  "suong",
  "tam",
  "thoa",
  "thom",
  "tuyet",
  "uyen",
  "duyen",
  "khue",
  "truc",
  "diep",
  "hue",
  "bich",
  "cam",
  "cuc",
  "phung",
  "que",
  "sen",
  "tra",
]);

const MALE_GIVEN_SUFFIXES = Array.from(MALE_GIVEN_NAMES).filter((w) => w.length >= 3);
const FEMALE_GIVEN_SUFFIXES = Array.from(FEMALE_GIVEN_NAMES).filter((w) => w.length >= 3);
const FEMALE_GIVEN_PREFIXES = Array.from(FEMALE_GIVEN_NAMES).filter((w) => w.length >= 4);
const FEMALE_GIVEN_LIST = Array.from(FEMALE_GIVEN_NAMES);

function normalizeVietnameseAscii(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase();
}

/**
 * Extracts the Vietnamese given name (last whitespace-separated token).
 * Returns null for empty strings, emails, or digit-only tokens.
 */
export function extractFirstName(fullName: string | null | undefined): string | null {
  const trimmed = fullName?.trim() ?? "";
  if (!trimmed || trimmed.includes("@")) return null;

  const tokens = trimmed
    .split(/\s+/)
    .map((part) => part.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter(Boolean);

  if (tokens.length === 0) return null;
  const last = tokens[tokens.length - 1];
  if (!last || /^\d+$/.test(last)) return null;
  return last;
}

/**
 * Heuristic to detect likely female Vietnamese accounts from display name and email local part.
 */
// shortcut: Vietnamese name/email heuristic without a gender DB column; add user_settings.gender if exact control is ever needed
export function isLikelyFemaleVietnameseAccount(
  fullName: string | null | undefined,
  email: string | null | undefined
): boolean {
  const trimmedName = fullName?.trim() ?? "";
  if (trimmedName && !trimmedName.includes("@")) {
    const words = normalizeVietnameseAscii(trimmedName)
      .split(/\s+/)
      .map((w) => w.replace(/[^a-z]/g, ""))
      .filter(Boolean);

    if (words.length > 0) {
      const middleWords = words.length >= 3 ? words.slice(1, -1) : [];
      const given = words[words.length - 1];

      if (middleWords.includes("thi")) return true;
      if (middleWords.some((w) => MALE_MIDDLE_WORDS.has(w))) return false;
      if (MALE_GIVEN_NAMES.has(given)) return false;
      if (FEMALE_GIVEN_NAMES.has(given)) return true;
      if (middleWords.some((w) => FEMALE_MIDDLE_WORDS.has(w))) return true;
    }
  }

  const localPart = email?.split("@")[0]?.trim() ?? "";
  if (localPart) {
    const tokens = normalizeVietnameseAscii(localPart)
      .split(/[^a-z]+/)
      .filter(Boolean);

    for (const token of tokens) {
      if (MALE_GIVEN_NAMES.has(token) || MALE_MIDDLE_WORDS.has(token)) {
        return false;
      }
      if (
        token.length >= 5 &&
        !token.includes("thi") &&
        MALE_GIVEN_SUFFIXES.some((suffix) => token.endsWith(suffix))
      ) {
        return false;
      }
    }

    for (const token of tokens) {
      if (token === "thi" || FEMALE_GIVEN_NAMES.has(token)) {
        return true;
      }
      if (/^nt[a-z]*ha$/.test(token) || token.endsWith("thaiha") || token.endsWith("thiha")) {
        return true;
      }
      if (
        token.includes("thi") &&
        token.length >= 5 &&
        FEMALE_GIVEN_LIST.some((suffix) => token.endsWith(suffix))
      ) {
        return true;
      }
      if (FEMALE_GIVEN_SUFFIXES.some((suffix) => token.endsWith(suffix))) {
        return true;
      }
      if (FEMALE_GIVEN_PREFIXES.some((prefix) => token.startsWith(prefix))) {
        return true;
      }
    }
  }

  return false;
}

export function buildNewYearGreeting(
  fullName: string | null | undefined,
  email: string | null | undefined
): { firstName: string; title: string; message: string; isFemale: boolean } {
  const firstName = extractFirstName(fullName) ?? "bạn";
  const isFemale = isLikelyFemaleVietnameseAccount(fullName, email);
  const title = `Chào năm mới, ${firstName} ơi!`;
  const message = isFemale
    ? `Chúc ${firstName} xinh gái năm mới học càng ngày càng giỏi, qua môn nhẹ tênh, gặt thật nhiều điểm A nhé, iu iu`
    : `Chúc ${firstName} năm mới học càng ngày càng giỏi, qua môn nhẹ tênh, gặt thật nhiều điểm A nhé!`;

  return { firstName, title, message, isFemale };
}
