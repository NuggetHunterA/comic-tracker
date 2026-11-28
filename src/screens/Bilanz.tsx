import { useEffect, useMemo, useState } from "react";
import { Flap } from "../components/Flap";
import { loadBilanzSeen, saveBilanzSeen, type BilanzSeen } from "../lib/moments";
import { useStore } from "../lib/store";
import { dayLabel, monthLabel, shortDate } from "../lib/dates";
import { issueTitle, seriesLong } from "../lib/labels";
import { TOP, readingStats, type ReadIssue } from "../lib/stats";
import { MarkIcon } from "../components/MarkIcon";
import { Cover } from "../components/Cover";
import type { StapelSel } from "./StapelScreen";
import { verlagOf } from "../lib/publisher";

const DAYS = ["MO", "DI", "MI", "DO", "FR", "SA", "SO"];
const hefte = (n: number) => (n === 1 ? "1 Heft" : `${n} Hefte`);

/** What has been read: this week, the weeks before, the best issues and series. */
export function Bilanz({ sel, onSelect }: { sel: StapelSel; onSelect: (s: StapelSel) => void }) {
  const { data, items, today } = useStore();
  const reads = useMemo(() => items.filter((i) => i.ui.status === "read"), [items]);
  const stats = useMemo(
    () => readingStats(reads.map((i) => ({ issueId: i.issue.id, seriesId: i.issue.series_id, readOn: i.ui.read_on, mark: i.ui.mark ?? null })), today),
    [reads, today],
  );
  // The counters turn over from what this device showed last time; unchanged ones stand still.
  const [seen] = useState(loadBilanzSeen);
  const shown: BilanzSeen = {
    week: String(stats.week.count), last: String(stats.lastWeek), streak: String(stats.streak), month: String(stats.month),
    total: String(stats.total), favs: String(stats.favs.length),
  };
  const key = JSON.stringify(shown);
  useEffect(() => {
    if (stats.total > 0) saveBilanzSeen(JSON.parse(key) as BilanzSeen);
  }, [key, stats.total]);
  const flap = (k: string, zero = "0") => <Flap value={shown[k]} from={seen ? seen[k] ?? shown[k] : zero} delay={300} />;
  if (!data) return null;
  const byId = new Map(reads.map((i) => [i.issue.id, i]));

  if (stats.total === 0) {
    return (
      <div className="empty">
        <strong style={{ fontSize: 17 }}>Noch nichts gelesen.</strong>
        <span className="mut">Sobald du ein Heft als gelesen abhakst, steht hier, was du liest. Was dir besonders gefällt, markierst du als Favorit, wenn dir danach ist.</span>
      </div>
    );
  }

  const { week, weeks } = stats;
  const thisWeek = week.days.flatMap((d) => d.ids).reverse().map((id) => byId.get(id)!).filter(Boolean);
  const dayMax = Math.max(3, ...week.days.map((d) => d.ids.length));
  const weekMax = Math.max(1, ...weeks.map((w) => w.count));
  const peak = weeks.reduce((m, w, k) => (w.count > weeks[m].count ? k : m), 0);
  const readOf = (seriesId: number) => reads.filter((i) => i.issue.series_id === seriesId).length;
  const issueOn = (id: number) => sel?.kind === "issue" && sel.id === id;

  return (
    <div className="bilanz">
      <section aria-labelledby="bz-week">
        <h2 id="bz-week" className="bz-head"><span className="bz-n">{flap("week")}</span> {week.count === 1 ? "Heft" : "Hefte"} diese Woche</h2>
        <span className="d mut bz-sub">
          LETZTE WOCHE {flap("last")}{stats.streak > 1 && <> · {flap("streak")} ABENDE IN FOLGE</>}
        </span>
        <div className="bz-days">
          {week.days.map((d, k) => {
            const future = d.date > today;
            return (
              <div key={d.date} className={`bz-day ${future ? "later" : ""}`} aria-label={`${dayLabel(d.date)}: ${hefte(d.ids.length)}`} role="img">
                <span className="bz-ticks" style={{ height: dayMax * 15 }}>
                  {d.ids.map((id) => <i key={id} />)}
                </span>
                {d.date === today ? <span className="stk">{DAYS[k]}</span> : <span className="d">{DAYS[k]}</span>}
              </div>
            );
          })}
        </div>
        {thisWeek.length > 0 && (
          <div className="bz-strip">
            {thisWeek.map((i) => (
              <button key={i.issue.id} type="button" className={issueOn(i.issue.id) ? "on" : ""} aria-label={issueTitle(i.issue, i.series)}
                onClick={() => onSelect({ kind: "issue", id: i.issue.id })}>
                <Cover issue={i.issue} />
              </button>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="bz-weeks">
        <h2 id="bz-weeks" className="bz-h">Zwölf Wochen</h2>
        <div className="bz-bars" role="img" aria-label={weeks.map((w) => `Woche ab ${shortDate(w.start)}: ${hefte(w.count)}`).join(", ")}>
          {weeks.map((w, k) => {
            const now = k === weeks.length - 1;
            return (
              <div key={w.start} className={`bz-bar ${now ? "now" : ""}`} title={`Woche ab ${shortDate(w.start)}: ${hefte(w.count)}`}>
                {(now || k === peak) && w.count > 0 && <span className="d">{w.count}</span>}
                <i style={{ height: `${(w.count / weekMax) * 100}%` }} />
              </div>
            );
          })}
        </div>
        <div className="bz-axis d">
          <span>{shortDate(weeks[0].start)}</span>
          <span>{shortDate(weeks[6].start)}</span>
          <span>JETZT</span>
        </div>
      </section>

      {stats.year > 0 && <WallEntry reads={reads} today={today} count={stats.year} onOpen={() => onSelect({ kind: "year", year: Number(today.slice(0, 4)) })} />}

      <Verlage reads={reads} from={weeks[0].start} today={today} />

      <section aria-label="Zahlen" className="bz-kv">
        <div className="kv"><span>{monthLabel(today)}</span><span>{flap("month")} {stats.month === 1 ? "Heft" : "Hefte"}</span></div>
        <div className="kv"><span>GESAMT</span><span>{flap("total")} {stats.total === 1 ? "Heft" : "Hefte"} gelesen</span></div>
        <div className="kv"><span>FAVORITEN</span><span>{stats.favs.length ? <>{flap("favs")} {stats.flops.length > 0 && <span className="mut">· {stats.flops.length} {stats.flops.length === 1 ? "Flop" : "Flops"}</span>}</> : "noch keine"}</span></div>
      </section>

      <section aria-labelledby="bz-favs">
        <h2 id="bz-favs" className="bz-h">Favoriten</h2>
        {stats.favs.length === 0 ? (
          <p className="mut bz-note">Hat dich ein Heft umgehauen? Markier es nach dem Lesen als Favorit. Muss aber nicht.</p>
        ) : (
          <>
            <IssueList list={stats.favs.slice(0, TOP)} byId={byId} on={issueOn} onSelect={onSelect} />
            {stats.favs.length > TOP && <p className="mut bz-note">Und {stats.favs.length - TOP} ältere. Alle hängen groß an der Jahreswand.</p>}
          </>
        )}
      </section>

      {stats.topSeries.length > 0 && (
        <section aria-labelledby="bz-series">
          <h2 id="bz-series" className="bz-h">Lieblingsserien</h2>
          <ol className="bz-rank">
            {stats.topSeries.map((s, k) => {
              const best = byId.get(s.best);
              const on = (sel?.kind === "series" || sel?.kind === "all") && sel.id === s.seriesId;
              return (
                <li key={s.seriesId}>
                  <button type="button" className={on ? "on" : ""} onClick={() => onSelect({ kind: "all", id: s.seriesId })}>
                    <span className="no">{k + 1}</span>
                    {best && <Cover issue={best.issue} showNumber={false} />}
                    <span className="t">
                      <strong>{seriesLong(data.series.get(s.seriesId))}</strong>
                      <span className="d mut">VON {readOf(s.seriesId)} GELESENEN</span>
                    </span>
                    <span className="gstamp fav" aria-label={`${s.favs} Favoriten`}><MarkIcon mark="fav" filled size={16} />{s.favs}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {stats.flops.length > 0 && (
        <section aria-labelledby="bz-flops">
          <h2 id="bz-flops" className="bz-h">Flops</h2>
          <IssueList list={stats.flops.slice(0, TOP)} byId={byId} on={issueOn} onSelect={onSelect} flop />
          {stats.flops.length > TOP && <p className="mut bz-note">Und {stats.flops.length - TOP} ältere.</p>}
        </section>
      )}
    </div>
  );
}

/** Favourites or flops, newest first, each opening its issue. */
function IssueList({ list, byId, on, onSelect, flop = false }: {
  list: ReadIssue[]; byId: Map<number, ReturnType<typeof useStore>["items"][number]>; on: (id: number) => boolean;
  onSelect: (s: StapelSel) => void; flop?: boolean;
}) {
  return (
    <ul className={`bz-rank marks ${flop ? "flops" : ""}`}>
      {list.map((r) => {
        const i = byId.get(r.issueId);
        if (!i) return null;
        return (
          <li key={r.issueId}>
            <button type="button" className={on(r.issueId) ? "on" : ""} onClick={() => onSelect({ kind: "issue", id: r.issueId })}>
              <Cover issue={i.issue} showNumber={false} />
              <span className="t">
                <strong>{issueTitle(i.issue, i.series)}</strong>
                <span className="d mut">{r.readOn ? dayLabel(r.readOn) : "früher gelesen"}</span>
              </span>
              <span className={`gstamp ${flop ? "flop" : "fav"}`}><MarkIcon mark={flop ? "flop" : "fav"} filled={!flop} size={18} /></span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** The way to the Jahreswand: the year's latest covers in a row on a black strip. */
function WallEntry({ reads, today, count, onOpen }: { reads: ReturnType<typeof useStore>["items"]; today: string; count: number; onOpen: () => void }) {
  const year = today.slice(0, 4);
  const latest = reads.filter((i) => i.ui.read_on && i.ui.read_on.slice(0, 4) === year && i.ui.read_on <= today)
    .sort((a, b) => (a.ui.read_on ?? "").localeCompare(b.ui.read_on ?? "")).slice(-12);
  const favs = reads.filter((i) => i.ui.read_on?.slice(0, 4) === year && i.ui.read_on <= today && i.ui.mark === "fav").length;
  return (
    <button type="button" className="jw-entry" onClick={onOpen} aria-label={`Jahreswand ${year} öffnen: ${hefte(count)}`}>
      <span className="row"><h2>{year} <span>{count}</span></h2><span className="go">WAND ÖFFNEN ›</span></span>
      <span className="jw-mini" aria-hidden="true">
        {latest.map((i, k) => <Cover key={i.issue.id} issue={i.issue} showNumber={false} publisherMark={false} eventMark={false} style={{ ["--r" as string]: `${(k % 3) - 1}deg` }} />)}
      </span>
      <span className="d sub">{count === 1 ? "HEFT" : "HEFTE"} AN DER WAND{favs ? ` · ${favs} ${favs === 1 ? "FAVORIT" : "FAVORITEN"} GROSS` : ""}</span>
    </button>
  );
}

/** How the last twelve weeks split between DC and Marvel, as one bar. */
function Verlage({ reads, from, today }: { reads: ReturnType<typeof useStore>["items"]; from: string; today: string }) {
  const n = { dc: 0, marvel: 0, other: 0 };
  for (const i of reads) if (i.ui.read_on && i.ui.read_on >= from && i.ui.read_on <= today) n[verlagOf(i.series)]++;
  const total = n.dc + n.marvel + n.other;
  if (total === 0) return null;
  const pct = (x: number) => Math.round((x / total) * 100);
  const parts = (["dc", "marvel", "other"] as const).filter((v) => n[v] > 0);
  const label = { dc: "DC", marvel: "Marvel", other: "Andere" };
  return (
    <section aria-labelledby="bz-verlage">
      <h2 id="bz-verlage" className="bz-h">DC und Marvel</h2>
      <div className="bz-split" role="img" aria-label={parts.map((v) => `${label[v]}: ${hefte(n[v])}, ${pct(n[v])} Prozent`).join(", ")}>
        {parts.map((v) => <i key={v} className={v} style={{ flexGrow: n[v] }} />)}
      </div>
      <div className="bz-splitkey d">
        {parts.map((v) => <span key={v}><b>{label[v].toUpperCase()} {pct(n[v])} %</b> · {n[v]}</span>)}
      </div>
    </section>
  );
}
