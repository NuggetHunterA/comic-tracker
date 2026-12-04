// The Lesetisch: the issues pulled from the shelf for tonight. Kept on this
// device only. An issue stays on the table until it is read or put back, so
// an evening that ran out of time carries over to the next one.
import { useSyncExternalStore } from "react";

const KEY = "comics:table";
const listeners = new Set<() => void>();

function load(): number[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((x): x is number => typeof x === "number") : [];
  } catch {
    return [];
  }
}

let ids: number[] = typeof localStorage === "undefined" ? [] : load();

function save(next: number[]) {
  ids = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private mode or a full disk: the table still works until the app closes.
  }
  listeners.forEach((l) => l());
}

export const table = {
  get: () => ids,
  /** Puts issues on the table, after the ones already there. */
  add: (more: number[]) => save([...ids, ...more.filter((id) => !ids.includes(id))]),
  remove: (id: number) => save(ids.filter((x) => x !== id)),
  /** Drops issues that left the pile (read, removed) from the table. */
  keep: (open: (id: number) => boolean) => {
    const next = ids.filter(open);
    if (next.length !== ids.length) save(next);
  },
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
};

if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) {
      ids = load();
      listeners.forEach((l) => l());
    }
  });
}

/** The issue ids on the table, in the order they were pulled. */
export function useTable(): number[] {
  return useSyncExternalStore(table.subscribe, table.get, table.get);
}
