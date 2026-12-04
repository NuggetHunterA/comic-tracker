import { useMemo, useState } from "react";
import { actions, useStore, type Item } from "../lib/store";
import { useRun } from "../components/useRun";
import { ErrorNote } from "../components/ErrorNote";
import { dayLabel, fromIso, shortDate } from "../lib/dates";
import { FORMAT_LABEL, issueTitle, runsLabel, seriesLong } from "../lib/labels";
import { Cover } from "../components/Cover";
import { useSeriesRange } from "../components/AllIssues";
import { AllIssuesButton } from "./SerienScreen";
import { EventTags } from "../components/EventTags";
import { Bilanz } from "./Bilanz";
import { HandIcon } from "../components/HandIcon";

export type { StapelSel } from "../lib/route";
import type { StapelSel } from "../lib/route";
const isOpen = (i: Item) => i.ui.status === "pile";

type View = "reihenfolge" | "einkauf" | "bilanz";
const VIEWS: { id: View; label: string }[] = [
  { id: "reihenfolge", label: "Reihenfolge" },
  { id: "einkauf", label: "Einkauf" },
  { id: "bilanz", label: "Bilanz" },
];

/** The view stays while the app is open, so coming back from the Jahreswand lands in the Bilanz again. */
let lastView: View = "reihenfolge";

export function StapelList({ wide, sel, onSelect }: { wide: boolean; sel: StapelSel; onSelect: (s: StapelSel) => void }) {
  const { items, plan } = useStore();
  const [view, setViewState] = useState<View>(lastView);
  const setView = (v: View) => { lastView = v; setViewState(v); };
  const { readable, toBuy, read } = useMemo(() => {
    const open = items.filter(isOpen);
    return {
      readable: open.filter((i) => i.readable).length,
      toBuy: open.filter((i) => i.ui.format === "print" && !i.ui.bought_on)
        .sort((a, b) => (a.issue.store_date ?? "9999").localeCompare(b.issue.store_date ?? "9999") || (a.issue.sort_number ?? 0) - (b.issue.sort_number ?? 0)),
      read: items.filter((i) => i.ui.status === "read").length,
    };
  }, [items]);
  const last = plan.filter((e) => e.entries.length).map((e) => e.date).pop();
  const summary =
    view === "reihenfolge" ? `${readable} ${readable === 1 ? "HEFT" : "HEFTE"} OFFEN${last ? ` · REICHT BIS ${dayLabel(last)}` : ""}` :
    view === "einkauf" ? `${toBuy.length} NOCH NICHT GEKAUFT` :
    `${read} GELESEN`;

  return (
    <>
      <div className="titlerow">
        <h1 style={{ fontSize: wide ? 48 : 52 }}>Liste</h1>
        <button type="button" className={`ansagebtn ${sel?.kind === "ansage" ? "on" : ""}`} aria-current={sel?.kind === "ansage" ? "true" : undefined}
          onClick={() => onSelect({ kind: "ansage" })}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="square" aria-hidden="true">
            <rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8" />
          </svg>
          Ansage
        </button>
      </div>
      <span className="d" style={{ fontSize: 14 }}>{summary}</span>
      <div className="tabs three" role="group" aria-label="Ansicht">
        {VIEWS.map((v) => (
          <button key={v.id} type="button" className={`seg ${view === v.id ? "on" : ""}`} aria-pressed={view === v.id} onClick={() => setView(v.id)}>
            {v.label}{v.id === "einkauf" && toBuy.length > 0 ? ` · ${toBuy.length}` : ""}
          </button>
        ))}
      </div>
      {view === "reihenfolge" ? <StapelOrder sel={sel} onSelect={onSelect} /> :
        view === "einkauf" ? <Einkauf list={toBuy} sel={sel} onSelect={onSelect} /> :
        <Bilanz sel={sel} onSelect={onSelect} />}
    </>
  );
}

/** Print issues not bought yet, as a shopping note. Ticking one off marks it bought. */
function Einkauf({ list, sel, onSelect }: { list: Item[]; sel: StapelSel; onSelect: (s: StapelSel) => void }) {
  const { items, today } = useStore();
  const { run, retry, busy, error } = useRun();
  // How many issues of the same series wait behind one that is not bought.
  const behind = (i: Item) => items.filter((x) => isOpen(x) && x.issue.series_id === i.issue.series_id && (x.issue.sort_number ?? 0) > (i.issue.sort_number ?? 0)).length;
  return (
    <>
      <div className="note">
        <span className="tape" aria-hidden="true" />
        <h2>Einkaufszettel</h2>
        <p className="sub">PRINT, NOCH NICHT GEKAUFT</p>
        {list.length === 0 ? (
          <p style={{ fontSize: 16, margin: "6px 0 10px" }}>Alles gekauft. Neue Print-Hefte deiner Serien landen hier, sobald sie erscheinen.</p>
        ) : (
          <div className="buylist">
            {list.map((i) => {
              const b = behind(i);
              const out = i.issue.store_date && i.issue.store_date <= today;
              return (
                <div key={i.issue.id} className={`br ${sel?.kind === "issue" && sel.id === i.issue.id ? "on" : ""}`}>
                  <button type="button" className="tick" disabled={busy} aria-label={`${issueTitle(i.issue, i.series)} gekauft`}
                    onClick={() => run(() => actions.setBought(i.issue.id, today))} />
                  <button type="button" className="t" onClick={() => onSelect({ kind: "issue", id: i.issue.id })}>
                    <Cover issue={i.issue} readable={false} showNumber={false} publisherMark={false} />
                    <span className="tt">
                      <strong>{issueTitle(i.issue, i.series)}</strong>
                      <span>{i.issue.store_date ? (out ? `SEIT ${shortDate(i.issue.store_date)} IM LADEN` : `ERSCHEINT ${shortDate(i.issue.store_date)}`) : "OHNE ERSCHEINUNGSDATUM"}</span>
                    </span>
                    {b > 0 && <span className="blk">DAHINTER {b}</span>}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <ErrorNote error={error} onRetry={retry} busy={busy} />
      {list.length > 0 && <p className="mut" style={{ fontSize: 14, margin: "4px 0 0", lineHeight: 1.4 }}>Abhaken, wenn du es im Laden hast. Dann wird das Heft im Regal farbig und rutscht in die Reihenfolge.</p>}
      <div className="addrow">
        <span><strong>Hefte, die schon bei dir liegen?</strong> Trag sie als Altbestand ein, sie kommen zuerst dran.</span>
        <button type="button" className={`btn small ${sel?.kind === "import" ? "solid" : ""}`} style={{ alignSelf: "flex-start" }} onClick={() => onSelect({ kind: "import" })}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          Hefte eintragen
        </button>
      </div>
    </>
  );
}

/** The whole plan, evening by evening, and what has no date yet. */
function StapelOrder({ sel, onSelect }: { sel: StapelSel; onSelect: (s: StapelSel) => void }) {
  const { data, plan, today, items, stalled, eventOf, list: reading } = useStore();
  if (!data) return null;
  const added = reading.filter((e) => e.added).length;
  const byId = new Map(items.map((i) => [i.issue.id, i]));
  const evenings = plan.filter((e) => e.entries.length > 0);
  const total = evenings.reduce((n, e) => n + e.entries.length, 0);
  const last = evenings[evenings.length - 1]?.date;
  const days = (a: string, b: string) => Math.round((fromIso(b).getTime() - fromIso(a).getTime()) / 86400000);

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <span className="mut" style={{ fontSize: 14 }}>
          {total === 0 ? "Nichts geplant." : `${total} ${total === 1 ? "Heft" : "Hefte"}, ${data.settings.max_per_evening} pro Abend${last ? `, bis ${dayLabel(last)}` : ""}`}
        </span>
        <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className={`btn ${sel?.kind === "list" ? "solid" : ""}`} style={{ minHeight: 40, fontSize: 14, display: "inline-flex", alignItems: "center", gap: 8 }}
            aria-pressed={sel?.kind === "list"} onClick={() => onSelect({ kind: "list" })}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true"><path d="M9 6h12M9 12h12M9 18h12M4 5v2M4 11v2M4 17v2" /></svg>
            Hefte ordnen
            {added > 0 && <span className="stk" style={{ fontSize: 12, padding: "1px 5px" }}>{added} NEU</span>}
          </button>
        </span>
      </div>
      {evenings.length > 0 && (
        <section className="order" aria-label="Lesereihenfolge">
          {evenings.map((e, k) => {
            const list = e.entries.map((x) => byId.get(x.issueId)).filter((x): x is Item => !!x);
            const gap = k > 0 ? days(evenings[k - 1].date, e.date) - 1 : 0;
            return (
              <div key={e.date}>
                {gap > 0 && <div className="gap">… {gap === 1 ? "1 ABEND" : `${gap} ABENDE`} OHNE LESBARES HEFT</div>}
                <div className="eve">
                  <span className="d">{e.date === today ? <span className="stk">HEUTE</span> : dayLabel(e.date)}</span>
                  <div className="body">
                    <div className="strip">
                      {list.map((i) => (
                        <button key={i.issue.id} type="button" onClick={() => onSelect({ kind: "issue", id: i.issue.id })} aria-label={issueTitle(i.issue, i.series)}
                          className={sel?.kind === "issue" && sel.id === i.issue.id ? "on" : ""}>
                          <Cover issue={i.issue} readable={i.readable} />
                        </button>
                      ))}
                    </div>
                    <span className="runs">
                      <EventTags issues={list.map((i) => i.issue)} marks={eventOf} />
                      {runsLabel(list)}
                      {e.entries.some((x) => x.pinned) && <span className="handmark" title="Von Hand verschoben" aria-label="Von Hand verschoben" role="img"><HandIcon size={15} /></span>}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      )}
      {stalled.length > 0 && (
        <section aria-label="Ohne Termin" style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
          <h2 style={{ fontSize: 22 }}>Ohne Termin</h2>
          <div style={{ borderTop: "3px solid var(--ink)", display: "flex", flexDirection: "column" }}>
            {stalled.map(({ issueId, behind }) => {
              const it = byId.get(issueId);
              if (!it) return null;
              return (
                <button key={issueId} type="button" className="evening waitrow" style={{ alignItems: "center" }} onClick={() => onSelect({ kind: "issue", id: issueId })}>
                  <Cover issue={it.issue} readable={false} style={{ width: 30, flex: "none" }} />
                  <span style={{ fontSize: 15, flex: 1 }}>
                    <strong>{issueTitle(it.issue, it.series)}</strong> {it.ui.format === "print" ? "ist nicht als gekauft markiert" : "hat noch kein Erscheinungsdatum"}, dahinter {behind === 1 ? "1 Heft" : `${behind} Hefte`}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}

/** Wide detail: all issues of one series on the pile. */
export function StapelSeries({ seriesId, onSelect }: { seriesId: number; onSelect: (s: StapelSel) => void }) {
  const { data, items, plan, today } = useStore();
  const range = useSeriesRange(seriesId);
  const list = items.filter((i) => i.issue.series_id === seriesId && isOpen(i) && i.readable)
    .sort((a, b) => (a.issue.sort_number ?? 0) - (b.issue.sort_number ?? 0));
  const read = items.filter((i) => i.issue.series_id === seriesId && i.ui.status === "read").length;
  const series = data?.series.get(seriesId);
  const firstDay = plan.find((e) => e.entries.some((x) => list.some((i) => i.issue.id === x.issueId)))?.date;
  const formats = [...new Set(list.map((i) => i.ui.format))].map((f) => (f ? FORMAT_LABEL[f] : "Print"));
  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <h2 style={{ fontSize: 34, lineHeight: 1 }}>{seriesLong(series)}</h2>
        <span className="mut" style={{ fontSize: 15 }}>
          {list.length} offen · {read} gelesen{formats.length ? ` · ${formats.join(", ")}` : ""}{list.some((i) => i.ui.old_pile) ? " · Altbestand" : ""}
        </span>
      </div>
      <div className="grid" style={{ gridTemplateColumns: "repeat(5, minmax(0, 1fr))" }}>
        {list.map((i) => (
          <button key={i.issue.id} type="button" className="tile" onClick={() => onSelect({ kind: "issue", id: i.issue.id, series: seriesId })}
            aria-label={issueTitle(i.issue, i.series)}>
            <Cover issue={i.issue} />
          </button>
        ))}
      </div>
      <AllIssuesButton range={range} onClick={() => onSelect({ kind: "all", id: seriesId })} />
      {firstDay && <span className="mut" style={{ fontSize: 14 }}>Im Plan ab {firstDay === today ? "heute" : shortDate(firstDay)}, {data?.settings.max_per_evening} Hefte pro Abend.</span>}
    </>
  );
}
