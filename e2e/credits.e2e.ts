import { expect, test } from "@playwright/test";
import { ISSUES, fakeSupabase } from "./fake-supabase";

// The detail names the writer and the main artist once Metron knows them.

const synced = new Date().toISOString();

test("detail shows writer and main artist", async ({ page }, info) => {
  await fakeSupabase(page, {
    issues: ISSUES.map((i) => ({ ...i, writer: "Scott Snyder", writer_synced_at: synced, artist: "Nick Dragotta", artist_synced_at: synced })),
  });
  await page.goto("/#stapel/heft/101");
  const facts = page.locator(".issue-detail .facts");
  await expect(facts.getByText("AUTOR")).toBeVisible();
  await expect(facts.getByText("Scott Snyder")).toBeVisible();
  await expect(facts.getByText("ZEICHNER")).toBeVisible();
  await expect(facts.getByText("Nick Dragotta")).toBeVisible();
  // Let the print-in animation finish before the picture.
  if (process.env.SHOT) await page.waitForTimeout(2500);
  if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/zeichner-${info.project.name}.png` });
});

test("detail leaves out the artist line while it is unknown", async ({ page }) => {
  await fakeSupabase(page, {
    issues: ISSUES.map((i) => ({ ...i, writer: "Scott Snyder", writer_synced_at: synced, artist: null, artist_synced_at: synced })),
  });
  await page.goto("/#stapel/heft/101");
  await expect(page.locator(".issue-detail .facts").getByText("Scott Snyder")).toBeVisible();
  await expect(page.locator(".issue-detail .facts").getByText("ZEICHNER")).toHaveCount(0);
});
