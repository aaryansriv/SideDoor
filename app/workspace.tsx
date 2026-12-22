"use client";
import LinkButton from "./link-button";
import { Masthead, Hero, Title, Footer } from "./frame";
import { readResume } from "./read-resume";
import { isLatex, latexText, sectionName } from "../lib/resume-text";
import { useState, useEffect, useRef } from "react";
import {
  Check,
  FileText,
  Users,
  Mail,
  Sparkles,
  Upload,
  Copy,
  X,
  Paperclip,
} from "lucide-react";
import type { State } from "../lib/db";
import { last, type Row, type Person } from "../lib/core";
import { gmail } from "../lib/resume";
import { Importer } from "./importer";
import { Directory } from "./directory";
import {
  eligible,
  groupRecipients,
  jobPeople,
  styles,
  styleOf,
} from "../lib/groups";
import { AgentPicker, Profile } from "./tools";
export type SendAction = (
  op: string,
  id?: string,
  v?: Row,
  extra?: object,
) => Promise<boolean>;
const url = (page: string, id = "") =>
  "?page=" + page + (id ? "&id=" + id : "");
const initialBrief =
  "Write a short, friendly email asking about entry-level software engineering opportunities. Highlight one relevant project from my résumé and end with a simple question.";
export default function Workspace({
  initial,
  route,
}: {
  initial: State;
  route: string;
}) {
  const [s, set] = useState(initial),
    [notice, msg] = useState(""),
    [picked, pick] = useState<Set<string>>(new Set()),
    [style, change] = useState(styleOf(initial.data.profile.style)),
    [brief, type] = useState(initial.data.profile.brief || initialBrief),
    [busy, wait] = useState(false),
    [hydrated, ready] = useState(false);
  const params = new URLSearchParams(route),
    page = params.get("page") || "Compose",
    id = params.get("id"),
    d = s.data;
  const list = d.firms.flatMap((c) => c.people.map((p) => ({ p, c })));
  const jobs = s.jobs.filter(
    (j) =>
      j.payload.mode === "bulk" && !["done", "cancelled"].includes(j.status),
  );
  const active = jobs.filter((j) => ["pending", "running"].includes(j.status)),
    running = active.length > 0;
  const pending = new Set(active.flatMap((j) => jobPeople(j.payload)));
  const drafts = list.filter(({ p }) => p.draft && !last(p)),
    sent = list.filter(({ p }) => p.events.some((e) => e.type === "Sent"));
  const available = list.filter(
    (row) => eligible(d, row) && !pending.has(row.p.id),
  );
  const selected = available.filter(({ p }) => picked.has(p.id));
  const groups = groupRecipients(selected, style);
  const current = drafts.find(({ p }) => p.id === id) || drafts[0];
  const cv = d.profile.resumeName,
    connected = s.health.OpenRouter;
  const remaining = Math.max(
    0,
    Number(s.cap) - s.usage.n - active.filter((j) => !j.payload.charged).length,
  );
  const rev = useRef(s.rev);
  async function refresh() {
    const r = await fetch("/api/state", { cache: "no-store" });
    if (!r.ok) throw Error();
    const a: State = await r.json();
    if (a.rev >= rev.current) {
      rev.current = a.rev;
      set(a);
    }
  }
  useEffect(() => {
    const batch = sessionStorage.getItem("sd-import");
    const plan = sessionStorage.getItem("sd-style");
    if (plan) change(styleOf(plan));
    if (batch && page === "Compose") {
      const fresh = initial.data.firms.flatMap((c) =>
        c.people.filter((p) => p.importId === batch).map((p) => p.id),
      );
      sessionStorage.setItem("sd-picks", JSON.stringify(fresh));
      sessionStorage.removeItem("sd-import");
      pick(new Set(fresh));
    } else {
      try {
        pick(new Set(JSON.parse(sessionStorage.getItem("sd-picks") || "[]")));
      } catch {
        pick(new Set());
      }
    }
    ready(true);
  }, [initial, page]);
  useEffect(() => {
    if (hydrated)
      sessionStorage.setItem("sd-picks", JSON.stringify([...picked]));
  }, [picked, hydrated]);
  useEffect(() => {
    if (!running) return;
    let stop = false,
      t: ReturnType<typeof setTimeout>,
      delay = 1200;
    const tick = async () => {
      if (!document.hidden)
        await refresh().catch(() =>
          msg("Offline · reconnect to check progress"),
        );
      if (!stop) t = setTimeout(tick, (delay = Math.min(9000, delay * 1.4)));
    };
    t = setTimeout(tick, delay);
    return () => {
      stop = true;
      clearTimeout(t);
    };
  }, [running]);
  const send: SendAction = async (op, id = "", v = {}, extra = {}) => {
    wait(true);
    msg("");
    try {
      const r = await fetch("/api/state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op, rev: rev.current, id, v, ...extra }),
      });
      const a = await r.json();
      if (!r.ok) {
        msg(a?.error || "Check your details and try again");
        return false;
      }
      if (op !== "chunk") {
        if (op === "delete") rev.current = 0;
        await refresh();
        msg(
          a?.message ||
            (a?.added !== undefined
              ? a.added +
                " contacts added · " +
                a.duplicates +
                " duplicates · " +
                a.errors.length +
                " issues"
              : op === "bulk"
                ? "Generating emails. Open Drafts to review."
                : "Saved"),
        );
      }
      return true;
    } catch {
      msg("Could not save. Check your connection and retry.");
      return false;
    } finally {
      wait(false);
    }
  };
  const tab =
    page === "Review"
      ? "Drafts"
      : page === "Tracker"
        ? "Sent"
        : page === "Profile"
          ? "Settings"
          : page === "Import"
            ? "Contacts"
            : page === "Resume"
              ? "Résumé"
              : "Compose";
  const total = selected.length;
  const tooMany = groups.length > remaining || total > 2000;
  const generate = async () => {
    if (
      await send(
        "bulk",
        "",
        { brief, style, agentId: s.selected?.id || "" },
        { ids: selected.map((x) => x.p.id) },
      )
    ) {
      sessionStorage.removeItem("sd-picks");
      window.location.assign(url("Review"));
    }
  };
  const disabled =
    busy || !total || tooMany || !brief.trim() || !cv || !connected;
  return (
    <div id="workspace" inert={!hydrated}>
      <Masthead tab={tab} drafts={drafts.length} connected={!!connected} />
      <main inert={!hydrated} className="wrap">
        {notice && (
          <button className="toast" onClick={() => msg("")} role="status">
            {notice}
            <X />
          </button>
        )}
        {jobs.length > 0 && (
          <details className="panel jobs" open={tab === "Drafts"}>
            <summary>
              {pending.size} emails in progress · {jobs.length - active.length}{" "}
              need attention
            </summary>
            {tab === "Drafts" && <AgentPicker s={s} send={send} busy={busy} />}
            {jobs.map((j) => (
              <div className="row" key={j.id}>
                {d.firms.find((f) => f.id === j.payload.company)?.name} ·{" "}
                {jobPeople(j.payload).length}{" "}
                {jobPeople(j.payload).length === 1 ? "recipient" : "recipients"}{" "}
                {j.payload.agentName && " · " + j.payload.agentName}
                <p>
                  {j.reason?.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/, (iso) =>
                    hydrated ? new Date(iso).toLocaleString() : iso,
                  ) || j.status}
                </p>
                {j.status === "blocked" && (
                  <LinkButton
                    disabled={busy || !s.selected || !remaining}
                    onClick={() =>
                      send("resume", j.id, { agentId: s.selected?.id || "" })
                    }
                  >
                    Retry with {s.selected?.name || "agent"}
                  </LinkButton>
                )}
                <button onClick={() => send("cancel", j.id)}>Cancel</button>
              </div>
            ))}
          </details>
        )}
        {tab === "Compose" ? (
          <>
            <Hero
              contacts={list.length}
              drafts={drafts.length}
              sent={sent.length}
            />
            <div className="studio">
              <section className="panel assets">
                <h2>Source files</h2>
                <a href={url("Resume")}>
                  <i>
                    <FileText />
                  </i>
                  <div>
                    <strong>{cv || "Upload résumé"}</strong>
                    <p>
                      {cv
                        ? d.profile.segments + " passages indexed"
                        : "PDF, LaTeX or TXT"}
                    </p>
                  </div>
                  {cv ? <Check /> : <Upload />}
                </a>
                <a href={url("Import")}>
                  <i>
                    <Users />
                  </i>
                  <div>
                    <strong>
                      {list.length
                        ? list.length + " contacts"
                        : "Import contacts"}
                    </strong>
                    <p>
                      {list.length
                        ? "Add more from CSV or Excel"
                        : "CSV, XLSX or paste a table"}
                    </p>
                  </div>
                  <Upload />
                </a>
                <AgentPicker s={s} send={send} busy={busy} />
              </section>
              <section className="panel prompt" id="instructions">
                <h2>
                  <Sparkles />
                  What should the emails say?
                </h2>
                <textarea
                  aria-label="Email instructions"
                  value={brief}
                  onChange={(e) => type(e.target.value)}
                  maxLength={1500}
                />
                <div className="mode">
                  <label>
                    Share a draft
                    <select
                      value={style}
                      onChange={(e) => {
                        const next = styleOf(e.target.value);
                        change(next);
                        sessionStorage.setItem("sd-style", next);
                      }}
                    >
                      {Object.entries(styles).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </label>
                  <p>
                    {style === "company"
                      ? "One message per company."
                      : style === "audience"
                        ? "Separate messages for HR, engineers and other audiences at each company."
                        : "A fresh message for each person."}{" "}
                    Different target roles and opportunities stay separate.
                  </p>
                </div>
                <div className="row">
                  <span>
                    {groups.length} of {remaining} available AI requests
                  </span>
                  <LinkButton
                    className="primary"
                    disabled={disabled}
                    onClick={generate}
                  >
                    Generate {total || ""} {total === 1 ? "email" : "emails"}
                  </LinkButton>
                </div>
              </section>
            </div>
            <Directory
              notice={notice}
              data={d}
              available={available}
              selected={selected}
              picked={picked}
              pick={pick}
              pending={pending}
              send={send}
              busy={busy}
              share={styles[style]}
              requests={groups.length}
              tooMany={tooMany}
              disabled={disabled}
              generate={generate}
              connected={connected}
            />
          </>
        ) : (
          <>
            <Title tab={tab} />
            {tab === "Contacts" && <Importer data={d} send={send} />}
            {tab === "Settings" && <Profile s={s} send={send} busy={busy} />}
            {tab === "Résumé" && <Resume data={d.profile} send={send} />}
            {tab === "Drafts" &&
              (current ? (
                <div className="review">
                  <section className="panel queue">
                    {drafts.map(({ p, c }) => (
                      <a
                        key={p.id}
                        className={current.p === p ? "active" : ""}
                        href={url("Review", p.id)}
                      >
                        <strong>{p.name || p.email}</strong>
                        <p>
                          {c.name} · {p.title}
                        </p>
                      </a>
                    ))}
                  </section>
                  <Editor
                    key={current.p.id}
                    p={current.p}
                    send={send}
                    colleague={current.c.people.some(
                      (p) =>
                        p !== current.p &&
                        p.events.some((e) => e.type === "Sent"),
                    )}
                  />
                </div>
              ) : (
                <div className="panel empty">
                  <Mail />
                  <h3>
                    {running ? "Writing your emails…" : "No drafts waiting"}
                  </h3>
                  <a href={url("Compose")}>Back to compose</a>
                </div>
              ))}
            {tab === "Sent" && (
              <section className="panel">
                {!sent.length && <p>No messages marked sent yet.</p>}
                {sent.map(({ c, p }) => (
                  <details key={p.id}>
                    <summary>
                      {p.email} · {c.name} · {last(p)}
                    </summary>
                    <p className="pre">{p.draft?.body}</p>
                    {[
                      "Reply",
                      "Referral",
                      "Interview",
                      "Rejected",
                      "Bounce",
                      "Do not contact",
                    ].map((type) => (
                      <button
                        key={type}
                        onClick={() => send("event", p.id, { type })}
                      >
                        {type}
                      </button>
                    ))}
                  </details>
                ))}
              </section>
            )}
          </>
        )}
      </main>
      <Footer />
    </div>
  );
}

function Resume({ data, send }: { data: Row; send: SendAction }) {
  const [text, set] = useState(""),
    [file, name] = useState(""),
    [note, msg] = useState(""),
    [sign, signature] = useState(data.sign || "");
  const [loading, busy] = useState(false);
  const headings = [
    ...new Set(text.split("\n").map(sectionName).filter(Boolean)),
  ];
  async function parse(f: File) {
    busy(true);
    name(f.name);
    msg("Reading on this device…");
    try {
      const { body, label, warning } = await readResume(f);
      if (!body)
        throw Error(
          "No selectable text found. Upload the .tex source or paste your résumé.",
        );
      if (body.length > 60000)
        throw Error(
          "This exceeds the 60,000 character limit. Shorten the source and try again.",
        );
      set(body);
      msg(
        label +
          " · " +
          (warning ||
            "Check the extracted text and remove any private details before saving."),
      );
    } catch (e) {
      name("");
      msg(
        e instanceof Error
          ? e.message
          : "Could not read the file. Try the .tex source.",
      );
    } finally {
      busy(false);
    }
  }
  return (
    <div className="studio resumeLayout">
      <section className="panel uploadPanel">
        <small>01 / Source document</small>
        {data.resumeName && <strong>Current résumé · {data.resumeName}</strong>}
        <h2>Upload a résumé</h2>
        <p>
          PDF, LaTeX (.tex) or plain text · up to 5 MiB. Only the relevant
          passages go to OpenRouter. The original file stays on your device.
        </p>
        <label className="resumePick">
          <Upload />
          <span className="primary">
            {loading ? "Reading file…" : "Choose file"}
          </span>
          <span>{file || "PDF, TEX, LATEX or TXT"}</span>
          <input
            type="file"
            className="dropfile"
            accept=".pdf,.tex,.latex,.txt"
            disabled={loading}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.currentTarget.value = "";
              if (file) void parse(file);
            }}
          />
        </label>
        <label>
          Your sign-off
          <input
            value={sign}
            placeholder="Your name"
            onChange={(e) => signature(e.target.value)}
          />
        </label>
        <p role="status">{note}</p>
      </section>
      <section className="panel uploadPanel">
        <small>02 / Review</small>
        <h2>Résumé text</h2>
        {text && (
          <div className="resumeCount">
            <strong>{text.trim().split(/\s+/).length} words</strong>{" "}
            {headings.map((h) => (
              <b key={h}>{h}</b>
            ))}
          </div>
        )}
        {isLatex(text) && (
          <button
            onClick={() => {
              try {
                const result = latexText(text);
                set(result.body);
                msg(result.warning || "LaTeX converted. Check the preview.");
              } catch {
                msg("Check your LaTeX syntax.");
              }
            }}
          >
            Convert LaTeX to text
          </button>
        )}
        <textarea
          disabled={loading}
          aria-label="Résumé text"
          value={text}
          maxLength={60000}
          placeholder="Or paste your résumé here"
          onChange={(e) => set(e.target.value)}
        />
        {data.resumeName && (
          <p>
            Replacing your résumé archives unsent drafts and cancels pending
            generation.
          </p>
        )}
        <LinkButton
          className="primary"
          disabled={loading || isLatex(text) || !text.trim() || !sign.trim()}
          onClick={async () => {
            if (
              await send(
                "resumeFile",
                "",
                { name: sign, filename: file },
                { resume: text },
              )
            )
              window.location.assign(url("Compose"));
          }}
        >
          Save résumé
        </LinkButton>
      </section>
    </div>
  );
}
function Editor({
  p,
  send,
  colleague,
}: {
  p: Person;
  send: SendAction;
  colleague: boolean;
}) {
  const a = p.draft!,
    [body, edit] = useState(a.body),
    [subject, title] = useState(a.subject),
    [note, msg] = useState("");
  const dirty = body !== a.body || subject !== a.subject;
  const save = () => send("save", p.id, { subject, body });
  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(() => void save(), 650);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject, body, dirty]);
  async function open() {
    const w = window.open("about:blank", "_blank");
    if (!w) {
      msg("Allow pop-ups or use the copy buttons.");
      return;
    }
    w.opener = null;
    if (!(await send("approve", p.id, { subject, body }))) {
      w.close();
      return;
    }
    const link = gmail({
      ...p,
      draft: { ...a, subject, body, approved: true },
    });
    if (!link) {
      w.close();
      msg("Check recipient and subject.");
      return;
    }
    w.location.replace(link);
    msg("Gmail opened. Mark sent after you send the email.");
  }
  async function copy(id: string) {
    const field = document.getElementById(id) as HTMLInputElement;
    field.select();
    try {
      await navigator.clipboard.writeText(field.value);
      msg("Copied");
    } catch {
      msg("Selection ready to copy manually.");
    }
  }
  return (
    <section className="panel editor">
      {colleague && (
        <p>A colleague at this company has already been contacted.</p>
      )}
      {["To", "Subject", "Body"].map((id, i) => (
        <label key={id}>
          {id}
          <div className="line">
            {i === 2 ? (
              <textarea
                id={id}
                value={body}
                onChange={(e) => edit(e.target.value)}
              />
            ) : (
              <input
                id={id}
                readOnly={!i}
                value={i ? subject : p.email}
                onChange={(e) => title(e.target.value)}
              />
            )}
            <button aria-label={"Copy " + id} onClick={() => copy(id)}>
              <Copy />
            </button>
          </div>
        </label>
      ))}
      <details>
        <summary>Résumé match</summary>
        {a.agent && (
          <p>
            {a.agent} · {a.model}
          </p>
        )}
        <p>{a.connection}</p>
        {a.proof.quote}
      </details>
      <p>
        <Paperclip /> Attach your résumé in Gmail if needed.
      </p>
      <p role="status">{dirty ? "Unsaved edits" : note}</p>
      <div className="row">
        <button onClick={() => send("event", p.id, { type: "Skipped" })}>
          Skip
        </button>
        {dirty && <LinkButton onClick={save}>Save</LinkButton>}
        {a.approved && !dirty && (
          <LinkButton onClick={() => send("event", p.id, { type: "Sent" })}>
            Mark sent
          </LinkButton>
        )}
        <LinkButton
          className="primary"
          disabled={dirty || !body.trim() || !subject.trim()}
          onClick={open}
        >
          Send via Gmail
        </LinkButton>
      </div>
    </section>
  );
}
