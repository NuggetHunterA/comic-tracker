import { expect, test } from "@playwright/test";
import { day, fakeSupabase, ISSUES, pile } from "./fake-supabase";

// Favourites and flops: a read issue offers both marks, both optional; a mark
// shows on the cover, in the Bilanz and on the Jahreswand.

const shot = async (page: import("@playwright/test").Page, name: string) => {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${process.env.SHOTS}/${name}-${test.info().project.name}.png` });
};
const read = (id: number, on: string, mark: "fav" | "flop" | null = null) => ({ ...pile(id), status: "read", read_on: on, mark });

test("mark a read issue as favourite, take it off, mark it a flop", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`${e.message}\n${e.stack}`));
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()));

  await fakeSupabase(page, {
    user_issues: [read(101, day(-2), "fav"), read(102, day(-1)), pile(103), ...ISSUES.filter((i) => i.series_id !== 1).map((i) => pile(i.id))],
  });
  await page.goto("/#stapel/heft/102");
  const detail = page.getByLabel("Stapel im Detail");
  const marks = detail.getByRole("group", { name: "Markieren, wenn du magst" });
  const fav = marks.getByRole("button", { name: "Favorit" });
  const flop = marks.getByRole("button", { name: "Flop" });
  // Nothing is asked for: both start unpressed.
  await expect(fav).toHaveAttribute("aria-pressed", "false");
  await expect(flop).toHaveAttribute("aria-pressed", "false");

  await fav.click();
  await expect(fav).toHaveAttribute("aria-pressed", "true");
  await expect(detail.locator(".stamp.grade.fav")).toHaveText("FAVORIT");
  await shot(page, "detail-fav");

  // A second tap takes it off again; Flop replaces a favourite.
  await fav.click();
  await expect(fav).toHaveAttribute("aria-pressed", "false");
  await expect(detail.locator(".stamp.grade")).toHaveCount(0);
  await shot(page, "detail-none");
  await flop.click();
  await expect(flop).toHaveAttribute("aria-pressed", "true");
  await expect(detail.locator(".stamp.grade.flop")).toHaveText("FLOP");
  await shot(page, "detail-flop");

  // The Bilanz lists the favourite and the flop, and asks for no grades.
  await page.goto("/#stapel");
  await page.getByRole("group", { name: "Ansicht" }).getByRole("button", { name: "Bilanz" }).click();
  await expect(page.getByRole("region", { name: "Favoriten" }).getByRole("button", { name: /Absolute Batman #1/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Flops" }).getByRole("button", { name: /Absolute Batman #2/ })).toBeVisible();
  await expect(page.getByText(/Note/)).toHaveCount(0);
  if (process.env.SHOTS) {
    await page.getByRole("region", { name: "Favoriten" }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${process.env.SHOTS}/bilanz-${test.info().project.name}.png`, fullPage: true });
    await page.goto(`/#stapel/jahr/${day(-2).slice(0, 4)}`);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${process.env.SHOTS}/wand-${test.info().project.name}.png`, fullPage: true });
  }
  expect(problems).toEqual([]);
});
