import { it, expect, vi, afterEach } from "vitest";
import { empty, ingest, mapHeader } from "../lib/core";
import { prepare } from "../lib/jobs";
vi.mock("../lib/db", () => ({
  owner: "test",
  local: false,
  demo: false,
  db: {},
  Problem: Error,
  lock: async (fn: (data: object, tx: object) => unknown) =>
    fn(
      {},
      { execute: async () => ({ rows: [{ n: 0, total: 0 }], rowCount: 1 }) },
    ),
}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("maps a real CSV layout into one OpenRouter request without sharing recruiter data", async () => {
  const d = empty();
  const line =
    "I built document retrieval tools that help support teams find answers in technical manuals.";
  const text =
    "Our document retrieval service finds relevant passages in manuals and groups related questions for support teams.";
  const values = [
    "Sample",
    "Noida",
    "Riya",
    "hr@sample.example",
    "Tech",
    "cto@sample.example",
    "https://sample.example/product",
    text,
    "private note",
  ];
  const row = Object.fromEntries(
    [
      "Company Name",
      "City",
      "HR",
      "HR Email ID",
      "CTO",
      "CTO Email",
      "Source URL",
      "Product Excerpt",
      "notes",
    ].map((h, i) => [mapHeader(h, values[i]), values[i]]),
  );
  expect(ingest(d, [row], "one", true).added).toBe(2);
  const company = d.firms[0];
  expect(company.people.map((p) => p.title)).toEqual(["Recruiter", "CTO"]);
  d.profile = { sign: "Test Owner", version: "v1" };
  d.cards = [
    {
      id: "proof",
      version: "v1",
      line,
      quote: line,
      tags: "document retrieval",
      role: "Software Engineer",
      numbers: false,
      disabled: false,
    },
  ];
  vi.stubEnv("OPENROUTER_API_KEY", "test-only");
  vi.stubEnv("OPENROUTER_MODEL", "test/model:free");
  const variants = ["engineering", "hr"].map((audience) => ({
    audience,
    status: "draft",
    proofId: "P1",
    sourceId: "S1",
    sourceQuote: text,
    subject: "Document retrieval",
    connection: "Shared work on document retrieval",
    paragraphs: [
      text,
      line +
        " I would like to help make technical content easier to find when answering a customer request.",
      audience === "hr"
        ? "Could you introduce me to the team responsible for this work?"
        : "Would your team consider an early-career engineer for this work?",
    ],
  }));
  const model = vi.fn(async (url: string, options: RequestInit) => {
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(String(options.body)).not.toMatch(
      /@sample|private note|Test Owner|Riya/,
    );
    return Response.json({
      choices: [{ message: { content: JSON.stringify({ variants }) } }],
    });
  });
  vi.stubGlobal("fetch", model);
  await prepare(d, company, {
    id: "test",
    status: "running",
    attempt: 1,
    reason: "",
    payload: { mode: "prepare" },
  });
  expect(model).toHaveBeenCalledOnce();
  expect(company.people[0].draft?.body).toContain("introduce");
  expect(company.people[1].draft?.body).toContain("early-career");
  expect(company.people[0].draft?.approved).toBeFalsy();
});
