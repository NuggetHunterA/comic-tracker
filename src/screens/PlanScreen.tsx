import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { actions, eventDone, useStore, type Item } from "../lib/store";
import { addDays, dayLabel, fromIso, shortDate, weekStart } from "../lib/dates";
import { FORMAT_LABEL, issueTitle } from "../lib/labels";
import { Cover, seriesColor } from "../components/Cover";
import { useRun } from "../components/useRun";
import { ErrorNote } from "../components/ErrorNote";
import { useUndo } from "../lib/undo";
import { RIP_RELEASE_MS, ripCover } from "../lib/rip";
import { eventHex } from "../lib/events";
import { isSub, type Verlag } from "../lib/publisher";
import { blindEnvelope, boxEnvelopes, nextDays, restOf, seasonEnvelope, THIN_MIN_FREE } from "../lib/archive";
import { ArchiveFlyer, BlindEnvelope, RestOfRun, SeasonFlyer } from "../components/ArchiveBox";
import { YearTeaser } from "./YearTeaser";
import { Flap } from "../components/Flap";
import { Feierabend } from "../components/Feierabend";
import { Seal, doneOn } from "../components/EventFinale";
import { readingStats } from "../lib/stats";
import { readJustNow } from "../lib/moments";
import { table, useTable } from "../lib/table";
import { buildShelf, suggestion, type Compartment, type EventCompartment, type FrontState, type Schuber } from "../lib/shelf";
import { dropIn, expect, printIn, slideOut, take, wipeOff } from "../lib/kopierer";
import { formatRoute, navigate } from "../lib/route";
import type { Evening } from "../lib/plan";

const wait = (ms: number) => new Promise((done) => window.setTimeout(done, ms));

/** The table, the shelf and the evenings ahead, shared by both panes. */
function usePlanModel() {
  const { data, plan, today, items, list, events, previewUp } = useStore();
  const ids = useTable();
  const max = Math.max(1, data?.settings.max_per_evening ?? 3);
  return useMemo(() => {
    const pile = new Map(items.filter((i) => i.ui.status === "pile").map((i) => [i.issue.id, i]));
    const onTable = ids.filter((id) => pile.has(id));
    const tableItems = onTable.map((id) => pile.get(id)!);
    const shelf = buildShelf(items, list, events, onTable);
    // With issues pulled by hand the evenings ahead are worked out again around them.
    const evenings: Evening[] = onTable.length ? previewUp(onTable) : plan;
    const tonight = (evenings.find((e) => e.date === today) ?? evenings.find((e) => e.date > today))?.entries.map((x) => x.issueId) ?? [];
    const next = suggestion(tonight, onTable, max);
    const unlocks = [...pile.values()]
      .filter((i) => isSub(i.ui.format) && i.readableFrom && i.readableFrom > today)
      .sort((a, b) => a.readableFrom!.localeCompare(b.readableFrom!) || a.issue.id - b.issue.id);
    return { onTable, tableItems, shelf, evenings, next, unlocks, max, pile };
  }, [items, list, events, ids, previewUp, plan, today, max]);
}

/** Puts issues on the table: each cover slides out of the shelf and is copied onto a slot. */
function pull(ids: number[], max: number) {
  const room = max - table.get().length;
  const take = ids.filter((id) => !table.get().includes(id)).slice(0, Math.max(0, room));
  for (const id of take) {
    const cv = document.querySelector<HTMLElement>(`[data-face="${id}"] .cv`);
    if (cv) slideOut(cv);
    expect("print", id);
  }
  if (take.length) table.add(take);
}

// Tap and long press on the same control: a long press (or a right click) opens the issue.
const press = { timer: 0, long: false };
function pressable(onTap: () => void, onLong: () => void) {
  const stop = () => window.clearTimeout(press.timer);
  return {
    onPointerDown: () => {
      press.long = false;
      stop();
      press.timer = window.setTimeout(() => {
        press.long = true;
        onLong();
      }, 480);
    },
    onPointerUp: stop,
    onPointerLeave: stop,
    onPointerCancel: stop,
    onContextMenu: (e: React.MouseEvent) => {
      e.preventDefault();
      stop();
      if (!press.long) onLong();
      press.long = true;
    },
    onClick: () => {
      if (press.long) {
        press.long = false;
        return;
      }
      onTap();
    },
  };
}

export function PlanScreen({ wide, selected, onSelect }: { wide: boolean; selected: number | null; onSelect: (id: number) => void }) {
  const { data, today, items, events, markRead: read } = useStore();
  const { run, retry, busy, error } = useRun();
  const { snapshot, offerRead } = useUndo();
  const model = usePlanModel();

  const extra = useMemo(() => {
    if (!data) return null;
    const readTonight = items.filter((i) => i.ui.status === "read" && i.ui.read_on === today);
    const readToday = readTonight.length;
    const favs = readTonight.filter((i) => i.ui.mark === "fav").length;
    const streak = readToday
      ? readingStats(items.filter((i) => i.ui.status === "read").map((i) => ({ issueId: i.issue.id, seriesId: i.issue.series_id, readOn: i.ui.read_on, mark: i.ui.mark ?? null })), today).streak
      : 0;
    // Events read to the end tonight keep their seal on the wall until midnight.
    const sealed = events.filter((v) => eventDone(v) && doneOn(v, (id) => data.userIssues.get(id)?.read_on) === today);
    const archive = data.archive ?? [];
    const days = nextDays(model.evenings, today);
    const free = days.filter((d) => d.free).length;
    const blind = model.onTable.length === 0 && readToday === 0 && model.shelf.readable === 0 ? blindEnvelope(archive, today) : null;
    const box = free >= THIN_MIN_FREE ? boxEnvelopes(archive, today, blind?.id) : [];
    const season = seasonEnvelope(archive, today);
    const rest = model.onTable.map((id) => restOf(archive, id)).find(Boolean) ?? null;
    return { readToday, favs, streak, sealed, blind, box, free, season, rest };
  }, [data, items, today, events, model]);

  const wall = useRef<HTMLElement>(null);
  useTableMotion(wall);

  if (!extra) return null;
  const { tableItems, max, next, unlocks, shelf } = model;
  const { readToday, favs, streak, sealed, blind, box, free, season, rest } = extra;
  const n = tableItems.length;

  // The cover tears off right away; the table closes up once the halves are falling clear.
  const markRead = async (issueId: number, card: HTMLElement | null) => {
    const cv = card?.querySelector<HTMLElement>(".cv");
    const rip = cv ? ripCover(cv) : null;
    const before = snapshot(issueId);
    const ok = await run(async () => {
      await Promise.all([read(issueId), wait(RIP_RELEASE_MS)]);
      table.remove(issueId);
      if (before) offerRead(before);
    });
    if (!ok) rip?.restore();
  };

  const putBack = (issueId: number, card: HTMLElement | null) => {
    const cv = card?.querySelector<HTMLElement>(".cv");
    if (cv) wipeOff(cv);
    expect("face", issueId);
    table.remove(issueId);
  };

  const first = next[0] ? model.pile.get(next[0]) : undefined;
  const lede = n === 0
    ? `Zieh dir bis zu ${max} Hefte aus dem Regal. Vorne steht immer das nächste Heft.`
    : n < max ? `${n} von ${max} Heften auf dem Tisch.` : "Der Tisch ist voll. Mit dem X legst du ein Heft zurück ins Regal.";

  let main: ReactNode;
  if (items.length === 0) {
    main = (
      <div className="empty">
        <strong style={{ fontSize: 17 }}>Das Regal ist leer.</strong>
        <span className="mut">Trag deinen Altbestand ein oder folge Serien, dann füllt sich das Regal von selbst.</span>
        <a className="btn solid" href="#stapel/eintragen" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none", alignSelf: "flex-start" }}>Hefte eintragen</a>
      </div>
    );
  } else if (n === 0 && readToday > 0) {
    main = (
      <Feierabend today={today} count={readToday} favs={favs} streak={streak}
        next={first ? { label: issueTitle(first.issue, first.series), onClick: () => pull([first.issue.id], max) } : null} />
    );
  } else if (n === 0 && blind) {
    main = (
      <>
        <span style={{ fontSize: 16 }}>Im Regal ist gerade nichts lesbar. Dafür ist Post aus dem Archiv da.</span>
        <BlindEnvelope envelope={blind} />
      </>
    );
  } else {
    main = (
      <>
        <p className="lede">{lede}</p>
        <section aria-label="Heute Abend lesen" className="tonight lesetisch" ref={wall}>
          {tableItems.map(({ issue, series }) => (
            <div key={issue.id} data-id={issue.id}>
              <button type="button" className="put" aria-label={`${issueTitle(issue, series)} zurück ins Regal`}
                onClick={(e) => putBack(issue.id, e.currentTarget.parentElement)}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
              <button type="button" onClick={() => onSelect(issue.id)} aria-label={`${issueTitle(issue, series)} öffnen`}
                style={{ padding: 0, border: "none", background: "none", cursor: "pointer" }}>
                <Cover issue={issue} tape big style={selected === issue.id ? { outline: "3px solid var(--pink)", outlineOffset: 3 } : undefined} />
              </button>
              <button type="button" className="btn" disabled={busy} aria-label={`${issueTitle(issue, series)} als gelesen markieren`}
                onClick={(e) => markRead(issue.id, e.currentTarget.parentElement)}>Gelesen</button>
            </div>
          ))}
          {Array.from({ length: Math.max(0, max - n) }, (_, k) => (
            <div key={`frei${k}`}>
              <span className="slot">
                <span className="d">FREI</span>
                <span>Zieh ein Heft aus dem Regal</span>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true">
                  {wide ? <path d="M4 12h15M13 5l7 7-7 7" /> : <path d="M12 4v15M5 13l7 7 7-7" />}
                </svg>
              </span>
            </div>
          ))}
        </section>
      </>
    );
  }

  const suggest = n < max && next.length > 0 && items.length > 0 && (
    <div className="suggest">
      <span>Keine Lust zu wählen?</span>
      <button type="button" className="btn small dashed" onClick={() => pull(next, max)}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true"><path d="M4 7h11l-3-3M20 17H9l3 3" /></svg>
        Leg mir was hin
      </button>
    </div>
  );

  const banner = unlocks.length > 0 && (
    <section className="unlock" aria-label="Demnächst freigeschaltet">
      <span className="uh">Demnächst freigeschaltet</span>
      <div className="ul3">
        {unlocks.slice(0, 3).map((i) => (
          <button key={i.issue.id} type="button" className="ui" onClick={() => onSelect(i.issue.id)} aria-label={`${issueTitle(i.issue, i.series)}, ab ${shortDate(i.readableFrom!)}`}>
            <Cover issue={i.issue} readable={false} showNumber={false} publisherMark={false} />
            <span className="ut">
              <span className="stk">AB {shortDate(i.readableFrom!)}</span>
              <span className="un">{issueTitle(i.issue, i.series)}</span>
              <span className="uf">{FORMAT_LABEL[i.ui.format!]}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );

  const flyers = (
    <>
      {box.length > 0 && <ArchiveFlyer envelopes={box} free={free} />}
      {season && <SeasonFlyer envelope={season} />}
    </>
  );

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span className="stk" style={{ transform: "rotate(-1deg)", fontSize: 14, padding: "3px 8px" }}>{dayLabel(today)}</span>
        <span className="d tally">
          <span>OFFEN: <Flap value={String(shelf.readable)} /></span>
          {readToday > 0 && <span>HEUTE GELESEN: <Flap value={String(readToday)} from={readToday === 1 && readJustNow() ? "0" : undefined} /></span>}
        </span>
      </div>
      <YearTeaser />
      <div className="tonight-head">
        <h1 style={{ fontSize: "clamp(44px, 13vw, 60px)", lineHeight: 0.92 }}>Heute{wide ? <br /> : " "}Abend</h1>
        {sealed.length > 0 && (
          <span className="wall-seals">
            {sealed.slice(0, 2).map((v) => <Seal key={v.event.id} event={v.event} total={v.order.length} />)}
          </span>
        )}
      </div>
      {main}
      {rest && <RestOfRun envelope={rest.envelope} rest={rest.rest} />}
      <ErrorNote error={error} onRetry={retry} busy={busy} />
      {suggest}
      {wide ? (
        <>
          {flyers}
          {banner && <div style={{ marginTop: "auto" }}>{banner}</div>}
        </>
      ) : items.length > 0 && (
        <>
          <ShelfPane wide={false} onSelect={onSelect} />
          {flyers}
          {banner}
        </>
      )}
    </>
  );
}

/** Remembered while the app is open, so coming back to the plan keeps the view. */
let lastView: "regal" | "wochen" = "regal";

/** Regal or Wochen: the right pane unfolded, under the table folded. */
export function ShelfPane({ wide, onSelect }: { wide: boolean; onSelect: (id: number) => void }) {
  const { today, eventOf } = useStore();
  const model = usePlanModel();
  const [view, setViewState] = useState(lastView);
  const setView = (v: typeof view) => { lastView = v; setViewState(v); };
  const [asking, setAsking] = useState<Item | null>(null);
  const { run, retry, busy, error } = useRun();
  const { shelf, max, onTable, evenings, unlocks } = model;
  const full = onTable.length >= max;

  const buy = async (i: Item) => {
    const ok = await run(() => actions.setBought(i.issue.id, today));
    if (ok) {
      setAsking(null);
      pull([i.issue.id], max);
    }
  };

  return (
    <>
      <div className="sect">
        <div className="tabs vt" role="group" aria-label="Ansicht">
          {(["regal", "wochen"] as const).map((v) => (
            <button key={v} type="button" className={`seg ${view === v ? "on" : ""}`} aria-pressed={view === v} onClick={() => setView(v)}>
              {v === "regal" ? "Regal" : "Wochen"}
            </button>
          ))}
        </div>
        <span className="d">{shelf.readable} LESBAR{shelf.coming > 0 ? ` · ${shelf.coming} KOMMEN` : ""}</span>
      </div>
      {view === "regal" ? (
        <Regal wide={wide} full={full} max={max} onSelect={onSelect} onAsk={setAsking} />
      ) : (
        <Weeks evenings={evenings} today={today} unlockDays={new Set(unlocks.map((i) => i.readableFrom!))} wide={wide}
          eventColor={(id) => { const m = eventOf.get(id); return m ? eventHex(m.event.color) : null; }} onSelect={onSelect} />
      )}
      {asking && (
        <div className="askbar" role="group" aria-label="Gekauft?">
          <span><strong>{issueTitle(asking.issue, asking.series)}</strong> schon gekauft?</span>
          <ErrorNote error={error} onRetry={retry} busy={busy} />
          <span className="ab">
            <button type="button" className="btn solid small" disabled={busy} onClick={() => buy(asking)}>Ja, gekauft</button>
            <button type="button" className="btn small" onClick={() => setAsking(null)}>Noch nicht</button>
          </span>
        </div>
      )}
    </>
  );
}

const CHEV = <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>;
/** Spines shown at full width; the rest stand as slivers. */
const FULL = 2;
const SLIVERS = 7;
const spineHeight = (id: number, wide: boolean) => (wide ? 140 : 108) + ((id * 37) % 13);

function Regal({ wide, full, max, onSelect, onAsk }: { wide: boolean; full: boolean; max: number; onSelect: (id: number) => void; onAsk: (i: Item) => void }) {
  const { shelf } = usePlanModel();
  const per = 2;
  const front = (state: FrontState | null, i: Item) => ({
    tap: () => {
      if (state === "pull" && !full) pull([i.issue.id], max);
      else if (state === "buy") onAsk(i);
      else onSelect(i.issue.id);
    },
    long: () => onSelect(i.issue.id),
  });

  const seriesCol = (c: Compartment): Col => ({
    key: c.key,
    grow: c.items.length > 0,
    body: c.items.length === 0 ? (
      <span className="leer" aria-hidden="true">AUF DEM TISCH</span>
    ) : (
      <>
        {Array.from({ length: Math.min(c.out, 2) }, (_, k) => <span key={`g${k}`} className="sp gone" style={{ ["--h" as string]: `${spineHeight(k, wide)}px` }} />)}
        <Face item={c.items[0]} state={c.front!} full={full} {...front(c.front, c.items[0])} />
        <Spines items={c.items.slice(1)} wide={wide} />
      </>
    ),
    label: (
      <a className="lbl link" href={formatRoute({ tab: "serien", sub: "serien", sel: { kind: "all", id: c.seriesId } })} aria-label={`${c.name}: alle Hefte`}>
        <span className="nm">{c.name}</span><span className="ct">{c.items.length}</span>{CHEV}
      </a>
    ),
  });

  const eventCol = (e: EventCompartment): Col => ({
    key: `e${e.view.event.id}`,
    grow: true,
    body: e.items.length === 0 ? (
      <span className="leer" aria-hidden="true">AUF DEM TISCH</span>
    ) : (
      <>
        {Array.from({ length: Math.min(e.out, 2) }, (_, k) => <span key={`g${k}`} className="sp gone" style={{ ["--h" as string]: `${spineHeight(k, wide)}px` }} />)}
        <Face item={e.items[0]} state={e.front!} full={full} {...front(e.front, e.items[0])} />
        <Spines items={e.items.slice(1)} wide={wide} />
      </>
    ),
    label: (
      <a className="lbl link evl" href={formatRoute({ tab: "serien", sub: "events", sel: { kind: "event", id: e.view.event.id } })}
        style={{ background: eventHex(e.view.event.color) }} aria-label={`${e.view.event.name}: ${e.view.read} von ${e.view.order.length} gelesen`}>
        <span className="nm">{e.view.event.name} · läuft</span><span className="ct">{e.view.read}/{e.view.order.length}</span>{CHEV}
      </a>
    ),
  });

  const casesCol = (cases: Schuber[]): Col => ({
    key: "cases",
    grow: false,
    body: <span className="cases">{cases.map((s) => <SchuberBox key={s.view.event.id} s={s} wide={wide} full={full} max={max} onAsk={onAsk} />)}</span>,
    label: <span className="lbl"><span className="nm">Nicht begonnen</span><span className="ct">{cases.length}</span></span>,
  });

  const evCols = [...shelf.running.map(eventCol), ...(shelf.cases.length ? [casesCol(shelf.cases)] : [])];

  return (
    <div className={`shelves ${wide ? "wall" : ""}`}>
      {evCols.length > 0 && (
        <>
          <div className="pubsign ev">
            <h3>Events</h3>
            <span className="d">
              {[shelf.running.length ? `${shelf.running.length} LÄUFT` : "", shelf.cases.length ? `${shelf.cases.length} IM SCHUBER` : ""].filter(Boolean).join(" · ")}
            </span>
          </div>
          {chunk(evCols, per).map((row, k) => <Board key={`ev${k}`} cls="evboard" cols={row} />)}
        </>
      )}
      {shelf.sections.map((s) => (
        <Fragment key={s.verlag}>
          <PubSign verlag={s.verlag} open={s.open} />
          {chunk(s.comps.map(seriesCol), per).map((row, k) => <Board key={`${s.verlag}${k}`} cls={`pub-${s.verlag}`} cols={row} />)}
        </Fragment>
      ))}
    </div>
  );
}

interface Col { key: string; grow: boolean; body: ReactNode; label: ReactNode }

function chunk<T>(xs: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let k = 0; k < xs.length; k += n) out.push(xs.slice(k, k + n));
  return out;
}

/** One shelf board: compartments split by dividers, the plank, the name plates under it. */
function Board({ cls, cols }: { cls: string; cols: Col[] }) {
  const template = cols.map((c) => (c.grow ? "minmax(0, 1fr)" : "auto")).join(" 6px ");
  return (
    <div className={`board ${cls}`} style={{ gridTemplateColumns: template }}>
      {cols.map((c, k) => (
        <Fragment key={c.key}>
          {k > 0 && <span className="divider" aria-hidden="true" style={{ gridColumn: 2 * k, gridRow: 1 }} />}
          <div className={`comp ${c.grow ? "" : "narrow"}`} style={{ gridColumn: 2 * k + 1, gridRow: 1 }}>{c.body}</div>
          <div className="lblcell" style={{ gridColumn: 2 * k + 1, gridRow: 3 }}>{c.label}</div>
        </Fragment>
      ))}
      <div className="plank" aria-hidden="true" style={{ gridColumn: "1 / -1", gridRow: 2 }} />
    </div>
  );
}

function PubSign({ verlag, open }: { verlag: Verlag; open: number }) {
  return (
    <div className={`pubsign ${verlag}`}>
      {verlag === "dc" && <span className="mark dc" aria-hidden="true">DC</span>}
      {verlag === "marvel" && <span className="mark marvel" aria-hidden="true">MARVEL</span>}
      <h3>{verlag === "dc" ? "DC-Regal" : verlag === "marvel" ? "Marvel-Regal" : "Weitere"}</h3>
      <span className="d">{open} {open === 1 ? "HEFT" : "HEFTE"}</span>
    </div>
  );
}

/** The next issue, face out at the front of its compartment. */
function Face({ item, state, full, tap, long }: { item: Item; state: FrontState; full: boolean; tap: () => void; long: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (ref.current && take("face", item.issue.id)) dropIn(ref.current);
  }, [item.issue.id]);
  const pullable = state === "pull" && !full;
  const title = issueTitle(item.issue, item.series);
  const label =
    state === "pull" ? (full ? `${title}. Der Tisch ist voll.` : `${title} aus dem Regal nehmen`) :
    state === "buy" ? `${title}, noch nicht gekauft` :
    `${title}, ${item.readableFrom ? `ab ${shortDate(item.readableFrom)}` : "noch ohne Datum"}`;
  return (
    <button ref={ref} type="button" className={`vorne ${pullable ? "pull" : ""}`} data-face={item.issue.id} aria-label={label} {...pressable(tap, long)}>
      <Cover issue={item.issue} readable={state === "pull"} publisherMark={false} />
      {state === "wait" && <span className="unl">{item.readableFrom ? `AB ${shortDate(item.readableFrom)}` : "OHNE DATUM"}</span>}
      {state === "buy" && <span className="unl buy">NICHT GEKAUFT</span>}
    </button>
  );
}

function Spines({ items, wide }: { items: Item[]; wide: boolean }) {
  const { eventOf } = useStore();
  const shown = items.slice(0, FULL + SLIVERS);
  return (
    <>
      {shown.map((i, k) => {
        const m = eventOf.get(i.issue.id);
        return (
          <span key={i.issue.id} aria-hidden="true" className={`sp ${k >= FULL ? "sliver" : ""} ${i.readable ? "" : "copy"}`}
            style={{ ["--h" as string]: `${spineHeight(i.issue.id, wide)}px`, backgroundColor: seriesColor(i.issue.series_id) }}>
            {m && <span className="ev" style={{ background: eventHex(m.event.color) }} />}
            <span className="t">{i.series?.name ?? ""}</span>
            <span className="n">{i.issue.number}</span>
          </span>
        );
      })}
    </>
  );
}

/** An event not started yet: tap puts part 1 on the table, a long press opens the event. */
function SchuberBox({ s, wide, full, max, onAsk }: { s: Schuber; wide: boolean; full: boolean; max: number; onAsk: (i: Item) => void }) {
  const { event } = s.view;
  const open = () => navigate({ tab: "serien", sub: "events", sel: { kind: "event", id: event.id } });
  const tap = () => {
    if (s.front === "pull" && !full && s.first) pull([s.first.issue.id], max);
    else if (s.front === "buy" && s.first) onAsk(s.first);
    else open();
  };
  const label = s.front === "pull" && !full ? `${event.name} anfangen, ${s.open} Hefte` : `${event.name}, ${s.open} Hefte`;
  return (
    <button type="button" className="schuber" data-face={s.first?.issue.id} aria-label={label} {...pressable(tap, open)}
      style={{ ["--c" as string]: eventHex(event.color), ["--h" as string]: `${wide ? 150 : 112}px` }}>
      <span className="sn">{event.name}</span>
      <span className="sc">{s.open} HEFTE</span>
      {s.front === "wait" && s.first && <span className="unl">{s.first.readableFrom ? `AB ${shortDate(s.first.readableFrom)}` : "OHNE DATUM"}</span>}
      {s.front === "buy" && <span className="unl buy">NICHT GEKAUFT</span>}
    </button>
  );
}

const WEEKDAYS = ["MO", "DI", "MI", "DO", "FR", "SA", "SO"];

/** ISO calendar week. */
function isoWeek(iso: string): number {
  const d = fromIso(iso);
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t.getTime() - y0.getTime()) / 86400000 + 1) / 7);
}

/** The reading list as it would run if nothing is pulled by hand, week by week. */
function Weeks({ evenings, today, unlockDays, wide, eventColor, onSelect }: {
  evenings: Evening[]; today: string; unlockDays: Set<string>; wide: boolean;
  eventColor: (issueId: number) => string | null; onSelect: (id: number) => void;
}) {
  const { data } = useStore();
  const byDate = new Map(evenings.map((e) => [e.date, e.entries]));
  const start = weekStart(today);
  const last = evenings.filter((e) => e.entries.length).map((e) => e.date).sort().pop() ?? today;
  const span = Math.round((fromIso(last).getTime() - fromIso(start).getTime()) / 86400000);
  const count = Math.min(8, Math.max(3, Math.floor(span / 7) + 1));
  if (!data) return null;
  return (
    <div className="weeks">
      <div className="wk-head">{WEEKDAYS.map((w) => <span key={w}>{w}</span>)}</div>
      {Array.from({ length: count }, (_, w) => {
        const monday = addDays(start, w * 7);
        return (
          <div key={monday} className="wk">
            <span className="kw">KW {isoWeek(monday)}</span>
            <div className="days">
              {Array.from({ length: 7 }, (_, d) => {
                const date = addDays(monday, d);
                const past = date < today;
                const isToday = date === today;
                const list = byDate.get(date) ?? [];
                return (
                  <div key={date} className={`day ${past ? "past" : ""} ${isToday ? "today" : ""}`}>
                    <span className="dn">{isToday ? "HEUTE" : Number(date.slice(8, 10))}</span>
                    {!past && unlockDays.has(date) && <span className="neu">NEU</span>}
                    {!past && (list.length ? (
                      <span className="mini">
                        {list.map(({ issueId }) => {
                          const issue = data.issues.get(issueId);
                          if (!issue) return null;
                          const c = eventColor(issueId);
                          return (
                            <button key={issueId} type="button" onClick={() => onSelect(issueId)} aria-label={`${issueTitle(issue, data.series.get(issue.series_id))}, ${dayLabel(date)}`}>
                              <Cover issue={issue} showNumber={wide} publisherMark={false} eventMark={false}
                                style={c ? { boxShadow: `0 -4px 0 0 ${c}` } : undefined} />
                            </button>
                          );
                        })}
                      </span>
                    ) : <span className="fr">FREI</span>)}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      <p className="wk-note">So läuft deine Liste, wenn du nichts selbst aus dem Regal ziehst. Die Reihenfolge änderst du im Tab <a href="#stapel">Liste</a>.</p>
    </div>
  );
}

/** Table covers: the rest slide over (FLIP) when one leaves, a pulled one is copied in. */
function useTableMotion(ref: React.RefObject<HTMLElement>) {
  const last = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    const prev = last.current;
    const now = new Map<string, { x: number; y: number }>();
    for (const el of Array.from(ref.current?.children ?? []) as HTMLElement[]) {
      const id = el.dataset.id;
      if (!id) continue;
      const pos = { x: el.offsetLeft, y: el.offsetTop };
      now.set(id, pos);
      const was = prev.get(id);
      const cv = el.querySelector<HTMLElement>(".cv");
      if (!was && cv && take("print", Number(id))) printIn(cv);
      else if (was && (was.x !== pos.x || was.y !== pos.y)) {
        el.animate([{ transform: `translate(${was.x - pos.x}px, ${was.y - pos.y}px)` }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
      }
    }
    last.current = now;
  });
}

/** Drops issues that left the pile (read elsewhere, removed) from the table. */
export function useTableCleanup() {
  const { data, items } = useStore();
  useEffect(() => {
    if (!data) return;
    const open = new Set(items.filter((i) => i.ui.status === "pile").map((i) => i.issue.id));
    table.keep((id) => open.has(id));
  }, [data, items]);
}
