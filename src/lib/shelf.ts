// The Regal: the pile as a shelf. One compartment per series, issues in number
// order, the next one standing face out at the front. Running events get a
// compartment of their own in reading order; events not started yet stand
// closed in a slipcase (Schuber). Pure helpers; the plan screen draws them.
import type { EventView } from "./events";
import type { ListEntry } from "./plan";
import type { Item } from "./store";
import { isSub, verlagOf, type Verlag } from "./publisher";
import { seriesTitle } from "./labels";

/** What the front issue of a compartment allows. */
export type FrontState =
  /** Readable: tap puts it on the table. */
  | "pull"
  /** Print, not bought yet: tap asks "Gekauft?". */
  | "buy"
  /** Subscription issue not unlocked yet (or no date). */
  | "wait";

export interface Compartment {
  key: string;
  seriesId: number;
  name: string;
  /** Open issues not on the table, in number order. The first stands face out. */
  items: Item[];
  /** Issues of this series that are on the table right now (they leave a gap). */
  out: number;
  front: FrontState | null;
  verlag: Verlag;
}

export interface EventCompartment {
  view: EventView;
  /** Open issues not on the table, in reading order. */
  items: Item[];
  out: number;
  front: FrontState | null;
}

export interface Schuber {
  view: EventView;
  /** Part 1 (the first unread issue), if it is on the pile. */
  first: Item | null;
  front: FrontState | null;
  open: number;
}

export interface Shelf {
  running: EventCompartment[];
  cases: Schuber[];
  sections: { verlag: Verlag; comps: Compartment[]; open: number }[];
  readable: number;
  coming: number;
}

export function frontState(i: Item | undefined): FrontState | null {
  if (!i) return null;
  if (i.readable) return "pull";
  if (!isSub(i.ui.format) && !i.ui.bought_on) return "buy";
  return "wait";
}

const byNumber = (a: Item, b: Item) => (a.issue.sort_number ?? 0) - (b.issue.sort_number ?? 0) || a.issue.id - b.issue.id;
const VERLAG_ORDER: Verlag[] = ["dc", "marvel", "other"];

export function buildShelf(items: Item[], list: ListEntry[], events: EventView[], onTable: number[]): Shelf {
  const pile = items.filter((i) => i.ui.status === "pile");
  const byId = new Map(pile.map((i) => [i.issue.id, i]));
  const out = new Set(onTable);
  const rank = new Map<number, number>();
  list.forEach((e, k) => {
    const sid = byId.get(e.issueId)?.issue.series_id;
    if (sid !== undefined && !rank.has(sid)) rank.set(sid, k);
  });

  const groups = new Map<number, Item[]>();
  for (const i of pile) {
    if (!groups.has(i.issue.series_id)) groups.set(i.issue.series_id, []);
    groups.get(i.issue.series_id)!.push(i);
  }
  const comps: Compartment[] = [...groups.entries()].map(([sid, all]) => {
    const sorted = [...all].sort(byNumber);
    const shown = sorted.filter((i) => !out.has(i.issue.id));
    return {
      key: `s${sid}`,
      seriesId: sid,
      name: seriesTitle(sorted[0].series),
      items: shown,
      out: sorted.length - shown.length,
      front: frontState(shown[0]),
      verlag: verlagOf(sorted[0].series),
    };
  });
  // Top left is the series "Leg mir was hin" takes next: readable fronts by list
  // order, then the ones waiting for a date, then the empty ones.
  const weight = (c: Compartment) => (c.front === "pull" ? 0 : c.front ? 1 : 2);
  const soon = (c: Compartment) => c.items[0]?.readableFrom ?? "9999";
  comps.sort((a, b) =>
    weight(a) - weight(b) ||
    (weight(a) === 0 ? (rank.get(a.seriesId) ?? Infinity) - (rank.get(b.seriesId) ?? Infinity) : soon(a).localeCompare(soon(b))) ||
    a.name.localeCompare(b.name));

  const sections = VERLAG_ORDER.map((verlag) => {
    const cs = comps.filter((c) => c.verlag === verlag);
    return { verlag, comps: cs, open: cs.reduce((n, c) => n + c.items.length, 0) };
  }).filter((s) => s.comps.length > 0);

  const running: EventCompartment[] = [];
  const cases: Schuber[] = [];
  for (const v of events) {
    const open = v.order.map((i) => byId.get(i.id)).filter((x): x is Item => !!x);
    if (!open.length) continue;
    const shown = open.filter((i) => !out.has(i.issue.id));
    if (v.read > 0 || shown.length < open.length) {
      running.push({ view: v, items: shown, out: open.length - shown.length, front: frontState(shown[0]) });
    } else {
      cases.push({ view: v, first: open[0], front: frontState(open[0]), open: open.length });
    }
  }

  return {
    running,
    cases,
    sections,
    readable: pile.filter((i) => i.readable).length,
    coming: pile.filter((i) => !i.readable).length,
  };
}

/**
 * "Leg mir was hin": the issues the reading list would put on the table
 * tonight, after the ones already there, up to the evening's size.
 */
export function suggestion(tonight: number[], onTable: number[], max: number): number[] {
  const free = Math.max(0, max - onTable.length);
  return tonight.filter((id) => !onTable.includes(id)).slice(0, free);
}
