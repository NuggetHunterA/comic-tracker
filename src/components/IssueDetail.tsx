import { useEffect, useRef, useState } from "react";
import { metron, supabase } from "../lib/supabase";
import { actions, useStore, eventDone } from "../lib/store";
import { addDays, dateLabel, dayLabel, shortDate } from "../lib/dates";
import { FORMAT_LABEL, issueTitle, seriesLong } from "../lib/labels";
import { readableFrom } from "../lib/plan";
import type { Format, Issue, Mark } from "../lib/types";
import { HandIcon } from "./HandIcon";
import { Cover } from "./Cover";
import { MARK_LABEL, MarkIcon } from "./MarkIcon";
import { FormatChips } from "./FormatChips";
import { useRun } from "./useRun";
import { ErrorNote } from "./ErrorNote";
import { report } from "../lib/errors";
import { useUndo } from "../lib/undo";
import { RIP_MS, ripCover } from "../lib/rip";
import { flyToPile, pressStamp, thud } from "../lib/motion";
import { useInfiniteHref } from "../lib/infiniteLink";
import { useWebtoonHref } from "../lib/webtoonLink";
import { defaultFormatOf, isSub, subFormatOf } from "../lib/publisher";
import { EVENT_COLORS, defaultShort, eventHex } from "../lib/events";
import { openEvent, openRun } from "../lib/nav";
import { creditsDue, writerDue, type CreditsState } from "../../supabase/functions/_shared/writer";


type Props = { issueId: number; onClose?: () => void };

/** A fresh detail per issue, so a moment just played for one issue does not replay on the next. */
export function IssueDetail(props: Props) {
  return <IssueDetailBody key={props.issueId} {...props} />;
}

const ICON = {
  check: <path d="M4 12.5l5 5L20 6.5" />,
  out: <path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" />,
  next: <path d="M4 12h14M13 6l6 6-6 6" />,
  tonight: <><circle cx="12" cy="12" r="7" /><circle cx="12" cy="12" r="2" /></>,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  back: <path d="M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10h-3" />,
  pin: <><circle cx="12" cy="8" r="4" /><path d="M12 12v9" /></>,
  dots: <><circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" /></>,
};
type Slot = { icon: keyof typeof ICON; label: string; title: string; onClick?: () => void; href?: string };
type More = { label: string; onClick: () => void; warn?: boolean };

function Icon({ name }: { name: keyof typeof ICON }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="square" aria-hidden="true">{ICON[name]}</svg>;
}

// On a desktop there is room to show everything under Mehr at once.
const DESK = "(min-width: 1300px)";
function useDesk() {
  const [desk, setDesk] = useState(() => window.matchMedia(DESK).matches);
  useEffect(() => {
    const mq = window.matchMedia(DESK);
    const on = () => setDesk(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return desk;
}

function IssueDetailBody({ issueId, onClose }: Props) {
  const { data, today, plan, list, moveTo, release, markRead: read, setMark } = useStore();
  const { run, retry, busy, error } = useRun();
  const { snapshot, offerRead } = useUndo();
  const [picked, setPickFormat] = useState<Format | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const desk = useDesk();
  const showMore = moreOpen || desk;
  const head = useRef<HTMLDivElement>(null);
  // What was just done here, so only that plays its moment (not every time the detail opens).
  const [stamped, setStamped] = useState<Mark | null>(null);
  const [pinned, setPinned] = useState(false);
  const [justFollowed, setJustFollowed] = useState(false);
  const issue = data?.issues.get(issueId);
  const series = issue ? data?.series.get(issue.series_id) : undefined;
  const ui = data?.userIssues.get(issueId);
  const sub = subFormatOf(series);
  const delays = [data?.settings.infinite_delay_days ?? 30, data?.settings.webtoon_delay_days ?? 30] as const;
  // Look the issue page up only once it is out on Infinite; before that there is nothing to find.
  const unlocked = !!data && !!issue && !!sub && (readableFrom(issue.store_date, sub, null, ...delays) ?? "9999") <= today;
  const infiniteHref = useInfiniteHref(issue, series, ui?.format === "infinite" && ui.status !== "read" && unlocked);
  const webtoonHref = useWebtoonHref(issue, series, ui?.format === "webtoon" && ui.status !== "read" && unlocked);
  if (!data) return null;
  if (!issue) return <p className="mut">Heft nicht gefunden.</p>;
  const title = issueTitle(issue, series);
  const from = ui ? readableFrom(issue.store_date, ui.format, ui.bought_on, ...delays) : null;
  const readable = !!from && from <= today;
  // A publisher with a subscription: its issues can be read there or bought in print.
  const hasSub = !!sub;
  const pickFormat = picked ?? defaultFormatOf(series);
  const subDate = sub && issue.store_date ? readableFrom(issue.store_date, sub, null, ...delays) : null;
  const followed = data.followed.some((f) => f.series_id === issue.series_id);
  const followedFormat = data.followed.find((f) => f.series_id === issue.series_id)?.default_format;
  const cover = () => head.current?.querySelector<HTMLElement>(".cv");
  const toPile = () => {
    const cv = cover();
    if (cv) void flyToPile(cv);
    return run(() => actions.addIssue(issueId, "pile", pickFormat));
  };
  const markRead = async () => {
    // Tear the cover off, then tape it back on marked as read.
    const cv = cover();
    const rip = cv ? ripCover(cv) : null;
    const before = snapshot(issueId);
    await run(async () => {
      await Promise.all([read(issueId), new Promise((done) => window.setTimeout(done, RIP_MS))]);
      if (before) offerRead(before);
    });
    rip?.restore();
  };
  const readEarlier = () => run(() => actions.markReadEarlier(issueId));
  const toWishlist = () => { setPinned(true); run(() => actions.addIssue(issueId, "wishlist", null)); };
  const follow = async () => { if (await run(() => actions.follow(issue.series_id, defaultFormatOf(series)))) setJustFollowed(true); };

  // The toner bar: one pink main action, up to two slots, then Mehr. Everything else waits under Mehr.
  const fresh = !ui || ui.status === "dismissed";
  const picking = fresh || ui?.status === "wishlist";
  const hasRange = issue.sort_number !== null && (picking || ui?.status === "read");
  let go: { label: string; onClick: () => void } | null = null;
  let wait: string | null = null;
  const cand: Slot[] = [];
  const more: More[] = [];
  if (fresh) {
    go = { label: "Einplanen", onClick: toPile };
    cand.push({ icon: "check", label: "Gelesen", title: "Schon gelesen", onClick: readEarlier });
    cand.push({ icon: "pin", label: "Wunsch", title: "Auf die Wunschliste", onClick: toWishlist });
  } else if (ui.status === "wishlist") {
    go = { label: "Auf den Stapel", onClick: toPile };
    cand.push({ icon: "check", label: "Gelesen", title: "Schon gelesen", onClick: readEarlier });
    cand.push({ icon: "x", label: "Streichen", title: "Von der Liste", onClick: () => run(async () => { await actions.dismissIssue(issueId); onClose?.(); }) });
  } else if (ui.status !== "read") {
    if (readable) go = { label: "Gelesen", onClick: markRead };
    else if (!isSub(ui.format) && !ui.bought_on) go = { label: "Gekauft", onClick: () => run(() => actions.setBought(issueId, today)) };
    else if (from) wait = `AB ${shortDate(from)}`;
    if (ui.format === "infinite" && readable) cand.push({ icon: "out", label: "Infinite", title: "In Infinite öffnen", href: infiniteHref });
    if (ui.format === "webtoon" && readable) cand.push({ icon: "out", label: "Webtoon", title: "In Webtoon öffnen", href: webtoonHref });
    if (readable && !ui.skip_plan) {
      const tomorrow = { icon: "next" as const, label: "Morgen", title: "Auf morgen", onClick: () => run(() => moveTo(issueId, afterTonight(plan, list, today, issueId))) };
      if (isTonight(plan, today, issueId)) cand.push(tomorrow);
      else {
        cand.push({ icon: "tonight", label: "Heute", title: "Heute lesen", onClick: () => run(() => moveTo(issueId, 0)) });
        more.push({ label: "Auf morgen", onClick: tomorrow.onClick! });
      }
    }
    cand.push(ui.skip_plan
      ? { icon: "back", label: "Einplanen", title: "Wieder einplanen", onClick: () => run(() => actions.skipPlan(issueId, false)) }
      : { icon: "x", label: "Aus Plan", title: "Aus dem Plan", onClick: () => run(() => actions.skipPlan(issueId, true)) });
  }
  if (list.some((e) => e.issueId === issueId && e.manual)) more.push({ label: "Zurück in die automatische Sortierung", onClick: () => run(() => release(issueId)) });
  if (!followed) more.push({ label: "Serie folgen", onClick: follow });
  const slots = cand.slice(0, 2);
  // What does not fit in the bar goes first under Mehr.
  more.unshift(...cand.slice(2).map((c) => ({ label: c.title, onClick: c.onClick! })));
  if (ui?.status === "read") more.push({ label: "Doch nicht gelesen", warn: true, onClick: () => run(() => (!ui.format && !ui.read_on ? actions.removeIssue(issueId) : actions.markUnread(issueId))) });
  const onPile = !!ui && ui.status !== "read" && ui.status !== "dismissed" && ui.status !== "wishlist";
  if (onPile && !isSub(ui.format) && ui.bought_on) more.push({ label: "Doch nicht gekauft", onClick: () => run(() => actions.setBought(issueId, null)) });
  if (onPile) more.push({ label: "Vom Stapel entfernen", warn: true, onClick: () => run(async () => { await actions.removeIssue(issueId); onClose?.(); }) });
  // Undoing and removing come last, after the everyday changes.
  const moreRow = (m: More) => (
    <button key={m.label} type="button" className={`mrow ${m.warn ? "warn" : ""}`} disabled={busy} onClick={m.onClick}><span>{m.label}</span><Chevron /></button>
  );
  const moreCount = more.length + (hasRange ? 2 : 0) + (onPile && hasSub ? 1 : 0) + 1;

  return (
    // Keyed by the issue: switching to another one prints the sheet afresh under the laser.
    <div key={issueId} className="issue-detail">
      <div ref={head} className="dhead">
        <Cover issue={issue} readable={!ui || readable || ui.status === "read"} showNumber={false} tape={ui?.status === "read" ? "GELESEN" : true} style={{ width: "var(--detail-cover, 96px)", flex: "none", transform: "rotate(-1.5deg)" }}>
          {ui?.status === "read" && ui.mark && (
            <span key={ui.mark} className={`stamp grade ${ui.mark} ${stamped === ui.mark ? "hit" : ""}`}>
              {ui.mark === "fav" && <MarkIcon mark="fav" filled size={20} />}{ui.mark === "fav" ? "FAVORIT" : "FLOP"}
            </span>
          )}
          {ui?.status === "wishlist" && <span className={`pinned ${pinned ? "swing" : ""}`}><span className="pin" /><span className="lbl">WUNSCH</span></span>}
        </Cover>
        <div className="dmeta">
          <h2>{justFollowed && followed ? <span className="marker fresh">{title}</span> : title}</h2>
          <div className="facts">
            <div className="kv">
              <span>SERIE</span>
              <button type="button" className="evlink" onClick={() => openRun(issue.series_id, issueId)}>
                {seriesLong(series)} · Alle Hefte <span aria-hidden="true">›</span>
              </button>
            </div>
            {issue.store_date && (
              <div className="kv"><span>ERSCHEINT</span><span>{dateLabel(issue.store_date, today)}</span></div>
            )}
            <CreditLines issueId={issueId} />
            {sub && subDate && (!ui || (ui.format === sub && ui.status !== "read")) && (
              <div className="kv"><span>{sub === "infinite" ? "INFINITE" : "WEBTOON"}</span>{subDate <= today ? <span>Verfügbar</span> : <span><span className="stk">AB {shortDate(subDate)}</span></span>}</div>
            )}
            {ui && ui.format && (
              <div className="kv"><span>FORMAT</span><span>{FORMAT_LABEL[ui.format]}{ui.old_pile ? " · Altbestand" : ""}{!isSub(ui.format) ? (ui.bought_on ? ` · gekauft ${shortDate(ui.bought_on)}` : " · noch nicht gekauft") : ""}</span></div>
            )}
            <EventLine issueId={issueId} />
            {ui && <PlanLine issueId={issueId} plan={plan} today={today} />}
            {ui?.status === "read" && ui.read_on && <div className="kv"><span>GELESEN</span><span>{dayLabel(ui.read_on)}</span></div>}
          </div>
        </div>
      </div>

      {picking && sub && (
        <div className="readas"><span>LESEN ALS</span><FormatChips value={pickFormat} onChange={setPickFormat} sub={sub} /></div>
      )}

      {ui?.status === "read" && !desk && (
        <button type="button" className="morehead" aria-expanded={moreOpen} onClick={() => setMoreOpen(!moreOpen)}>
          <span>Mehr</span><span className="n">{moreCount}</span><Chevron open={moreOpen} />
        </button>
      )}

      {showMore && moreCount > 0 && (
        <div className="morelist" role="group" aria-label="Mehr">
          {more.filter((m) => !m.warn).map(moreRow)}
          {onPile && sub && (
            <div className="mrow"><span>Format</span><FormatChips value={ui.format ?? "print"} onChange={(f) => run(() => actions.setFormat(issueId, f))} sub={sub} /></div>
          )}
          <div className="mrow pick"><EventPick issue={issue} /></div>
          {hasRange && (
            <>
              <RangeAction issue={issue} mode="read" />
              <RangeAction issue={issue} mode="pile" format={followedFormat ?? defaultFormatOf(series)} />
            </>
          )}
          {more.filter((m) => m.warn).map(moreRow)}
        </div>
      )}

      <ErrorNote error={error} onRetry={retry} busy={busy} />

      {ui?.status === "read" ? (
        // Optional: most issues stay unmarked. A second tap takes the mark off again.
        <div role="group" aria-label="Markieren, wenn du magst" className="toner marks">
          {(["fav", "flop"] as const).map((m) => {
            const on = ui.mark === m;
            return (
              <button key={m} type="button" aria-pressed={on} className={`mark ${m} ${on ? "on" : ""}`} disabled={busy}
                onClick={(e) => {
                  if (!on) {
                    pressStamp(e.currentTarget);
                    setStamped(m);
                    thud(cover(), 230);
                  }
                  run(() => setMark(issueId, on ? null : m));
                }}>
                <MarkIcon mark={m} filled={on} />{MARK_LABEL[m]}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="toner">
          {go ? <button type="button" className="go" disabled={busy} onClick={go.onClick}>{go.label}</button>
            : wait ? <span className="go wait">{wait}</span> : null}
          {slots.map((sl) => sl.href ? (
            <a key={sl.label} className="slot" href={sl.href} title={sl.title} target={sl.href.startsWith("intent:") ? undefined : "_blank"} rel="noreferrer"><Icon name={sl.icon} />{sl.label}</a>
          ) : (
            <button key={sl.label} type="button" className="slot" title={sl.title} disabled={busy} onClick={sl.onClick}><Icon name={sl.icon} />{sl.label}</button>
          ))}
          {moreCount > 0 && !desk && (
            <button type="button" className={`slot ${moreOpen ? "on" : ""}`} aria-expanded={moreOpen} onClick={() => setMoreOpen(!moreOpen)}><Icon name="dots" />Mehr</button>
          )}
        </div>
      )}
    </div>
  );
}

function Chevron({ open }: { open?: boolean }) {
  return (
    <svg className="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true">
      <path d={open === undefined ? "M9 5l7 7-7 7" : open ? "M5 15l7-7 7 7" : "M5 9l7 7 7-7"} />
    </svg>
  );
}

function isTonight(plan: { date: string; entries: { issueId: number }[] }[], today: string, issueId: number) {
  return plan.some((e) => e.date === today && e.entries.some((x) => x.issueId === issueId));
}

/** The place in the list right after what is left of tonight, without the issue itself. */
function afterTonight(plan: { date: string; entries: { issueId: number }[] }[], list: { issueId: number }[], today: string, issueId: number) {
  const rest = list.filter((e) => e.issueId !== issueId);
  const tonight = new Set(plan.find((e) => e.date === today)?.entries.map((x) => x.issueId).filter((id) => id !== issueId) ?? []);
  let at = 0;
  rest.forEach((e, k) => { if (tonight.has(e.issueId)) at = k + 1; });
  return at;
}

function PlanLine({ issueId, plan, today }: { issueId: number; plan: { date: string; entries: { issueId: number; pinned: boolean }[] }[]; today: string }) {
  for (const e of plan) {
    const idx = e.entries.findIndex((x) => x.issueId === issueId);
    if (idx < 0) continue;
    const when = e.date === today ? "Heute" : e.date === addDays(today, 1) ? "Morgen" : dayLabel(e.date);
    return (
      <div className="kv"><span>GEPLANT</span><span>{when}, {idx + 1} von {e.entries.length}{e.entries[idx].pinned && <> <span className="handmark" title="Von Hand verschoben" aria-label="Von Hand verschoben" role="img"><HandIcon size={15} /></span></>}</span></div>
    );
  }
  return null;
}

interface Credits { writer: string | null; artist: string | null }

// Credits already looked up, so reopening a detail does not ask again.
const credits = new Map<number, Credits>();

/**
 * The issue's writer and main artist, one name each; asks Metron when either is due
 * (first open, release day, then weekly). Each line only shows once its name is known.
 */
function CreditLines({ issueId }: { issueId: number }) {
  const [c, setC] = useState<Credits | null>(() => credits.get(issueId) ?? null);
  useEffect(() => {
    if (credits.has(issueId)) return;
    let stale = false;
    (async () => {
      // "*" keeps the writer working while the artist columns are not in the database yet.
      const { data } = await supabase.from("issues").select("*").eq("id", issueId).maybeSingle<CreditsState>();
      let found: Credits = { writer: data?.writer ?? null, artist: data?.artist ?? null };
      const hasArtist = !!data && "artist_synced_at" in data;
      if (data && (hasArtist ? creditsDue(data) : writerDue(data))) {
        const fresh = await metron<Partial<Credits>>({ action: "issue-writer", issue_id: issueId });
        found = { writer: fresh.writer ?? found.writer, artist: fresh.artist ?? found.artist };
      }
      credits.set(issueId, found);
      if (!stale) setC(found);
    })().catch(() => {
      // No credits shown is fine; the cron fills them in later.
    });
    return () => { stale = true; };
  }, [issueId]);
  if (!c) return null;
  return (
    <>
      {c.writer && <div className="kv"><span>AUTOR</span><span>{c.writer}</span></div>}
      {c.artist && <div className="kv"><span>ZEICHNER</span><span>{c.artist}</span></div>}
    </>
  );
}

function EventLine({ issueId }: { issueId: number }) {
  const { eventOf } = useStore();
  const mark = eventOf.get(issueId);
  if (!mark) return null;
  return (
    <div className="kv">
      <span>EVENT</span>
      <button type="button" className="evlink" onClick={() => openEvent(mark.event.id)}>
        <span className="evdot" style={{ background: eventHex(mark.event.color) }} aria-hidden="true" />
        {mark.event.name} · Teil {mark.part} von {mark.total} <span aria-hidden="true">›</span>
      </button>
    </div>
  );
}

/** "Zu Event hinzufügen": the events to pick from, or a new one. */
function EventPick({ issue }: { issue: Issue }) {
  const { data, events, eventOf } = useStore();
  const { run, busy } = useRun();
  const current = eventOf.get(issue.id)?.event.id;
  const [newName, setNewName] = useState("");
  if (!data) return null;
  const ui = data.userIssues.get(issue.id);
  const format: Format = ui?.format ?? defaultFormatOf(data.series.get(issue.series_id));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <span style={{ fontWeight: 700, fontSize: 14 }}>{current ? "Event" : "Zu Event hinzufügen"}</span>
      <div className="chips">
        {/* Read-through events drop out; the issue's own event stays so it can be taken out. */}
        {events.filter((v) => !eventDone(v) || v.event.id === current).map((v) => (
          <button key={v.event.id} type="button" className={`chip ${current === v.event.id ? "on" : ""}`} aria-pressed={current === v.event.id} disabled={busy}
            onClick={() => run(() => (current === v.event.id ? actions.removeFromEvent(issue.id) : actions.addToEvent(v, issue, ui, format)))}>
            <span className="evdot" style={{ background: eventHex(v.event.color) }} aria-hidden="true" />{v.event.name}
          </button>
        ))}
      </div>
      <form className="jump" onSubmit={(e) => {
        e.preventDefault();
        const name = newName.trim();
        if (!name) return;
        run(async () => {
          const id = await actions.createEvent(name, defaultShort(name), EVENT_COLORS[events.length % EVENT_COLORS.length].id);
          await actions.addToEvent({ event: { id, name, short: defaultShort(name), color: "", manual_order: false, created_at: "" }, order: [], read: 0 }, issue, ui, format);
          setNewName("");
        });
      }}>
        <label className="sr-only" htmlFor={`newev-${issue.id}`}>Neues Event</label>
        <input id={`newev-${issue.id}`} type="text" placeholder="Neues Event, z. B. DC K.O." value={newName} onChange={(e) => setNewName(e.target.value)} autoComplete="off" style={{ width: "auto", flex: 1 }} />
        <button type="submit" className="btn" disabled={busy || !newName.trim()}>Anlegen</button>
      </form>
    </div>
  );
}

/**
 * "Bis #n alles gelesen" marks earlier issues as read; "Ab #n alles auf den Stapel"
 * puts this and later issues on the pile. Read and pile issues stay as they are.
 */
function RangeAction({ issue, mode, format }: { issue: Issue; mode: "read" | "pile"; format?: Format }) {
  const { data } = useStore();
  const { run, retry, busy, error } = useRun();
  const [open, setOpen] = useState(false);
  const [todo, setTodo] = useState<{ ids: number[]; end: string } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const label = mode === "read" ? `Bis #${issue.number} alles gelesen` : `Ab #${issue.number} alles auf den Stapel`;

  async function prepare() {
    setOpen(true);
    setTodo(null);
    setFailed(null);
    try {
      const rows: { id: number; number: string }[] = [];
      for (let from = 0; ; from += 1000) {
        const q = supabase.from("issues").select("id, number").eq("series_id", issue.series_id);
        const { data: d, error: e } = await (mode === "read" ? q.lte("sort_number", issue.sort_number!) : q.gte("sort_number", issue.sort_number!))
          .order("sort_number").range(from, from + 999);
        if (e) throw e;
        rows.push(...(d ?? []));
        if (!d || d.length < 1000) break;
      }
      const ids = rows.filter((r) => {
        const st = data?.userIssues.get(r.id)?.status;
        return st !== "pile" && st !== "read";
      }).map((r) => r.id);
      const end = mode === "read" ? rows[0]?.number : rows[rows.length - 1]?.number;
      setTodo({ ids, end: end ?? issue.number });
    } catch (e) {
      setFailed(report(e));
    }
  }

  if (!open) {
    return (
      <button type="button" className="mrow" aria-expanded="false" onClick={prepare}><span>{label}</span><Chevron /></button>
    );
  }
  const count = todo ? (todo.ids.length === 1 ? "1 Heft" : `${todo.ids.length} Hefte`) : "";
  const span = todo ? (mode === "read" ? `#${todo.end} bis #${issue.number}` : `#${issue.number} bis #${todo.end}`) : "";
  return (
    <div className="confirm" role="group" aria-label={label}>
      {failed ? <ErrorNote error={failed} onRetry={prepare} /> : !todo ? <p>Zähle die Hefte …</p> : todo.ids.length === 0 ? (
        <p>{mode === "read" ? `Bis #${issue.number}` : `Ab #${issue.number}`} ist schon alles gelesen oder liegt auf dem Stapel.</p>
      ) : mode === "read" ? (
        <p>Trägt {span} als gelesen ein, {todo.ids.length === 1 ? "das ist" : "das sind"} {count} ohne Lesedatum. Hefte auf dem Stapel bleiben, wo sie sind.</p>
      ) : (
        <p>Legt {span} auf den Stapel, {todo.ids.length === 1 ? "das ist" : "das sind"} {count} als {isSub(format) ? FORMAT_LABEL[format] : "Print, noch nicht gekauft"}. Gelesene Hefte bleiben gelesen. Im Plan kommen sie nach deinem Altbestand dran.</p>
      )}
      <div style={{ display: "flex", gap: 8 }}>
        {todo && todo.ids.length > 0 && (
          <button type="button" className="btn hot" style={{ flex: 1 }} disabled={busy}
            onClick={() => run(async () => {
              await (mode === "read" ? actions.markReadUpTo(todo.ids) : actions.pileAll(todo.ids, format ?? "print"));
              setOpen(false);
            })}>
            {busy ? "Trage ein …" : mode === "read" ? `${count} eintragen` : `${count} auf den Stapel`}
          </button>
        )}
        <button type="button" className="btn ghost" disabled={busy} onClick={() => setOpen(false)}>{todo && todo.ids.length > 0 ? "Abbrechen" : "Schließen"}</button>
      </div>
      <ErrorNote error={error} onRetry={retry} busy={busy} />
    </div>
  );
}
