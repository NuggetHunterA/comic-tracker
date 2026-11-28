import type { Mark } from "../lib/types";

/** The two optional marks on a read issue, drawn in the same 2px stroke as the toner icons. */
export function MarkIcon({ mark, filled = false, size = 22 }: { mark: Mark; filled?: boolean; size?: number }) {
  return (
    <svg className="mk" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {mark === "fav"
        ? <path d="M12 20s-7.5-4.6-7.5-10.2A4.2 4.2 0 0 1 12 7.4a4.2 4.2 0 0 1 7.5 2.4C19.5 15.4 12 20 12 20z" fill={filled ? "currentColor" : "none"} />
        : <><path d="M3.5 4.5h3.5v9H3.5z" fill={filled ? "currentColor" : "none"} /><path d="M7 13.5l4.3 6.2a1.7 1.7 0 0 0 3-1.4L13.6 15h4.6a2 2 0 0 0 2-2.4l-1.3-6.5a2 2 0 0 0-2-1.6H7" /></>}
    </svg>
  );
}

export const MARK_LABEL: Record<Mark, string> = { fav: "Favorit", flop: "Flop" };
