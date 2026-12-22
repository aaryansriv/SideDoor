import { it, expect, vi } from "vitest";
import { sql } from "drizzle-orm";
vi.mock("../lib/auth", () => ({ allowed: async () => true }));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("../lib/runtime", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/runtime")>()),
  local: true,
}));
vi.mock("../lib/vault", () => ({
  validSetup: (code: string) => code === "test-code",
  finishSetup: () => {},
  clearRouterKey: () => {},
  issueSetup: () => {},
  sealKey: (key: string) => "sealed-" + key.slice(-1),
  getRouterKey: (sealed: string) =>
    "sk-or-" + "x".repeat(18) + sealed.slice(-1),
}));
it("requires admin proof, persists agents without exposing keys, pins jobs and retries with the chosen agent", async () => {
  process.loadEnvFile(".env.local");
  if (
    !/^postgres(ql)?:\/\/[^/]*@127\.0\.0\.1:/.test(
      process.env.DATABASE_URL || "",
    )
  )
    throw Error("Local DB only");
  const testId = "agents-" + crypto.randomUUID();
  vi.stubEnv("OWNER_CLERK_USER_ID", testId);
  vi.stubEnv("OPENROUTER_API_KEY", "");
  const { read, db, owner } = await import("../lib/db");
  expect(owner).toBe(testId);
  const { POST } = await import("../app/api/state/route");
  const { run } = await import("../lib/jobs");
  const post = async (
    op: string,
    v: Record<string, string> = {},
    id = "",
    extra: object = {},
    status = 200,
  ) => {
    const body = JSON.stringify({
      op,
      id,
      rev: (await read()).rev,
      v,
      ...extra,
    });
    const r = await POST(
      new Request("http://localhost/api/state", {
        method: "POST",
        headers: {
          host: "localhost",
          origin: "http://localhost",
          "content-type": "application/json",
          "content-length": String(Buffer.byteLength(body)),
        },
        body,
      }),
    );
    expect(r.status, await r.text()).toBe(status);
  };
  const password = "Correct Test Credential",
    model = "example/model:free",
    first = "sk-or-" + "x".repeat(18) + "a",
    second = first.slice(0, -1) + "b";
  const quote =
    "I built a document retrieval system for searching support manuals.";
  const used: string[] = [];
  vi.stubGlobal("fetch", async (url: string, opts: RequestInit) => {
    if (url.endsWith("/key")) return Response.json({ data: {} });
    if (url.endsWith("/endpoints/zdr"))
      return Response.json({
        data: [
          {
            model_id: model,
            pricing: { prompt: "0", completion: "0" },
            supported_parameters: ["structured_outputs", "response_format"],
          },
        ],
      });
    const body = JSON.parse(String(opts.body));
    expect(body.provider.zdr).toBe(true);
    const input = JSON.parse(body.messages[1].content);
    expect(input.excerpts[0].text).toBe(quote);
    expect(input.company).toBe("Sample");
    expect(input.brief).toBe("Ask about retrieval");
    expect(input.recipientRole).toBe("Recruiter");
    expect(JSON.stringify(input)).not.toMatch(/Alice|alice@|private note/);
    used.push((opts.headers as Record<string, string>).Authorization);
    if (used.length === 1)
      return Response.json(
        { error: { message: "private upstream message" } },
        { status: 429, headers: { "Retry-After": "15" } },
      );
    return Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              subject: "Document retrieval",
              body:
                quote +
                " Is your team considering early-career engineers for search roles?",
              quote,
              resumeId: "R1",
            }),
          },
        },
      ],
    });
  });
  try {
    await post("adminPassword", { code: "bad", next: password }, "", {}, 400);
    await post("adminPassword", { code: "test-code", next: password });
    const a = { name: "First", model, token: first, password };
    await post("saveAgent", { ...a, password: "incorrect" }, "", {}, 400);
    await post("saveAgent", { ...a, model: "bad/model:free" }, "", {}, 400);
    await post("saveAgent", a);
    const one = (await read()).selected!;
    await post("saveAgent", { ...a, name: "Second", token: second });
    const two = (await read()).selected!;
    expect(two.id).not.toBe(one.id);
    expect(JSON.stringify(await read())).not.toMatch(
      /sk-or-|sealed-|Correct Test|password_hash/,
    );
    await post("switchAgent", {}, one.id);
    await post("resumeFile", { name: "Tester" }, "", { resume: quote });
    await post("chunk", {}, "batch", {
      rows: [
        {
          company: "Sample",
          hr_name: "Alice",
          hr_email: "alice@sample.example",
          notes: "private note",
        },
      ],
    });
    await post("finish", {}, "batch", { part: 1 });
    const person = (await read()).data.firms[0].people[0];
    await post("bulk", { brief: "Ask about retrieval" }, "", {
      ids: [person.id],
    });
    await post("switchAgent", {}, two.id);
    const job = (await read()).jobs[0];
    await post("removeAgent", { password, revision: "1" }, one.id, {}, 400);
    await run(job.id);
    expect((await read()).jobs[0].reason).toMatch(/429.*Retry after/);
    await post("resume", { agentId: one.id }, job.id);
    await run(job.id);
    expect(used).toHaveLength(1);
    expect((await read()).usage.n).toBe(1);
    await post("resume", {}, job.id);
    await run(job.id);
    const done = await read();
    expect(used).toEqual(["Bearer " + first, "Bearer " + second]);
    expect(done.data.firms[0].people[0].draft?.agent).toBe("Second");
    await post("delete", { password: "bad" }, "", {}, 400);
    await post(
      "saveAgent",
      { password, revision: "1", model, name: "Renamed" },
      one.id,
    );
    await post(
      "removeAgent",
      { password: "bad", revision: "2" },
      one.id,
      {},
      400,
    );
    await post("removeAgent", { password, revision: "2" }, one.id);
    expect((await read()).agents).toHaveLength(1);
  } finally {
    for (const table of [
      "mail_agents",
      "agent_admin",
      "jobs",
      "workspace",
      "usage",
      "chunks",
      "resume_vectors",
    ])
      await db.execute(
        sql`delete from ${sql.identifier(table)} where owner=${testId}`,
      );
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  }
}, 30000);
