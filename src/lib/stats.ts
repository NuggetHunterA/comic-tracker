// Reading statistics from the read issues: pure, so the tests can feed them by hand.
import { addDays, weekStart } from "./dates";

import type { Mark } from "./types";

export interface ReadIssue {
  issueId: number;
  seriesId: number;
  /** Null when read before the app knew about it. */
  readOn: string | null;
  mark: Mark | null;
}

export interface SeriesFavs {
  seriesId: number;
  favs: number;
  /** The series' newest favourite, for the cover. */
  best: number;
}

export interface Stats {
  total: number;
  week: { start: string; count: number; days: { date: string; ids: number[] }[] };
  lastWeek: number;
  /** Oldest first; the last one is this week. */
  weeks: { start: string; count: number }[];
  month: number;
  year: number;
  /** Evenings in a row with at least one issue, up to today (or yesterday, tonight still open). */
  streak: number;
  /** Favourites, the newest read first (undated ones last). */
  favs: ReadIssue[];
  /** Flops, the same order. */
  flops: ReadIssue[];
  /** Series with the most favourites. */
  topSeries: SeriesFavs[];
}

export const WEEKS = 12;
export const TOP = 5;
/** A series needs this many favourites before it ranks; one favourite is not a series. */
export const MIN_FAVS = 2;

/** Newest read first; undated reads last, then the newer issue id. */
const newest = (a: ReadIssue, b: ReadIssue) => (b.readOn ?? "").localeCompare(a.readOn ?? "") || b.issueId - a.issueId;

export function readingStats(reads: ReadIssue[], today: string): Stats {
  const monday = weekStart(today);
  const dated = reads.filter((r): r is ReadIssue & { readOn: string } => !!r.readOn && r.readOn <= today);

  const perDay = new Map<string, number[]>();
  for (const r of dated) {
    if (!perDay.has(r.readOn)) perDay.set(r.readOn, []);
    perDay.get(r.readOn)!.push(r.issueId);
  }

  const days = Array.from({ length: 7 }, (_, k) => {
    const date = addDays(monday, k);
    return { date, ids: perDay.get(date) ?? [] };
  });
  const between = (from: string, to: string) => dated.filter((r) => r.readOn >= from && r.readOn < to).length;

  const weeks = Array.from({ length: WEEKS }, (_, k) => {
    const start = addDays(monday, -7 * (WEEKS - 1 - k));
    return { start, count: between(start, addDays(start, 7)) };
  });

  let streak = 0;
  let day = perDay.has(today) ? today : addDays(today, -1);
  while (perDay.has(day)) {
    streak++;
    day = addDays(day, -1);
  }

  const favs = reads.filter((r) => r.mark === "fav").sort(newest);
  const flops = reads.filter((r) => r.mark === "flop").sort(newest);

  const bySeries = new Map<number, ReadIssue[]>();
  for (const r of favs) bySeries.set(r.seriesId, [...(bySeries.get(r.seriesId) ?? []), r]);
  const topSeries = [...bySeries.entries()]
    .filter(([, list]) => list.length >= MIN_FAVS)
    .map(([seriesId, list]) => ({ seriesId, favs: list.length, best: list[0].issueId }))
    .sort((a, b) => b.favs - a.favs || a.seriesId - b.seriesId)
    .slice(0, TOP);

  return {
    total: reads.length,
    week: { start: monday, count: days.reduce((n, d) => n + d.ids.length, 0), days },
    lastWeek: between(addDays(monday, -7), monday),
    weeks,
    month: dated.filter((r) => r.readOn.slice(0, 7) === today.slice(0, 7)).length,
    year: dated.filter((r) => r.readOn.slice(0, 4) === today.slice(0, 4)).length,
    streak,
    favs,
    flops,
    topSeries,
  };
}
