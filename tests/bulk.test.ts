import Papa from "papaparse";
import type { Row } from "../lib/core";
import { readFileSync } from "node:fs";
import { it, expect, vi } from "vitest";
import { sql } from "drizzle-orm";
import { gmail, indexResume, retrieve } from "../lib/resume";
vi.mock("../lib/auth", () => ({ allowed: async () => true }));
vi.mock("next/server", () => ({ after: () => {} }));
it("ranks matching resume passages ahead of unrelated text", () => {
  const lines = indexResume(
    "Mobile design work with user research. ".repeat(18) +
      "I implemented a document retrieval API with semantic search for manuals.",
    "Candidate",
  );
  expect(retrieve(lines, "search retrieval")[0].text).toContain(
    "retrieval API",
  );
});
it("writes independent drafts from one resume and prepares Gmail without sending", async () => {
  process.loadEnvFile(".env.local");
  if (
    !/^postgres(ql)?:\/\/[^/]*@127\.0\.0\.1:/.test(
      process.env.DATABASE_URL || "",
    )
  )
    throw Error("Only run against local Postgres");
  const testId = "bulk-test-" + crypto.randomUUID();
  vi.stubEnv("OWNER_CLERK_USER_ID", testId);
  vi.stubEnv("OPENROUTER_API_KEY", "test");
  vi.stubEnv("OPENROUTER_MODEL", "test/model:free");
  const { db, read, owner } = await import("../lib/db");
  expect(owner).toBe(testId);
  const { POST } = await import("../app/api/state/route");
  const { run } = await import("../lib/jobs");
  const post = async (op: string, extra: object) => {
    const body = JSON.stringify({ op, rev: (await read()).rev, ...extra });
    const res = await POST(
      new Request("http://localhost/api/state", {
        method: "POST",
        body,
        headers: {
          "content-length": String(Buffer.byteLength(body)),
          "content-type": "application/json",
          origin: "http://localhost",
        },
      }),
    );
    expect(res.status, await res.text()).toBe(200);
  };
  const quote =
    "I implemented a document retrieval API with semantic search for manuals.";
  const provider = vi.fn(async (url: string, options: RequestInit) => {
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(String(options.body)).not.toMatch(/@sample|secret note/);
    const json = {
      resumeId: "R1",
      quote,
      subject: "Search & indexing",
      body:
        quote +
        " I would love to bring this experience to your team. Would you consider an early-career engineer?",
    };
    return Response.json({
      choices: [{ message: { content: JSON.stringify(json) } }],
    });
  });
  vi.stubGlobal("fetch", provider);
  try {
    await post("resumeFile", { v: { name: "Test User" }, resume: quote });
    await post("chunk", {
      id: "one",
      part: 0,
      rows: [
        {
          company: "Sample",
          hr_name: "Sam",
          hr_email: "hr+jobs@sample.example",
          tech_name: "Ari",
          tech_email: "dev@sample.example",
          notes: "secret note",
        },
      ],
    });
    await post("finish", { id: "one", part: 1 });
    const ids = (await read()).data.firms[0].people.map((p) => p.id);
    await post("bulk", { ids, v: { brief: "Ask about search engineering" } });
    const jobs = (await read()).jobs;
    expect(jobs).toHaveLength(2);
    await Promise.all([...jobs, jobs[0]].map((j) => run(j.id)));
    const state = await read();
    expect(provider).toHaveBeenCalledTimes(2);
    expect(state.jobs.map((j) => j.status)).toEqual(["done", "done"]);
    const [p, q] = state.data.firms[0].people;
    expect(p.draft?.body).toContain("Dear Sam,");
    expect(q.draft?.body).toContain("Dear Ari,");
    const v = { body: p.draft!.body, subject: p.draft!.subject };
    await post("approve", { id: p.id, v });
    const person = (await read()).data.firms[0].people[0];
    const u = new URL(gmail(person));
    expect(u.host).toBe("mail.google.com");
    expect(u.searchParams.get("to")).toBe(p.email);
    expect(u.searchParams.get("body")).toBe(v.body);
    expect(person.events).toHaveLength(0);
    await post("save", { id: p.id, v: { ...v, subject: "Another subject" } });
    expect(gmail((await read()).data.firms[0].people[0])).toBe("");
    const rows = Papa.parse<Row>(
      readFileSync("public/team-example.csv", "utf8"),
      { header: true, skipEmptyLines: true },
    ).data;
    await post("chunk", { id: "thirty", part: 0, rows });
    await post("finish", { id: "thirty", part: 1 });
    const atlas = (await read()).data.firms.find(
      (c) => c.name === "Atlas Labs",
    )!;
    expect(atlas.people).toHaveLength(30);
    const people = atlas.people.map((p) => p.id);
    await post("editContact", {
      id: people[0],
      v: {
        company: atlas.id,
        email: atlas.people[0].email,
        name: "Raj Test",
        title: "Recruiter",
        role: "Software Engineer",
        kind: "full-time",
      },
    });
    for (const style of ["audience", "company"]) {
      if (style === "company")
        await post("resumeFile", { v: { name: "Test User" }, resume: quote });
      provider.mockClear();
      await post("bulk", {
        ids: people,
        v: { style, brief: "Ask about search software" },
      });
      const pending = (await read()).jobs.filter((j) => j.status === "pending");
      expect(pending.length).toBe(style === "audience" ? 2 : 1);
      await Promise.all([...pending, pending[0]].map((j) => run(j.id)));
      expect(provider.mock.calls).toHaveLength(pending.length);
      expect(JSON.stringify(provider.mock.calls)).not.toMatch(
        /raj\.mehta|anjali\.rao|Raj Test|Anjali Rao/,
      );
      const contacts = (await read()).data.firms.find(
        (c) => c.id === atlas.id,
      )!.people;
      expect(
        contacts.every((p) =>
          p.draft?.body.startsWith("Dear " + p.name.split(" ")[0] + ","),
        ),
      ).toBe(true);
      expect(contacts[0].draft?.body).toContain("Dear Raj,");
      expect(contacts[1].draft?.body).toContain("Dear Anjali,");
      const sibling = contacts[1].draft!.body;
      await post("save", {
        id: people[0],
        v: { body: "Changed only one", subject: "Modified" },
      });
      expect(
        (await read()).data.firms.find((c) => c.id === atlas.id)!.people[1]
          .draft?.body,
      ).toBe(sibling);
    }
  } finally {
    for (const table of [
      "jobs",
      "usage",
      "workspace",
      "chunks",
      "resume_vectors",
    ])
      await db.execute(
        sql`delete from ${sql.identifier(table)} where owner=${testId}`,
      );
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
}, 30000);
