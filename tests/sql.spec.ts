import { test, expect } from "@playwright/test";
test("Postgres chunks, revision conflict and durable preparation", async ({
  request,
  browser,
}) => {
  test.setTimeout(120000);
  const get = async () => (await request.get("/api/state")).json();
  let state = await get();
  test.skip(!state.demo, "Disposable demo database only");
  const post = async (op: string, body: object = {}) =>
    request.post("/api/state", {
      headers: { origin: "http://127.0.0.1:3000" },
      data: { op, rev: state.rev, ...body },
    });
  await post("delete");
  state = await get();
  const id = "fake-import";
  const chunk = (part: number) =>
    post("chunk", {
      id,
      part,
      rows: Array.from({ length: 100 }, (_, i) => ({
        row: String(i + part * 100 + 2),
        company: "Synthetic " + part + " " + i,
        website: "site" + part + i + ".example",
        hr_email: "hr@site" + part + i + ".example",
        tech_email:
          part === 1 && i === 5 ? "bad" : "eng@site" + part + i + ".example",
        tech_title: "CTO",
      })),
    });
  await Promise.all([chunk(0), chunk(0), chunk(2)]);
  expect((await post("finish", { id, part: 5 })).ok()).toBe(false);
  await Promise.all([chunk(1), chunk(3), chunk(4)]);
  const results = await Promise.all([
    post("finish", { id, part: 5 }),
    post("finish", { id, part: 5 }),
  ]);
  expect(results.filter((r) => r.ok())).toHaveLength(1);
  state = await get();
  expect(state.data.firms.length).toBe(510);
  const company = state.data.firms.at(-1);
  expect(
    (
      await post("evidence", { id: company.id, v: { website: company.host } })
    ).ok(),
  ).toBe(true);
  state = await get();
  const laptop = await browser.newPage();
  await laptop.goto("/");
  await Promise.all([
    post("run", { ids: [company.id], v: { mode: "prepare" } }),
    post("run", { ids: [company.id], v: { mode: "prepare" } }),
  ]);
  await laptop.close();
  await expect
    .poll(
      async () => {
        state = await get();
        return state.jobs[0]?.status;
      },
      { timeout: 30000 },
    )
    .toBe("done");
  expect(state.jobs).toHaveLength(1);
  const [hr, tech] = state.data.firms.at(-1).people;
  expect(hr.draft.source.id).toBe(tech.draft.source.id);
  expect(hr.draft.body).not.toBe(tech.draft.body);
  const phone = await browser.newPage({
    viewport: { width: 360, height: 820 },
  });
  await phone.goto("/?page=Review&id=" + hr.id);
  await expect(phone.locator("#Subject")).toHaveValue(hr.draft.subject);
  await phone.locator("main:not([inert]) #Subject").fill("Phone edit");
  await expect(phone.locator(".toast")).toContainText("Saved", {
    timeout: 15000,
  });
  await phone.close();
  expect((await get()).data.firms.at(-1).people[0].draft.subject).toBe(
    "Phone edit",
  );
  state = await get();
  await post("delete");
});
