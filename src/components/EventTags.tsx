import { eventHex } from "../lib/events";
import type { EventMark } from "../lib/store";
import type { Issue } from "../lib/types";

/** "K.O. 6–7" in front of an evening that goes on with an event. */
export function EventTags({ issues, marks }: { issues: Issue[]; marks: Map<number, EventMark> }) {
  const runs = new Map<number, { m: EventMark; from: number; to: number }>();
  for (const i of issues) {
    const m = marks.get(i.id);
    if (!m) continue;
    const r = runs.get(m.event.id);
    if (r) r.to = m.part;
    else runs.set(m.event.id, { m, from: m.part, to: m.part });
  }
  return (
    <>
      {[...runs.values()].map(({ m, from, to }) => (
        <span key={m.event.id} className="btag" style={{ background: eventHex(m.event.color) }}>
          {m.event.short} {from === to ? from : `${from}–${to}`}/{m.total}
        </span>
      ))}
    </>
  );
}
