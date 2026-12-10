// Collected editions in Metron: trade paperbacks, hardcovers, omnibuses, graphic novels and box sets
// are series of their own, with the same name as the comic they collect. "Captain America" (2026)
// #2 is the second trade of the run, not an issue. Only Metron's series type tells them apart.

const COLLECTED = /trade paperback|hard ?cover|omnibus|graphic novel|box set/i;

/** True for a Metron series type of a book, false for issues (ongoing, limited, one-shot, annual …) and for unknown types. */
export function isCollectedType(seriesType: string | null | undefined): boolean {
  return !!seriesType && COLLECTED.test(seriesType);
}
