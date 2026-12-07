import { describe, expect, test } from "vitest";
import { validateAnnotation, withDefaults } from "./annotation.js";

/** A valid draft; each test overrides only the fields it checks. */
const draftWith = (fields = {}) => ({
  date: "2026-10-21",
  text: "Creative refresh",
  kind: "creative",
  ...fields,
});

describe("validateAnnotation", () => {
  test("accepts a valid draft", () => {
    expect(validateAnnotation(draftWith())).toEqual({
      errors: {},
      warnings: {},
    });
  });

  test("requires text", () => {
    const result = validateAnnotation(draftWith({ text: "" }));
    expect(result.errors.text).toBe("Required field");
  });

  test("requires text that is not only spaces", () => {
    const result = validateAnnotation(draftWith({ text: "   " }));
    expect(result.errors.text).toBe("Required field");
  });

  test("accepts text of exactly 280 characters", () => {
    const result = validateAnnotation(draftWith({ text: "a".repeat(280) }));
    expect(result.errors).toEqual({});
  });

  test("limits text to 280 characters", () => {
    const result = validateAnnotation(draftWith({ text: "a".repeat(281) }));
    expect(result.errors.text).toBe("280 characters at most");
  });

  test("requires a date", () => {
    const result = validateAnnotation(draftWith({ date: undefined }));
    expect(result.errors.date).toBe("Required field");
  });

  test("rejects a date that does not exist", () => {
    const result = validateAnnotation(draftWith({ date: "2026-02-30" }));
    expect(result.errors.date).toBe("Not a valid date");
  });

  test("warns when endDate is before date", () => {
    const result = validateAnnotation(draftWith({ endDate: "2026-10-20" }));
    expect(result.warnings.endDate).toBeDefined();
    expect(result.errors).toEqual({});
  });

  test("accepts endDate equal to date", () => {
    const result = validateAnnotation(draftWith({ endDate: "2026-10-21" }));
    expect(result.warnings).toEqual({});
  });

  test("accepts a null endDate", () => {
    const result = validateAnnotation(draftWith({ endDate: null }));
    expect(result.warnings).toEqual({});
  });

  test("accepts kind other", () => {
    const result = validateAnnotation(draftWith({ kind: "other" }));
    expect(result.warnings).toEqual({});
  });

  test("warns about an unknown kind", () => {
    const result = validateAnnotation(draftWith({ kind: "promo" }));
    expect(result.warnings.kind).toBeDefined();
  });

  test("warns about a country code that is not ISO alpha-2", () => {
    const result = validateAnnotation(draftWith({ countries: ["usa"] }));
    expect(result.warnings.countries).toBeDefined();
  });

  test("accepts ISO alpha-2 country codes", () => {
    const result = validateAnnotation(draftWith({ countries: ["US", "DE"] }));
    expect(result.warnings).toEqual({});
  });

  test("reports every invalid field when there are several", () => {
    const result = validateAnnotation(
      draftWith({
        date: "2026-02-30",
        text: "",
        endDate: "2026-13-01",
        kind: "promo",
        countries: ["usa"],
      }),
    );
    expect(result.errors).toEqual({
      date: expect.any(String),
      text: expect.any(String),
    });
    expect(result.warnings).toEqual({
      endDate: expect.any(String),
      kind: expect.any(String),
      countries: expect.any(String),
    });
  });

  test("rejects a date that is not YYYY-MM-DD", () => {
    const result = validateAnnotation(draftWith({ date: "20261021" }));
    expect(result.errors.date).toBe("Not a valid date");
  });

  test("treats null optional fields as invalid so they get the default", () => {
    const result = validateAnnotation(
      draftWith({ kind: null, countries: null }),
    );
    expect(result.warnings).toEqual({
      kind: expect.any(String),
      countries: expect.any(String),
    });
  });
});

describe("proposed", () => {
  test("rejects a date before 2015", () => {
    const result = validateAnnotation(draftWith({ date: "2014-12-31" }));
    expect(result.errors.date).toBe("Date must be between 2015 and 2050");
  });

  test("rejects a date after 2050", () => {
    const result = validateAnnotation(draftWith({ date: "2051-01-01" }));
    expect(result.errors.date).toBe("Date must be between 2015 and 2050");
  });

  test("accepts the first and the last allowed date", () => {
    expect(
      validateAnnotation(draftWith({ date: "2015-01-01" })).errors,
    ).toEqual({});
    expect(
      validateAnnotation(draftWith({ date: "2050-12-31" })).errors,
    ).toEqual({});
  });

  test("warns when endDate is after 2050", () => {
    const result = validateAnnotation(draftWith({ endDate: "2051-01-01" }));
    expect(result.warnings.endDate).toBe(
      "End date must be between 2015 and 2050",
    );
    expect(result.errors).toEqual({});
  });

  test("accepts endDate on the last allowed date", () => {
    const result = validateAnnotation(draftWith({ endDate: "2050-12-31" }));
    expect(result.warnings).toEqual({});
  });
});

describe("withDefaults", () => {
  test("resets warned fields to their defaults without changing the input", () => {
    const draft = draftWith({
      id: "a1",
      kind: "promo",
      countries: ["usa"],
    });

    const result = withDefaults(draft, {
      kind: "Unknown kind",
      countries: "Expected ISO alpha-2 codes",
    });

    expect(result.kind).toBe("other");
    expect(result.countries).toEqual([]);
    expect(result).toMatchObject({
      id: "a1",
      date: "2026-10-21",
      text: "Creative refresh",
    });
    expect(draft.kind).toBe("promo");
    expect(draft.countries).toEqual(["usa"]);
  });
});
