import { describe, expect, it } from "vitest";
import {
  isNewYearFireworksWindow,
  NEW_YEAR_GREETING_TEXT,
} from "@/components/shared/NewYearFireworks";
import {
  AMBIENT_AUTO_STOP_MS,
  NOEL_SNOWFLAKE_COUNT,
  shouldShowNoelSnowfall,
  shouldShowSeasonalAmbient,
} from "@/components/shared/NoelSnowfall";
import { getMascotAssetForTheme } from "@/lib/gamification";
import {
  buildNewYearGreeting,
  extractFirstName,
  getDefaultSeasonalThemeByDate,
  getSeasonalRolloutKey,
  isLikelyFemaleVietnameseAccount,
  resolveSeasonalThemeForSession,
} from "@/lib/seasonal-theme";

describe("seasonal themes (default, noel, tet)", () => {
  it("picks default seasonal theme automatically from Vietnam calendar date", () => {
    expect(getDefaultSeasonalThemeByDate(new Date("2026-12-15T05:00:00.000Z"))).toBe("noel");
    expect(getDefaultSeasonalThemeByDate(new Date("2026-12-26T05:00:00.000Z"))).toBe("noel");
    expect(getDefaultSeasonalThemeByDate(new Date("2026-12-27T05:00:00.000Z"))).toBe("tet");
    expect(getDefaultSeasonalThemeByDate(new Date("2026-12-31T08:00:00.000Z"))).toBe("tet");
    expect(getDefaultSeasonalThemeByDate(new Date("2027-02-10T05:00:00.000Z"))).toBe("tet");
    expect(getDefaultSeasonalThemeByDate(new Date("2027-03-01T05:00:00.000Z"))).toBe("default");
    expect(getDefaultSeasonalThemeByDate(new Date("2026-09-10T05:00:00.000Z"))).toBe("default");
  });

  it("uses versioned seasonal rollout keys to force new seasons over stale preferences while keeping in-season user overrides", () => {
    expect(getSeasonalRolloutKey(new Date("2026-12-20T05:00:00.000Z"))).toBe("2026-noel");
    expect(getSeasonalRolloutKey(new Date("2026-12-31T08:00:00.000Z"))).toBe("2027-tet");
    expect(getSeasonalRolloutKey(new Date("2027-01-10T08:00:00.000Z"))).toBe("2027-tet");
    expect(getSeasonalRolloutKey(new Date("2026-09-10T05:00:00.000Z"))).toBe("2026-default");

    // Stale "noel" saved without current rollout key -> forces "tet" on refresh
    expect(
      resolveSeasonalThemeForSession("noel", null, new Date("2026-12-31T08:00:00.000Z"))
    ).toEqual({
      theme: "tet",
      rolloutKey: "2027-tet",
      forced: true,
    });

    // User manually chose "default" DURING the 2027-tet rollout -> preserved
    expect(
      resolveSeasonalThemeForSession(
        "default",
        "2027-tet",
        new Date("2026-12-31T08:00:00.000Z")
      )
    ).toEqual({
      theme: "default",
      rolloutKey: "2027-tet",
      forced: false,
    });
  });

  it("extracts Vietnamese first name cleanly and ignores emails/blanks", () => {
    expect(extractFirstName("Nguyễn Thị Thái Hà")).toBe("Hà");
    expect(extractFirstName("Lê Minh Quân")).toBe("Quân");
    expect(extractFirstName("  Hà!  ")).toBe("Hà");
    expect(extractFirstName("nttha9799@gmail.com")).toBeNull();
    expect(extractFirstName("   ")).toBeNull();
    expect(extractFirstName(null)).toBeNull();
    expect(extractFirstName("12345")).toBeNull();
  });

  it("detects likely female Vietnamese accounts from display name and email", () => {
    expect(isLikelyFemaleVietnameseAccount("Nguyễn Thị Thái Hà", null)).toBe(true);
    expect(isLikelyFemaleVietnameseAccount("Trần Ngọc Linh", null)).toBe(true);
    expect(isLikelyFemaleVietnameseAccount("Phạm Thu Trang", null)).toBe(true);

    expect(isLikelyFemaleVietnameseAccount(null, "nttha9799@gmail.com")).toBe(true);
    expect(isLikelyFemaleVietnameseAccount(null, "nguyenthithaiha@gmail.com")).toBe(true);
    expect(isLikelyFemaleVietnameseAccount(null, "linhnguyen2004@gmail.com")).toBe(true);
    expect(isLikelyFemaleVietnameseAccount("Trần Anh", "thaiha99@gmail.com")).toBe(true);

    expect(isLikelyFemaleVietnameseAccount("Lê Minh Quân", "leminhquan@gmail.com")).toBe(false);
    expect(isLikelyFemaleVietnameseAccount("Nguyễn Văn Hùng", null)).toBe(false);
    expect(isLikelyFemaleVietnameseAccount("Minh Kha", "minhkha@gmail.com")).toBe(false);
    expect(isLikelyFemaleVietnameseAccount(null, "nguyenvannam99@gmail.com")).toBe(false);
    expect(isLikelyFemaleVietnameseAccount(null, "quanghuy.dev@gmail.com")).toBe(false);
    expect(isLikelyFemaleVietnameseAccount(null, "student123@gmail.com")).toBe(false);
  });

  it("builds personalized New Year greetings for female, male, and fallback accounts", () => {
    expect(buildNewYearGreeting("Nguyễn Thị Thái Hà", "nttha9799@gmail.com")).toEqual({
      firstName: "Hà",
      title: "Chào năm mới, Hà ơi!",
      message:
        "Chúc Hà xinh gái năm mới học càng ngày càng giỏi, qua môn nhẹ tênh, gặt thật nhiều điểm A nhé, iu iu",
      isFemale: true,
    });
    expect(buildNewYearGreeting("Lê Minh Quân", "leminhquan@gmail.com")).toEqual({
      firstName: "Quân",
      title: "Chào năm mới, Quân ơi!",
      message:
        "Chúc Quân năm mới học càng ngày càng giỏi, qua môn nhẹ tênh, gặt thật nhiều điểm A nhé!",
      isFemale: false,
    });
    expect(buildNewYearGreeting(null, null)).toEqual({
      firstName: "bạn",
      title: "Chào năm mới, bạn ơi!",
      message:
        "Chúc bạn năm mới học càng ngày càng giỏi, qua môn nhẹ tênh, gặt thật nhiều điểm A nhé!",
      isFemale: false,
    });
    expect(NEW_YEAR_GREETING_TEXT).toBe(buildNewYearGreeting(null, null).message);
  });

  it("keeps ambient particle count light and auto-stops after 3 minutes", () => {
    expect(NOEL_SNOWFLAKE_COUNT).toBe(8);
    expect(NOEL_SNOWFLAKE_COUNT).toBeLessThanOrEqual(10);
    expect(AMBIENT_AUTO_STOP_MS).toBe(180_000);
  });

  it("shows ambient particles on normal study routes for noel and tet, hides for default/workspace/exam/reduced-motion", () => {
    expect(shouldShowSeasonalAmbient("/", "noel", false)).toBe(true);
    expect(shouldShowSeasonalAmbient("/", "tet", false)).toBe(true);
    expect(shouldShowSeasonalAmbient("/timetable", "tet", false)).toBe(true);
    expect(shouldShowSeasonalAmbient("/", "default", false)).toBe(false);
    expect(shouldShowSeasonalAmbient("/", "tet", true)).toBe(false);
    expect(
      shouldShowSeasonalAmbient("/courses/abc/workspace/ch-1", "tet", false)
    ).toBe(false);
    expect(shouldShowSeasonalAmbient("/exams/session/s-123", "tet", false)).toBe(
      false
    );

    // Backward-compatible Noel-only helper
    expect(shouldShowNoelSnowfall("/", "noel", false)).toBe(true);
    expect(shouldShowNoelSnowfall("/", "tet", false)).toBe(false);
  });

  it("detects solar New Year fireworks window from Dec 30 through Jan 2 (VN UTC+7)", () => {
    // 2026-12-29 16:59 UTC -> 2026-12-29 23:59 VN (outside)
    expect(isNewYearFireworksWindow(new Date("2026-12-29T16:59:00.000Z"))).toBe(false);
    // 2026-12-29 17:01 UTC -> 2026-12-30 00:01 VN (inside)
    expect(isNewYearFireworksWindow(new Date("2026-12-29T17:01:00.000Z"))).toBe(true);
    expect(isNewYearFireworksWindow(new Date("2026-12-31T08:00:00.000Z"))).toBe(true);
    expect(isNewYearFireworksWindow(new Date("2027-01-02T16:59:00.000Z"))).toBe(true);
    // 2027-01-02 17:01 UTC -> 2027-01-03 00:01 VN (outside)
    expect(isNewYearFireworksWindow(new Date("2027-01-02T17:01:00.000Z"))).toBe(false);
  });

  it("selects Lion Dance mascot assets for tet theme and default assets otherwise", () => {
    const stage1 = { stage: 1, asset: "/mascots/stage-1.png" };
    const stage6 = { stage: 6, asset: "/mascots/stage-6.png" };
    expect(getMascotAssetForTheme(stage1, "tet")).toBe("/mascots/tet/stage-1.png");
    expect(getMascotAssetForTheme(stage6, "tet")).toBe("/mascots/tet/stage-6.png");
    expect(getMascotAssetForTheme(stage1, "noel")).toBe("/mascots/stage-1.png");
    expect(getMascotAssetForTheme(stage1, "default")).toBe("/mascots/stage-1.png");
  });
});
