// "Kopierer": pulling an issue from the shelf. The cover slides up out of its
// compartment, and on the table a light bar scans over the slot top to bottom,
// first leaving a grey photocopy, then the colour floods in. Putting an issue
// back wipes the copy off the table and the cover drops into its compartment.
//
// The shelf and the table re-render in between, so the moves are split: one
// half runs on the old element (a fixed clone), the other on the new element
// once React has drawn it. `expect` marks an issue id for the second half.
import { reducedMotion } from "./moments";

const pending = { print: new Set<number>(), face: new Set<number>() };

/** Marks an issue so its next table cover prints in, or its next shelf face drops in. */
export function expect(kind: "print" | "face", id: number) {
  pending[kind].add(id);
}

/** True once, for an issue marked with `expect`. */
export function take(kind: "print" | "face", id: number): boolean {
  return pending[kind].delete(id);
}

/** A fixed copy of an element, standing where it stands now. */
function clone(el: HTMLElement): HTMLElement {
  const r = el.getBoundingClientRect();
  const c = el.cloneNode(true) as HTMLElement;
  const cs = getComputedStyle(el);
  Object.assign(c.style, {
    position: "fixed",
    left: `${r.left}px`,
    top: `${r.top}px`,
    width: `${el.offsetWidth}px`,
    height: `${el.offsetHeight}px`,
    margin: "0",
    zIndex: "45",
    pointerEvents: "none",
    transform: cs.transform === "none" ? "" : cs.transform,
    transformOrigin: "50% 50%",
  });
  // The bounding box of a rotated element is larger than the element: centre the copy in it.
  c.style.left = `${r.left + (r.width - el.offsetWidth) / 2}px`;
  c.style.top = `${r.top + (r.height - el.offsetHeight) / 2}px`;
  document.body.appendChild(c);
  return c;
}

/** First half of a pull: the cover slides up out of the compartment. */
export function slideOut(cv: HTMLElement) {
  if (reducedMotion()) return;
  const c = clone(cv);
  const turn = c.style.transform || "none";
  const a = c.animate(
    [
      { transform: turn, clipPath: "inset(0 0 0 0)" },
      { transform: `${turn === "none" ? "" : turn} translateY(-30px)`, clipPath: "inset(0 0 100% 0)" },
    ],
    { duration: 360, easing: "cubic-bezier(0.5, 0, 0.75, 0)", fill: "forwards" },
  );
  a.onfinish = () => c.remove();
  a.oncancel = () => c.remove();
}

/** Second half of a pull: the table cover is copied in under a scanning light bar. */
export function printIn(cv: HTMLElement) {
  if (reducedMotion()) {
    cv.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
    return;
  }
  const grey = "grayscale(1) contrast(1.4) brightness(1.15)";
  cv.animate(
    [
      { clipPath: "inset(0 0 100% 0)", filter: grey },
      { clipPath: "inset(0 0 0% 0)", filter: grey, offset: 0.7 },
      { clipPath: "inset(0 0 0% 0)", filter: "grayscale(0) contrast(1) brightness(1)" },
    ],
    { duration: 1100, delay: 220, easing: "linear", fill: "backwards" },
  );
  const r = cv.getBoundingClientRect();
  const bar = document.createElement("span");
  bar.className = "scanbar";
  Object.assign(bar.style, { left: `${r.left - 5}px`, top: `${r.top}px`, width: `${r.width + 10}px` });
  document.body.appendChild(bar);
  const h = r.height;
  const a = bar.animate(
    [
      { transform: "translateY(-12px)", opacity: 0 },
      { opacity: 1, offset: 0.08 },
      { transform: `translateY(${h * 0.98}px)`, opacity: 1, offset: 0.68 },
      { transform: `translateY(${h}px)`, opacity: 0 },
    ],
    { duration: 1100, delay: 220, easing: "linear", fill: "both" },
  );
  a.onfinish = () => bar.remove();
  a.oncancel = () => bar.remove();
  // The tape goes on once the colour is in.
  const tape = cv.querySelector<HTMLElement>(".tape, .etape");
  tape?.animate([{ opacity: 0, transform: "rotate(4deg) scale(1.3)" }, { opacity: 1 }], { duration: 220, delay: 1240, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "backwards" });
}

/** First half of a put back: the copy goes grey and is wiped off the table. */
export function wipeOff(cv: HTMLElement) {
  if (reducedMotion()) return;
  const c = clone(cv);
  const a = c.animate(
    [
      { filter: "grayscale(0)", clipPath: "inset(0 0 0 0)" },
      { filter: "grayscale(1) contrast(1.4) brightness(1.15)", clipPath: "inset(0 0 0 0)", offset: 0.35 },
      { filter: "grayscale(1) contrast(1.4) brightness(1.15)", clipPath: "inset(100% 0 0 0)" },
    ],
    { duration: 520, easing: "cubic-bezier(0.5, 0, 0.75, 0)", fill: "forwards" },
  );
  a.onfinish = () => c.remove();
  a.oncancel = () => c.remove();
}

/** Second half of a put back: the cover drops into its compartment. */
export function dropIn(el: HTMLElement) {
  if (reducedMotion()) {
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
    return;
  }
  el.animate(
    [
      { translate: "0 -40px", clipPath: "inset(0 0 100% 0)" },
      { translate: "0 0", clipPath: "inset(0 0 0 0)" },
    ],
    { duration: 360, delay: 260, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "backwards" },
  );
}
