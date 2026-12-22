import {
  jobPeople,
  eligible,
  greeting,
  styleOf,
  audienceLabels,
} from "./groups";
import {
  instructions,
  letter,
  retrieve,
  validated,
  type Passage,
} from "./resume";
import { credentials, pinned } from "./agents";
import { BusyProvider, completion } from "./router";
import { Inngest } from "inngest";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { lock, db, owner, local, demo, Problem, type Job } from "./db";
import {
  safe,
  domain,
  uid,
  now,
  concrete,
  fit,
  audience,
  key,
  fresh,
  last,
  type Data,
  type Firm,
  type Person,
} from "./core";
import { localDraft } from "./demo";
import { output, prompt, verify } from "./writer";
const e = process.env;
export const client = new Inngest({ id: "sidedoor" });
async function provider(job: Job, search: boolean, input: object) {
  const account =
    !search && local
      ? await lock(async (d, tx) => {
          const ref = job.payload.agentId ? job.payload : await pinned(tx, d);
          return credentials(tx, ref.agentId!, ref.agentRevision);
        })
      : undefined;
  const token = search
    ? e.TAVILY_API_KEY
    : account?.token || e.OPENROUTER_API_KEY;
  const model = account?.model || e.OPENROUTER_MODEL,
    free = e.FREE_ONLY !== "false",
    cost = search ? (free ? 0 : 0.008) : 0;
  if (!token || (!search && !model?.endsWith(":free")))
    throw new Problem(
      search
        ? "Add Tavily credentials or paste a company source in Companies"
        : "Connect OpenRouter in Profile",
    );
  const id = uid();
  await lock(async (_, tx) => {
    const {
      rows: [r],
    } = await tx.execute(
      sql`select count(*) n, sum(amount) total,count(*) filter(where provider='search') searches from usage where owner=${owner} and day=current_date`,
    );
    if (
      !(
        Number(r.n) < Number(e.DAILY_REQUESTS || 20) &&
        Number(r.total) + cost <= Number(e.DAILY_USD || 0)
      ) ||
      (free &&
        search &&
        !(Number(r.searches) < Number(e.TAVILY_FREE_REQUESTS || 0)))
    )
      throw new Problem("Daily budget reached");
    const active = await tx.execute(
      sql`update jobs set payload=jsonb_set(payload,'{charged}','true'::jsonb) where owner=${owner} and id=${job.id} and status='running' and attempt=${job.attempt}`,
    );
    if (!active.rowCount) throw new Problem("Cancelled");
    await tx.execute(
      sql`insert into usage(owner,id,provider,amount) values(${owner},${id},${search ? "search" : "model"},${cost})`,
    );
  });
  if (search) {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        search_depth: "basic",
        max_results: 5,
        include_raw_content: "text",
        include_answer: false,
        ...input,
      }),
    });
    if (!res.ok) throw new Problem("Search provider error " + res.status);
    return (await res.json()).results;
  }
  try {
    return await completion(token, {
      model,
      provider: {
        require_parameters: true,
        data_collection: "deny",
        zdr: true,
        allow_fallbacks: false,
      },
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "emails",
          strict: true,
          schema: z.toJSONSchema(job.payload.mode === "bulk" ? letter : output),
        },
      },
      messages: [
        {
          role: "system",
          content: job.payload.mode === "bulk" ? instructions : prompt,
        },
        { role: "user", content: JSON.stringify(input) },
      ],
    });
  } catch (err) {
    if (
      err instanceof BusyProvider &&
      local &&
      job.payload.agentId &&
      job.payload.agentId !== "env"
    ) {
      await db.execute(
        sql`update mail_agents set retry_after=greatest(retry_after, now()+${err.seconds}*interval '1 second') where owner=${owner} and id=${job.payload.agentId} and revision=${job.payload.agentRevision}`,
      );
    }
    throw err;
  }
}
type Hit = {
  url: string;
  raw_content: string;
  title: string;
  published_date?: string;
};
async function search(j: Job, q: string, host?: string): Promise<Hit[]> {
  const hits: Hit[] = demo
    ? [
        {
          url: "https://" + (host || "example.org") + "/product",
          title: "Demo source",
          raw_content:
            "Our document retrieval toolkit adds search ranking to customer support workspaces and helps teams find matching articles.",
        },
      ]
    : await provider(j, true, {
        query: q,
        ...(host ? { include_domains: [host] } : {}),
      });
  return hits
    .filter(
      (h) => safe(h.url) && (!host || domain(h.url) === host) && h.raw_content,
    )
    .slice(0, 5);
}
export async function prepare(d: Data, c: Firm, j: Job) {
  const mode = j.payload.mode;
  if (d.blocked.includes(c.id)) throw new Problem("Suppressed");
  if (!c.confirmed) {
    const hits = await search(j, c.name + " " + c.city + " official website");
    c.issue =
      "Confirm website · " +
      [...new Set(hits.map((h) => domain(h.url)))].join(" or ");
    return;
  }
  if (mode === "lookup") {
    for (const h of await search(
      j,
      c.name + " careers recruitment email",
      c.host,
    )) {
      if (!/careers|jobs|contact/i.test(new URL(h.url).pathname)) continue;
      c.url = h.url;
      const email = h.raw_content.match(
        /\b(?:careers|jobs|recruitment|talent)@[\w.-]+\.\w+/i,
      )?.[0];
      if (email && domain(email.split("@")[1]) === c.host) {
        c.lookup = email;
        return;
      }
    }
    return;
  }
  if (!fresh(c.source) || mode === "refresh") {
    const best = (
      await search(
        j,
        c.name + " product workflow documentation case study",
        c.host,
      )
    )
      .flatMap((h) =>
        h.raw_content
          .split(/\n+/)
          .filter((t) => concrete(t) && t.length <= 700 && !/@|https?:/.test(t))
          .map((text) => ({
            id: uid(),
            text,
            url: h.url,
            title: h.title,
            date: now(),
            published: h.published_date,
          })),
      )
      .sort((a, b) => b.text.length - a.text.length)[0];
    if (!best) throw new Problem("Paste a specific first-party passage");
    c.source = best;
    for (const p of c.people)
      if (p.draft) {
        p.history.push(p.draft);
        delete p.draft;
      }
  }
  const groups = new Map<string, typeof c.people>();
  for (const p of c.people) {
    if (last(p) || p.draft || fit(d, c, p).reason) continue;
    const k = JSON.stringify([p.role, p.kind]);
    groups.set(k, [...(groups.get(k) || []), p]);
  }
  if (!groups.size && c.people.length && !c.people.some((p) => p.draft))
    throw new Problem(
      fit(d, c, c.people[0]).reason || "No eligible recipients",
    );
  for (const people of groups.values()) {
    if (demo) {
      for (const p of people) p.draft = localDraft(d, c, p);
      continue;
    }
    const p = people[0],
      proof = fit(d, c, p).proof!,
      source = c.source!;
    const audiences = [...new Set(people.map(audience))];
    const input = {
      audiences,
      company: c.name,
      role: p.role,
      opportunity: p.kind === "either" ? "full-time" : p.kind,
      source: { id: "S1", text: source.text },
      proof: { id: "P1", text: proof.line },
      sharedTasks: fit(d, c, p).tasks,
      tone: "plain",
    };
    if (/@|https?:|\+?\d[\d -]{8,}/.test(JSON.stringify(input)))
      throw new Problem("Redact contact details");
    const validate = (raw: unknown) =>
      verify(raw, audiences, { ...source, id: "S1" }, { ...proof, id: "P1" });
    const raw = await provider(j, false, input);
    let variants;
    try {
      variants = validate(raw);
    } catch (err) {
      if (err instanceof Error && err.message === "Needs evidence")
        throw new Problem("Add a stronger company passage or proof");
      try {
        variants = validate(
          await provider(j, false, {
            ...input,
            repair:
              "Return a new version with exact quotes, task overlap, approved numbers, all audiences, 55–100 words and one question.",
          }),
        );
      } catch (err) {
        if (err instanceof Problem) throw err;
        throw new Problem("Validation failed twice · review source and proof");
      }
    }
    for (const a of people) {
      const v = variants.find((v) => v.audience === audience(a))!;
      if (v.status === "draft")
        a.draft = {
          subject: v.subject,
          body:
            "Hello " +
            c.name +
            " team,\n\n" +
            v.paragraphs.join("\n\n") +
            "\n\n" +
            d.profile.sign,
          source,
          proof,
          connection: v.connection,
        };
    }
  }
}

async function draftGroup(d: Data, c: Firm, j: Job) {
  const ids = new Set(jobPeople(j.payload));
  const people = c.people.filter((p) => ids.has(p.id));
  const compatible = (data: Data, firm: Firm, person: Person) =>
    eligible(data, { c: firm, p: person }) &&
    data.profile.version === j.payload.version;
  if (
    !people.length ||
    people.length !== ids.size ||
    people.some((p) => !compatible(d, c, p))
  )
    throw new Problem("Contact or résumé changed");
  const p = people[0];
  const { rows } = await db.execute(
    sql`select excerpt,weights from resume_vectors where owner=${owner} and version=${d.profile.version} order by ordinal`,
  );
  const brief = j.payload.brief || "";
  const style = styleOf(j.payload.style);
  const recipientRole =
    style === "company"
      ? "Mixed audiences. Use a shared company-level message."
      : people.length > 1 && audience(p) !== "unknown"
        ? audienceLabels[audience(p)]
        : p.title;
  const excerpts = retrieve(
    rows as Passage[],
    [brief, p.role, recipientRole, c.name, c.source?.text].join(" "),
  );
  if (!excerpts.length) throw new Problem("Upload a readable résumé");
  const input = {
    brief,
    company: c.name === "Company unspecified" ? undefined : c.name,
    recipientRole,
    target: p.role,
    opportunity: p.kind,
    excerpts,
    companyExcerpt: c.source?.text,
  };
  if (/@|https?:|\+?\d[\d -]{8,}/i.test(JSON.stringify(input)))
    throw new Problem("Remove contact details from the brief or source");
  const raw = await provider(j, false, input);
  let v;
  try {
    v = validated(raw, excerpts);
  } catch {
    throw new Problem(
      "The model returned an unsupported claim or invalid format. Retry.",
    );
  }
  const template = {
    agent: j.payload.agentName,
    model: j.payload.agentModel,
    subject: v.subject.trim(),
    source: {
      id: d.profile.version,
      url: "",
      text: v.quote,
      title: "Résumé",
      date: now(),
    },
    proof: {
      version: d.profile.version,
      id: v.resumeId,
      line: v.quote,
      quote: v.quote,
      role: p.role,
      tags: "",
      numbers: false,
      disabled: false,
    },
    connection: brief,
  };
  const body = v.body.trim();
  await lock(async (data, tx) => {
    const firm = data.firms.find((f) => f.id === c.id);
    const current = firm?.people.filter((a) => ids.has(a.id));
    if (
      !firm ||
      !current ||
      firm.name !== c.name ||
      current.length !== people.length ||
      current.some(
        (a, i) =>
          !compatible(data, firm, a) ||
          a.id !== people[i].id ||
          a.email !== people[i].email ||
          a.title !== people[i].title ||
          a.role !== people[i].role ||
          a.kind !== people[i].kind,
      )
    )
      throw new Problem("Data changed. Review the contacts.");
    const result = await tx.execute(
      sql`update jobs set status='done' where owner=${owner} and id=${j.id} and status='running' and attempt=${j.attempt}`,
    );
    if (result.rowCount)
      for (const person of current)
        person.draft = {
          ...template,
          body: greeting(person.name) + "\n\n" + body + "\n\n" + d.profile.sign,
        };
  });
}
export async function run(id: string) {
  const {
    rows: [row],
  } = await db.execute(
    sql`update jobs set status='running',attempt=attempt+1,lease=now()+interval '5 minutes',reason=null where owner=${owner} and id=${id} and (status='pending' or (status='running' and lease<now())) returning *`,
  );
  if (!row) return;
  const j = row as Job;
  try {
    const d = await lock(async (d) => d),
      c = d.firms.find((c) => c.id === j.payload.company),
      before = JSON.stringify([c, d.cards, d.profile, d.blocked]);
    if (j.payload.mode === "bulk" && c) {
      await draftGroup(d, c, j);
      return;
    }
    const q = j.payload.q,
      hits = q ? await search(j, q) : [];
    let failure = "";
    if (c)
      try {
        await prepare(d, c, j);
      } catch (error) {
        failure =
          error instanceof Problem
            ? error.message
            : "Check provider result and usage before retry";
      }
    await lock(async (data, tx) => {
      const done = await tx.execute(
        sql`update jobs set status=${failure ? "blocked" : "done"},reason=${failure || null} where owner=${owner} and id=${id} and status='running' and attempt=${j.attempt}`,
      );
      if (!done.rowCount) return;
      if (c) {
        const i = data.firms.findIndex((f) => f.id === c.id);
        if (
          JSON.stringify([
            data.firms[i],
            data.cards,
            data.profile,
            data.blocked,
          ]) !== before
        )
          throw new Problem("Data changed · retry");
        data.firms[i] = c;
      }
      if (q)
        for (const h of hits) {
          const host = domain(h.url);
          if (
            data.excluded.some(
              (x) => host.includes(x) || key(h.title).includes(x),
            ) ||
            data.hits.some((x) => x.host === host) ||
            data.firms.some((x) => x.host === host)
          )
            continue;
          const text = h.raw_content.split(/\n/).find(concrete);
          if (text)
            data.hits.push({ host, q, url: h.url, text: text.slice(0, 400) });
        }
    });
  } catch (err) {
    const reason =
      err instanceof Problem
        ? err.message
        : "Check provider result and usage before retry";
    await db.execute(
      sql`update jobs set status='blocked',reason=${reason} where id=${id} and owner=${owner} and status='running' and attempt=${j.attempt}`,
    );
  }
}
export const worker = client.createFunction(
  {
    id: "process",
    concurrency: 2,
    retries: 3,
    triggers: [{ event: "work/requested" }],
  },
  async ({ event }) => {
    await run(z.uuid().parse(event.data.id));
    return { id: event.data.id };
  },
);
