import { expect, test, type Page } from "@playwright/test";
import { day, fakeSupabase, pile } from "./fake-supabase";

// The plan as a shelf: pull issues onto the table, put one back, let the app
// lay out the rest, look ahead week by week, and tick off the shopping note.

const shot = async (page: Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(1600);
  await page.screenshot({ path: `${process.env.SHOTS}/${name}-${test.info().project.name}.png`, fullPage: true });
};

const S = (id: number, name: string, publisher: string) => ({ id, name, year_began: 2024, publisher, volume: 1, status: "Ongoing" });
const SERIES = [
  S(1, "Detective Comics", "DC Comics"), S(2, "Batman", "DC Comics"), S(3, "Nightwing", "DC Comics"), S(4, "Superman", "DC Comics"),
  S(5, "Absolute Batman", "DC Comics"), S(6, "Ultimate Spider-Man", "Marvel"), S(7, "Ultimate X-Men", "Marvel"), S(8, "Green Lantern", "DC Comics"),
];
const I = (series_id: number, n: number, store: string) => ({ id: series_id * 10000 + n, series_id, number: String(n), sort_number: n, store_date: store, cover_url: null, is_annual: false });
const run = (sid: number, from: number, to: number, store: string) => Array.from({ length: to - from + 1 }, (_, k) => I(sid, from + k, store));
const ISSUES = [
  ...run(1, 1089, 1094, day(-40)), ...run(2, 155, 160, day(-40)), ...run(3, 117, 123, day(-40)), ...run(4, 29, 31, day(-40)),
  I(5, 14, day(-60)), I(5, 15, day(-45)), I(5, 16, day(-12)),
  I(6, 22, day(-60)), I(6, 23, day(-25)), I(7, 19, day(-20)), I(8, 27, day(-2)),
];
const bought = (id: number) => ({ ...pile(id), bought_on: day(-3) });
const sub = (id: number, format: string) => ({ ...pile(id), format });
const READ = new Set([20155, 40029, 30117]);
const USER = [
  ...ISSUES.filter((i) => i.series_id <= 4 || i.series_id === 7)
    .map((i) => (READ.has(i.id) ? { ...bought(i.id), status: "read", read_on: day(-1) } : bought(i.id))),
  sub(50014, "infinite"), sub(50015, "infinite"), sub(50016, "infinite"),
  sub(60022, "webtoon"), sub(60023, "webtoon"), pile(80027),
];

const EVENTS = [
  { id: 1, name: "DC K.O.", short: "K.O.", color: "gelb", manual_order: true, created_at: day(-30) },
  { id: 2, name: "Hush 2", short: "Hush", color: "papier", manual_order: true, created_at: day(-10) },
];
const EVENT_ISSUES = [
  ...[40029, 20155, 30117, 40030, 20156, 30118, 40031].map((issue_id, position) => ({ event_id: 1, issue_id, position })),
  ...[20159, 20160].map((issue_id, position) => ({ event_id: 2, issue_id, position })),
];

test.beforeEach(async ({ page }) => {
  await fakeSupabase(page, {
    series: SERIES,
    issues: ISSUES,
    user_issues: USER,
    followed_series: SERIES.map((s) => ({ series_id: s.id, default_format: "print", paused: false, created_at: day(-200) })),
    events: EVENTS,
    event_issues: EVENT_ISSUES,
    archive_suggestions: [],
  });
});

test("pull issues from the shelf, put one back, let the app lay out the rest", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`${e.message}\n${e.stack}`));
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));

  await page.goto("/");
  const desk = page.getByRole("region", { name: "Heute Abend lesen" });
  await expect(page.getByText("Zieh dir bis zu 3 Hefte aus dem Regal.", { exact: false })).toBeVisible();
  await expect(page.getByRole("heading", { name: "DC-Regal" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Marvel-Regal" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Hush 2 anfangen, 2 Hefte" })).toBeVisible();
  await shot(page, "regal-leer");

  // A tap pulls the front issue; the next one moves up to the front.
  await page.getByRole("button", { name: "Detective Comics #1089 aus dem Regal nehmen" }).click();
  await expect(desk.getByRole("button", { name: "Detective Comics #1089 öffnen" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Detective Comics #1090 aus dem Regal nehmen" })).toBeVisible();
  await expect(page.getByText("1 von 3 Heften auf dem Tisch.")).toBeVisible();

  // The X puts it back.
  await desk.getByRole("button", { name: "Detective Comics #1089 zurück ins Regal" }).click();
  await expect(desk.getByRole("button", { name: /öffnen$/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Detective Comics #1089 aus dem Regal nehmen" })).toBeVisible();

  // "Leg mir was hin" fills the table from the reading list.
  await page.getByRole("button", { name: "Leg mir was hin" }).click();
  await expect(desk.getByRole("button", { name: /öffnen$/ })).toHaveCount(3);
  await expect(page.getByText("Der Tisch ist voll.", { exact: false })).toBeVisible();
  await shot(page, "regal-voll");

  // The table stays after a reload.
  await page.reload();
  await expect(desk.getByRole("button", { name: /öffnen$/ })).toHaveCount(3);

  // A print issue not bought yet asks first.
  await page.getByRole("button", { name: /zurück ins Regal/ }).first().click();
  await page.getByRole("button", { name: "Green Lantern #27, noch nicht gekauft" }).click();
  await expect(page.getByRole("group", { name: "Gekauft?" })).toContainText("Green Lantern #27 schon gekauft?");
  await page.getByRole("button", { name: "Noch nicht", exact: true }).click();

  // Wochen: the evenings ahead.
  await page.getByRole("button", { name: "Wochen", exact: true }).click();
  await expect(page.locator(".weeks .day.today")).toHaveCount(1);
  await shot(page, "wochen");

  // Name plates open all issues of the series.
  await page.getByRole("button", { name: "Regal", exact: true }).click();
  await page.getByRole("link", { name: "Nightwing: alle Hefte" }).click();
  await expect(page).toHaveURL(/#serien\/serie\/3\/alle$/);
  expect(problems).toEqual([]);
});

test("Liste: Reihenfolge, Einkauf, Bilanz", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`${e.message}\n${e.stack}`));

  await page.goto("/#stapel");
  const nav = page.getByRole("navigation", { name: "Hauptnavigation" });
  await expect(nav.getByRole("link", { name: /Liste/ })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Liste" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Lesereihenfolge" })).toBeVisible();
  await shot(page, "liste-reihenfolge");

  await page.getByRole("button", { name: /^Einkauf/ }).click();
  await expect(page.getByRole("button", { name: "Green Lantern #27 gekauft" })).toBeVisible();
  await shot(page, "liste-einkauf");

  await page.getByRole("button", { name: "Bilanz" }).click();
  await expect(page.getByText(/GELESEN/).first()).toBeVisible();
  expect(problems).toEqual([]);
});
