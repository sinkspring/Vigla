import { describe, expect, test } from "vitest";
import { exportDateProblem, uploadReport } from "./report.js";

const today = Temporal.PlainDate.from("2026-12-22");

const result = {
  ok: true,
  dataset: {
    asOf: "2026-10-05",
    campaigns: [{ id: "unity:1", name: "One" }],
  },
  report: { accepted: 3, rejected: [], notes: ["1 blank line skipped"] },
};

describe("upload report", () => {
  test("an export date of today or earlier is fine", () => {
    expect(exportDateProblem("2026-12-22", today)).toBeNull();
    expect(exportDateProblem("2026-12-01", today)).toBeNull();
  });

  test("a missing or future export date is a problem", () => {
    expect(exportDateProblem("", today).reason).toMatch(/Enter the day/);
    expect(exportDateProblem("2026-12-23", today).reason).toMatch(/future/);
  });

  test("an export date with a five-digit year is in the future", () => {
    expect(exportDateProblem("20266-12-01", today).reason).toMatch(/future/);
  });

  test("a good import reports its counts and campaign names", () => {
    expect(uploadReport(result, "2026-10-05")).toEqual({
      ok: true,
      ...result.report,
      campaigns: ["One"],
    });
  });

  test("data later than the export date fails the file and keeps the notes", () => {
    const report = uploadReport(result, "2026-10-04");
    expect(report.ok).toBe(false);
    expect(report.problems[0].reason).toContain("2026-10-05");
    expect(report.notes).toEqual(["1 blank line skipped"]);
  });

  test("a file with no accepted rows has no date to compare", () => {
    const empty = {
      ok: true,
      dataset: { asOf: null, campaigns: [] },
      report: { accepted: 0, rejected: [], notes: [] },
    };
    expect(uploadReport(empty, "2026-10-04").ok).toBe(true);
  });

  test("a file-level problem passes through", () => {
    const problems = [{ line: 1, field: null, reason: "the file is empty" }];
    expect(
      uploadReport({ ok: false, problems, notes: [] }, "2026-10-04"),
    ).toEqual({ ok: false, problems, notes: [] });
  });
});
