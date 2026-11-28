import { describe, expect, it } from "vitest";
import { readingStats, type ReadIssue } from "./stats";
import type { Mark } from "./types";

// 2026-11-04 is a Wednesday; its week starts Monday 2026-11-02.
const TODAY = "2026-11-04";
let next = 1;
const read = (readOn: string | null, mark: Mark | null = null, seriesId = 1): ReadIssue => ({ issueId: next++, seriesId, readOn, mark });

describe("readingStats", () => {
  it("counts this week from Monday and last week apart", () => {
    const s = readingStats([read("2026-11-02"), read("2026-11-04"), read("2026-11-04"), read("2026-11-01"), read("2026-10-26"), read(null)], TODAY);
    expect(s.week.start).toBe("2026-11-02");
    expect(s.week.count).toBe(3);
    expect(s.week.days.map((d) => d.ids.length)).toEqual([1, 0, 2, 0, 0, 0, 0]);
    expect(s.lastWeek).toBe(2);
    expect(s.total).toBe(6);
  });

  it("lays out twelve weeks ending with this one", () => {
    const s = readingStats([read("2026-11-03"), read("2026-08-17"), read("2026-08-16")], TODAY);
    expect(s.weeks).toHaveLength(12);
    expect(s.weeks[11]).toEqual({ start: "2026-11-02", count: 1 });
    expect(s.weeks[0]).toEqual({ start: "2026-08-17", count: 1 });
  });

  it("counts month and year by reading date only", () => {
    const s = readingStats([read("2026-11-01"), read("2026-10-31"), read("2025-12-31"), read(null)], TODAY);
    expect(s.month).toBe(1);
    expect(s.year).toBe(2);
  });

  it("keeps a streak alive while tonight is still open", () => {
    expect(readingStats([read("2026-11-03"), read("2026-11-02"), read("2026-10-31")], TODAY).streak).toBe(2);
    expect(readingStats([read("2026-11-04"), read("2026-11-03")], TODAY).streak).toBe(2);
    expect(readingStats([read("2026-11-02")], TODAY).streak).toBe(0);
  });

  it("lists favourites and flops, the newest read first, undated last", () => {
    const a = read("2026-10-01", "fav");
    const b = read("2026-10-20", "fav");
    const c = read(null, "fav");
    const f = read("2026-11-01", "flop");
    const s = readingStats([a, b, c, f, read("2026-11-02")], TODAY);
    expect(s.favs.map((r) => r.issueId)).toEqual([b.issueId, a.issueId, c.issueId]);
    expect(s.flops.map((r) => r.issueId)).toEqual([f.issueId]);
  });

  it("ranks only series with two favourites, most first", () => {
    const s = readingStats([
      read("2026-10-01", "fav", 7),
      read("2026-10-02", "fav", 1), read("2026-10-03", "fav", 1),
      read("2026-10-04", "fav", 2), read("2026-10-05", "fav", 2), read("2026-10-06", "fav", 2), read("2026-10-07", "flop", 2),
    ], TODAY);
    expect(s.topSeries.map((x) => x.seriesId)).toEqual([2, 1]);
    expect(s.topSeries[0]).toMatchObject({ favs: 3 });
  });

  it("is empty without reads", () => {
    const s = readingStats([], TODAY);
    expect(s.week.count).toBe(0);
    expect(s.favs).toEqual([]);
    expect(s.topSeries).toEqual([]);
  });
});
