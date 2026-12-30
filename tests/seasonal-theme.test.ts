import { describe, expect, it } from "vitest";
import { shouldShowNoelSnowfall } from "@/components/shared/NoelSnowfall";

describe("seasonal Noel theme snowfall visibility", () => {
  it("shows snowfall on normal study routes when Noel is enabled and motion is allowed", () => {
    expect(shouldShowNoelSnowfall("/", "noel", false)).toBe(true);
    expect(shouldShowNoelSnowfall("/timetable", "noel", false)).toBe(true);
    expect(shouldShowNoelSnowfall("/courses", "noel", false)).toBe(true);
    expect(shouldShowNoelSnowfall("/exams", "noel", false)).toBe(true);
    expect(shouldShowNoelSnowfall("/settings", "noel", false)).toBe(true);
  });

  it("hides snowfall in Workspace, active Exam sessions, default theme, or reduced motion", () => {
    expect(
      shouldShowNoelSnowfall("/courses/abc/workspace/ch-1", "noel", false)
    ).toBe(false);
    expect(shouldShowNoelSnowfall("/exams/session/s-123", "noel", false)).toBe(
      false
    );
    expect(shouldShowNoelSnowfall("/", "default", false)).toBe(false);
    expect(shouldShowNoelSnowfall("/", "noel", true)).toBe(false);
  });
});
