import {
  groupRecipients,
  jobPeople,
  eligible,
  styleOf,
} from "../../../lib/groups";
import { address, companyKey } from "../../../lib/core";
import type { Job } from "../../../lib/db";
import { indexResume } from "../../../lib/resume";
import { manage, pinned, authorize } from "../../../lib/agents";
import { compatibleModels } from "../../../lib/router";
import { finishSetup, clearRouterKey } from "../../../lib/vault";
import { after } from "next/server";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { createHash } from "node:crypto";
import { allowed } from "../../../lib/auth";
import { read, owner, lock, local, demo, Problem } from "../../../lib/db";
import { client, run } from "../../../lib/jobs";
import {
  uid,
  now,
  domain,
  key,
  safe,
  ingest,
  fit,
  last,
  reminder,
  type Firm,
} from "../../../lib/core";
const respond = (x: unknown, status = 200) =>
  Response.json(x, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
export async function GET() {
  return (await allowed()) ? respond(await read()) : respond(null, 403);
}
const str = z.string().trim().max(2000);
const schema = z.object({
  resume: z.string().max(60000).optional(),
  op: str,
  rev: z.int(),
  id: str.default(""),
  v: z.record(z.string().max(50), z.string().max(6000)).default({}),
  rows: z
    .array(z.record(z.string().max(50), str))
    .max(100)
    .default([]),
  ids: z.array(str).max(2000).default([]),
  part: z.int().min(0).max(2000).default(0),
});
function check(ok: unknown, msg = "Check the required fields"): asserts ok {
  if (!ok) throw new Problem(msg);
}
function reset(c: Firm) {
  for (const p of c.people)
    if (p.draft && !last(p)) {
      p.history.push(p.draft);
      delete p.draft;
    }
}
export async function POST(req: Request) {
  if (
    !(await allowed()) ||
    req.headers.get("origin") !==
      (demo || local
        ? "http://" + req.headers.get("host")
        : new URL(req.url).origin) ||
    !req.headers.get("content-type")?.startsWith("application/json")
  )
    return respond(null, 403);
  if (!(+String(req.headers.get("content-length") || Infinity) < 524288))
    return respond(null, 413);
  try {
    const { op, id, resume, rev, v, rows, ids, part } = schema.parse(
      await req.json(),
    );
    if (op === "models" && local)
      return respond({ models: await compatibleModels() });
    const queue: string[] = [];
    const result = await lock(async (d, tx) => {
      if (
        [
          "saveAgent",
          "removeAgent",
          "checkAgent",
          "switchAgent",
          "setupCode",
          "adminPassword",
        ].includes(op)
      )
        return manage(tx, d, op, id, v);
      const c = d.firms.find(
          (f) => f.id === id || f.people.some((p) => p.id === id),
        ),
        p = c?.people.find((a) => a.id === id);

      if (op === "resumeFile") {
        check(
          resume &&
            v.name?.trim() &&
            v.name.length <= 100 &&
            !/[\r\n]/.test(v.name),
          "Enter your name and résumé text",
        );
        const index = indexResume(resume, v.name.trim());
        check(index.length, "Add more readable résumé text");
        const version = uid();
        await tx.execute(sql`delete from resume_vectors where owner=${owner}`);
        await tx.execute(
          sql`insert into resume_vectors(owner,version,ordinal,excerpt,weights) select ${owner},${version},ordinality,item->>'excerpt',item->'weights' from jsonb_array_elements(${JSON.stringify(index)}::jsonb) with ordinality parts(item,ordinality)`,
        );
        d.profile = {
          ...d.profile,
          name: v.name.trim(),
          sign: v.name.trim(),
          version,
          resumeName: v.filename || "Pasted résumé",
          segments: String(index.length),
        };
        for (const firm of d.firms) reset(firm);
        await tx.execute(
          sql`update jobs set status='cancelled' where owner=${owner} and payload->>'mode'='bulk' and status not in ('done','cancelled')`,
        );
        return;
      }

      if (["bulk", "editContact", "editFirm"].includes(op)) {
        const unfinished = await tx.execute(
          sql`select id,status,payload from jobs where owner=${owner} and payload->>'mode'='bulk' and status not in ('cancelled','done')`,
        );
        const tasks = unfinished.rows as {
          id: string;
          status: string;
          payload: Job["payload"];
        }[];
        const active = tasks.filter((j) => j.status !== "blocked");
        const pending = new Set(active.flatMap((j) => jobPeople(j.payload)));
        const cancelBlocked = async (affected: Set<string>) => {
          for (const job of tasks)
            if (
              job.status === "blocked" &&
              jobPeople(job.payload).some((x) => affected.has(x))
            )
              await tx.execute(
                sql`update jobs set status='cancelled' where owner=${owner} and id=${job.id} and status='blocked'`,
              );
        };
        if (op === "editFirm") {
          check(
            c && !c.people.some((p) => pending.has(p.id) || p.draft || last(p)),
            "Company has queued or historical mail. Edit only unsent contacts.",
          );
          const name = str.min(1).parse(v.name),
            city = str.parse(v.city),
            host = domain(v.website || "");
          check(!v.website || host, "Enter a valid website or leave it blank");
          check(
            !d.firms.some(
              (f) =>
                f !== c &&
                (companyKey(f.name) === companyKey(name) ||
                  (host && f.host === host)),
            ),
            "This company already exists. Move the contact to it instead.",
          );
          await cancelBlocked(new Set(c.people.map((p) => p.id)));
          if (c.host !== host || c.name !== name) {
            delete c.source;
            delete c.lookup;
            delete c.url;
            delete c.issue;
            c.confirmed = false;
          }
          Object.assign(c, { name, city, host });
          return;
        }
        if (op === "editContact") {
          check(
            c && p && eligible(d, { c, p }) && !pending.has(p.id),
            "Only unqueued contacts without drafts can be edited",
          );
          const dest = d.firms.find((f) => f.id === v.company);
          check(
            dest && !d.blocked.includes(dest.id),
            "Select an available company",
          );
          const clean = z
            .object({
              name: str,
              email: str,
              title: str.min(1),
              role: str.min(1),
              kind: z.enum(["full-time", "internship", "either"]),
            })
            .parse(v);
          check(
            address(clean.email) && !d.blocked.includes(key(clean.email)),
            "Enter one valid, unsuppressed email",
          );
          check(
            !d.firms.some((f) =>
              f.people.some(
                (a) => a !== p && key(a.email) === key(clean.email),
              ),
            ),
            "This email already belongs to another contact",
          );
          check(
            !/[\r\n@<>]/.test(clean.name),
            "Enter a name or leave it blank",
          );
          await cancelBlocked(new Set([p.id]));
          Object.assign(p, clean);
          if (dest !== c) {
            c.people = c.people.filter((x) => x !== p);
            dest.people.push(p);
          }
          return;
        }
        check(
          d.profile.segments && v.brief?.trim() && v.brief.length <= 1500,
          "Save your résumé and add instructions first",
        );
        check(!demo, "Switch to the personal workspace for OpenRouter");
        const agent = await pinned(tx, d, v.agentId);
        const wanted = new Set(ids),
          style = styleOf(v.style);
        const selected = d.firms
          .flatMap((c) => c.people.map((p) => ({ c, p })))
          .filter(
            (row) =>
              wanted.has(row.p.id) &&
              eligible(d, row) &&
              !pending.has(row.p.id),
          );
        check(
          selected.length && selected.length === wanted.size,
          "Selection changed. Refresh before generating.",
        );
        const groups = groupRecipients(selected, style);
        const usage = await tx.execute(
          sql`select count(*)::int n from usage where owner=${owner} and day=current_date`,
        );
        const remaining =
          Number(process.env.DAILY_REQUESTS || 20) -
          Number(usage.rows[0].n) -
          active.filter((j) => !j.payload.charged).length;
        check(
          groups.length <= remaining,
          "Selection exceeds today’s request budget. Select fewer groups.",
        );
        await cancelBlocked(wanted);
        const batch = uid();
        const records = groups.map((group) => {
          const jid = uid();
          const payload = {
            mode: "bulk",
            ...agent,
            company: group[0].c.id,
            people: group.map(({ p }) => p.id),
            style,
            version: d.profile.version,
            brief: v.brief,
          };
          queue.push(jid);
          return { id: jid, work: "bulk/" + batch + "/" + jid, payload };
        });
        await tx.execute(
          sql`insert into jobs(id,owner,work,payload) select id,${owner},work,payload from jsonb_to_recordset(${JSON.stringify(records)}::jsonb) as t(id uuid,work text,payload jsonb)`,
        );
        d.profile.brief = v.brief;
        d.profile.batch = batch;
        d.profile.style = style;
        return;
      }
      if (op === "chunk") {
        if (d.imports.includes(id)) return { part };
        check(
          rows.length && id && rows.every((r) => Object.keys(r).length <= 55),
        );
        await tx.execute(
          sql`insert into chunks values(${owner},${id},${part},${JSON.stringify(rows)}) on conflict do nothing`,
        );
        return { part };
      }
      if (op === "finish" || op === "manual") {
        if (d.imports.includes(id)) return;
        const chunks = await tx.execute(
          sql`select * from chunks where owner=${owner} and batch=${id} order by part`,
        );
        const data =
          op === "manual" ? rows : chunks.rows.flatMap((r) => r.rows);
        check(
          op === "manual" ||
            (chunks.rows.length === part &&
              chunks.rows.every((r, i) => r.part === i)),
          "Missing chunks",
        );
        check(data.length && data.length <= 2000);
        const stats = ingest(
          d,
          data as Record<string, string>[],
          id,
          v.confirm === "yes",
        );
        d.imports.push(id);
        await tx.execute(
          sql`delete from chunks where owner=${owner} and batch=${id}`,
        );
        return stats;
      }
      if (op === "router") throw new Problem("Use Agents in Settings.");
      if (op === "profile") {
        check(v.name && v.sign && v.version);
        for (const k of ["portfolio", "github"])
          check(!v[k] || safe(v[k]), "Use HTTPS links");
        for (const c of d.firms)
          if (v.version !== d.profile.version || v.sign !== d.profile.sign)
            reset(c);
        delete v.routerModel;
        delete v.agentId;
        d.profile = { ...d.profile, ...v };
      }
      if (op === "proof") {
        check(
          d.profile.version && v.line && v.quote && v.tags,
          "Save profile and complete the proof",
        );
        d.cards.push({
          version: d.profile.version,
          id: uid(),
          quote: v.quote,
          line: v.line,
          tags: v.tags,
          role: v.role,
          numbers: v.numbers === "on",
          disabled: false,
        });
      }
      if (op === "disable") {
        const a = d.cards.find((a) => a.id === id);
        check(a);
        a.disabled = !a.disabled;
        for (const c of d.firms)
          if (c.people.some((p) => p.draft?.proof.id === id)) reset(c);
      }
      if (op === "block") {
        check(c);
        d.blocked.push(c.id);
        reset(c);
      }
      if (op === "remove") d.blocked = d.blocked.filter((x) => x !== id);
      if (op === "exclude") {
        check(id);
        d.excluded.push(key(id));
        d.hits = d.hits.filter((h) => !h.host.includes(key(id)));
      }
      if (op === "accept") {
        const h = d.hits.find((h) => h.host === id);
        check(h && v.company);
        ingest(d, [{ ...v, website: id, source_url: h.url }], "Discovery");
        d.hits = d.hits.filter((x) => x !== h);
      }
      if (op === "evidence") {
        check(c && domain(v.website), "Confirm the official domain");
        const host = domain(v.website);
        check(
          !d.firms.some((x) => x !== c && x.host === host),
          "Domain already in use",
        );
        if (v.text)
          check(
            safe(v.url) && domain(v.url) === host,
            "Use an HTTPS page on this domain",
          );
        reset(c);
        if (host !== c.host) {
          delete c.source;
          delete c.lookup;
          delete c.url;
        }
        c.confirmed = true;
        c.host = host;
        c.proof = v.proof;
        delete c.issue;
        if (v.text)
          c.source = {
            id: uid(),
            text: v.text,
            url: v.url,
            title: v.title || host,
            date: now(),
          };
      }
      if (op === "contact") {
        check(c && v.email);
        const stats = ingest(
          d,
          [
            {
              ...v,
              company: c.name,
              location: c.city,
              website: c.host,
              source_url: c.url || "",
            },
          ],
          "Manual",
        );
        check(stats.added, stats.errors[0] || "Duplicate contact");
      }
      if (op === "save" || op === "approve") {
        check(c && p && !last(p));
        const m = fit(d, c, p);
        if (p.draft?.source.title === "Résumé")
          check(
            p.draft.proof.version === d.profile.version &&
              !d.blocked.includes(c.id) &&
              !d.blocked.includes(key(p.email)),
          );
        else check(!m.reason, m.reason);
        check(!/[\r\n]/.test(v.subject) && v.subject.length < 200);
        if (op === "approve")
          check(
            v.subject.trim() &&
              v.body.trim() &&
              p.draft?.subject === v.subject &&
              p.draft.body === v.body,
            "Save changes first",
          );
        if (p.draft) p.history.push(p.draft);
        p.draft = {
          subject: v.subject,
          body: v.body,
          source: p.draft?.source || c.source!,
          proof: p.draft?.proof || m.proof,
          connection: p.draft?.connection || m.tasks.join(", "),
          agent: p.draft?.agent,
          model: p.draft?.model,
          approved: op === "approve",
        };
      }
      if (op === "event") {
        check(
          p &&
            c &&
            [
              "Skipped",
              "Sent",
              "Reply",
              "Referral",
              "Interview",
              "Rejected",
              "Bounce",
              "Do not contact",
              "Closed",
              "Handoff",
              "Reminded",
            ].includes(v.type),
        );
        if (["Sent", "Handoff"].includes(v.type))
          check(
            p.draft?.approved &&
              !d.blocked.includes(c.id) &&
              !d.blocked.includes(key(p.email)) &&
              (p.draft.source.title === "Résumé" || !fit(d, c, p).reason) &&
              !p.events.some((e) => e.type === "Sent"),
            "Approval required",
          );
        if (v.type === "Sent" || v.type === "Handoff")
          check(
            p.draft?.proof.version === d.profile.version &&
              !d.cards.find((a) => a.id === p.draft?.proof.id)?.disabled &&
              (p.draft.source.title === "Résumé" ||
                p.draft?.source.id === c.source?.id),
            "Review current evidence first",
          );
        const date = v.date ? new Date(v.date).toISOString() : now();
        p.events.push({ type: v.type, date });
        p.due = v.type === "Sent" ? reminder(date) : undefined;
        if (["Bounce", "Do not contact"].includes(v.type))
          d.blocked.push(key(p.email));
      }

      if (op === "run" || op === "discover") {
        for (const value of ids) {
          const f = d.firms.find((x) => x.id === value);
          if (op === "run") check(f);
          const payload =
            op === "run"
              ? { company: value, mode: v.mode }
              : { q: value, mode: "discover" };
          if (op === "discover" && !d.searches.includes(value))
            d.searches.push(value);
          const work = createHash("sha256")
            .update(
              JSON.stringify([
                payload,
                f && [f, d.profile.version, d.cards, "v1"],
                v.mode === "refresh" ? rev : 0,
              ]),
            )
            .digest("hex");
          const jid = uid();
          const r = await tx.execute(
            sql`insert into jobs(id,owner,work,payload) values(${jid},${owner},${work},${JSON.stringify(payload)}) on conflict do nothing`,
          );
          if (r.rowCount) queue.push(jid);
        }
      }
      if (op === "cancel" || op === "resume" || op === "pause") {
        const retry =
          op === "resume" &&
          (
            await tx.execute(
              sql`select 1 from jobs where owner=${owner} and id=${id} and payload->>'mode'='bulk'`,
            )
          ).rowCount
            ? await pinned(tx, d, v.agentId)
            : {};
        const r = await tx.execute(
          sql`update jobs set payload=(payload-'charged') || ${JSON.stringify(retry)}::jsonb,reason=null,status=${op === "cancel" ? "cancelled" : op === "pause" ? "paused" : "pending"} where owner=${owner} and id=${id} and status not in ('done','cancelled') and (status!='running' or lease<now() or ${op !== "resume"})`,
        );
        if (r.rowCount && op === "resume") queue.push(id);
      }
      if (op === "delete") {
        if (local) {
          await authorize(tx, v.password);
          await tx.execute(sql`delete from mail_agents where owner=${owner}`);
          await tx.execute(sql`delete from agent_admin where owner=${owner}`);
        }
        for (const table of ["resume_vectors", "jobs", "chunks", "workspace"])
          await tx.execute(
            sql`delete from ${sql.identifier(table)} where owner=${owner}`,
          );
      }
    }, rev);
    if (
      local &&
      (op === "delete" ||
        (result && "clearLegacy" in result && result.clearLegacy))
    )
      clearRouterKey();
    if (local && (op === "adminPassword" || op === "delete")) finishSetup();
    if (queue.length)
      after(async () => {
        if (demo || local) {
          for (const id of queue) await run(id);
        } else if (
          process.env.INNGEST_EVENT_KEY &&
          process.env.INNGEST_SIGNING_KEY
        )
          await client
            .send(queue.map((id) => ({ name: "work/requested", data: { id } })))
            .catch(() => {});
      });
    return respond(result || {});
  } catch (err) {
    return respond(
      {
        error:
          err instanceof Problem
            ? err.message
            : "Check request fields or database connection",
      },
      400,
    );
  }
}
