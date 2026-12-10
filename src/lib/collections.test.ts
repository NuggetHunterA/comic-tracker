import { describe, expect, it } from "vitest";
import { isCollectedType } from "../../supabase/functions/_shared/collections";

describe("isCollectedType", () => {
  it("knows Metron's book formats", () => {
    for (const t of ["Trade Paperback", "Hard Cover", "Hardcover", "Omnibus", "Graphic Novel", "Box Set"]) {
      expect(isCollectedType(t)).toBe(true);
    }
  });

  it("keeps issues", () => {
    for (const t of ["Ongoing Series", "Limited Series", "One-Shot", "Annual Series", "Cancelled Series", "Digital Chapters", "Magazine"]) {
      expect(isCollectedType(t)).toBe(false);
    }
  });

  it("keeps series whose type is not known yet", () => {
    expect(isCollectedType(null)).toBe(false);
    expect(isCollectedType(undefined)).toBe(false);
    expect(isCollectedType("")).toBe(false);
  });
});
