import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
for (const width of [360, 768, 1366])
  test("Studio " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    const fits = async () =>
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    await page.goto("/");
    await page.locator("main:not([inert]) textarea").waitFor();
    await fits();
    await expect(page.getByText("Find companies")).toHaveCount(0);
    await page.locator(".assets a").first().click();
    await page.locator("main:not([inert]) input[type=file]").setInputFiles({
      name: "resume.txt",
      mimeType: "text/plain",
      buffer: Buffer.from(
        "I built a search application using document retrieval and indexing.",
      ),
    });
    await expect(page.getByLabel("Résumé text")).toHaveValue(/retrieval/);
    await fits();
    await page.goto("/?page=Import");
    await page
      .locator("main:not([inert]) textarea")
      .fill("Company Name,HR Email,City\nFiction,hiring@fiction.example,Noida");
    await page.getByText("Preview table").click();
    await expect(page.getByText(/1 new company/)).toBeVisible({
      timeout: 30000,
    });
    await fits();
  });
test("Origin guard", async ({ request }) => {
  expect(
    (
      await request.post("/api/state", {
        headers: { origin: "https://bad.example" },
        data: {},
      })
    ).status(),
  ).toBe(403);
  expect((await request.post("/api/inngest")).status()).toBe(403);
});
test("Map a team spreadsheet, resolve a duplicate mapping and correct a row", async ({
  page,
}) => {
  await page.goto("/?page=Import");
  await page
    .locator("main:not([inert]) input[type=file]")
    .setInputFiles({
      name: "team.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        readFileSync("public/team-example.csv", "utf8")
          .replaceAll("Atlas Labs", "Fixture Team")
          .replaceAll("atlas.example", "fixture-team.example"),
      ),
    });
  await expect(page.getByText(/30 contacts · 0 duplicates/)).toBeVisible({
    timeout: 30000,
  });
  await page.getByLabel("Map website", { exact: true }).selectOption("email");
  await expect(page.getByText(/only once/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Confirm import" }),
  ).toBeDisabled();
  await page.getByLabel("Map website", { exact: true }).selectOption("website");
  await page.getByRole("button", { name: "Edit row 2", exact: true }).click();
  await page.getByLabel("Recipient name", { exact: true }).fill("Raj Test");
  await page.getByText("Apply changes").click();
  await expect(
    page.getByText(/Raj Test · Recruiter · raj.mehta@fixture-team.example/),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Confirm import" }),
  ).toBeEnabled();
});

test("mobile navigation, persisted theme and reduced-motion art", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 360, height: 820 });
  await page.goto("/");
  await expect(
    page.locator(".sl-clay[data-static=true] .sl-fallback"),
  ).toBeVisible();
  await expect(page.locator(".heroGrid canvas")).toHaveCount(0);
  await page.getByRole("button", { name: "Dark mode" }).click();
  await page.getByRole("button", { name: "Menu" }).click();
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Contacts" })
    .click();
  await expect(page.locator("html")).toHaveAttribute("data-tone", "dark");
  await expect(
    page.getByRole("heading", { name: "Contacts", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Light mode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-tone", "light");
});

test("animated actions preserve navigation, keyboard focus and disabled behavior", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 850 });
  await page.goto("/?page=Import");
  const preview = page.getByRole("button", { name: "Preview table" });
  await expect(preview).toBeDisabled();
  await page
    .getByLabel("Paste contacts")
    .fill("company,email\nButton test,testing@button.example");
  await preview.focus();
  await expect(preview.locator(".vaultArrow")).toBeVisible();
  await expect
    .poll(() =>
      preview
        .locator(".vaultArrow")
        .evaluate((el) => getComputedStyle(el).transform),
    )
    .not.toBe("none");
  await preview.press("Enter");
  await expect(
    page.getByRole("button", { name: "Confirm import" }),
  ).toBeVisible({ timeout: 30000 });
});
