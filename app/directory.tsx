import LinkButton from "./link-button";
import { useState, useEffect, useRef } from "react";
import {
  Building2,
  ChevronDown,
  ChevronRight,
  Download,
  FolderTree,
  Inbox,
  Pencil,
  Plus,
  Table2,
  X,
} from "lucide-react";
import {
  audience,
  csv,
  key,
  last,
  type Data,
  type Firm,
  type Person,
  type Row,
} from "../lib/core";
import { audienceLabels, greeting, type Recipient } from "../lib/groups";
import type { SendAction } from "./workspace";
import { download } from "./tools";

type Props = {
  data: Data;
  available: Recipient[];
  selected: Recipient[];
  picked: Set<string>;
  pick: (ids: Set<string>) => void;
  pending: Set<string>;
  send: SendAction;
  busy: boolean;
  share: string;
  requests: number;
  tooMany: boolean;
  disabled: boolean;
  generate: () => Promise<void>;
  connected: boolean;
  notice: string;
};
function Tick({
  label,
  ids,
  selected,
  change,
}: {
  label: string;
  ids: string[];
  selected: Set<string>;
  change: (ids: string[], checked: boolean) => void;
}) {
  const count = ids.filter((id) => selected.has(id)).length;
  return (
    <label className="tick">
      <input
        ref={(el) => {
          if (el) el.indeterminate = count > 0 && count < ids.length;
        }}
        type="checkbox"
        disabled={!ids.length}
        checked={!!count && count === ids.length}
        aria-label={label}
        onChange={(e) => change(ids, e.target.checked)}
      />
    </label>
  );
}
function Edit({
  c,
  p,
  send,
  close,
  data,
  busy,
  notice,
}: { c: Firm; p?: Person; close: () => void } & Pick<
  Props,
  "data" | "send" | "busy" | "notice"
>) {
  const ref = useRef<HTMLDialogElement>(null);
  const [attempt, set] = useState(false);
  useEffect(() => {
    const dlg = ref.current!;
    dlg.showModal();
    return () => dlg.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      aria-label={p ? "Edit contact" : "Edit company"}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          set(true);
          const v = Object.fromEntries(new FormData(e.currentTarget)) as Row;
          if (await send(p ? "editContact" : "editFirm", p?.id || c.id, v))
            close();
        }}
      >
        <div className="row">
          <h2>{p ? "Edit contact" : "Edit company"}</h2>
          <button type="button" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {p ? (
          <>
            <label>
              Company
              <select name="company" defaultValue={c.id}>
                {data.firms
                  .filter((x) => !data.blocked.includes(x.id))
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} {f.city && " · " + f.city}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Recipient name
              <input name="name" defaultValue={p.name} maxLength={160} />
            </label>
            <label>
              Email
              <input
                required
                type="email"
                name="email"
                defaultValue={p.email}
              />
            </label>
            <label>
              Recipient’s job title
              <input required name="title" defaultValue={p.title} />
            </label>
            <label>
              Job I want
              <input required name="role" defaultValue={p.role} />
            </label>
            <label>
              Opportunity
              <select name="kind" defaultValue={p.kind}>
                <option>full-time</option>
                <option>internship</option>
                <option>either</option>
              </select>
            </label>
          </>
        ) : (
          <>
            <p>
              These details apply to all {c.people.length} contacts at this
              company.
            </p>
            <label>
              Company name
              <input name="name" defaultValue={c.name} required />
            </label>
            <label>
              Website
              <input name="website" defaultValue={c.host} />
            </label>
            <label>
              City
              <input name="city" defaultValue={c.city} />
            </label>
          </>
        )}
        {attempt && notice && <p role="alert">{notice}</p>}
        <LinkButton className="primary" disabled={busy}>
          Save changes
        </LinkButton>
      </form>
    </dialog>
  );
}
export function Directory({
  data,
  available,
  selected,
  picked,
  pick,
  pending,
  send,
  busy,
  share,
  requests,
  tooMany,
  disabled,
  generate,
  connected,
  notice,
}: Props) {
  const [mode, view] = useState<"tree" | "table">("tree"),
    [filter, search] = useState(""),
    [team, department] = useState(""),
    [company, focus] = useState(""),
    [folded, fold] = useState(new Set<string>()),
    [editing, edit] = useState<{ c: Firm; p?: Person }>(),
    [status, show] = useState("available"),
    [limit, more] = useState(100);
  const ready = new Set(available.map((x) => x.p.id));
  const selectedIds = new Set(selected.map((x) => x.p.id));
  const everyone = data.firms.flatMap((c) => c.people.map((p) => ({ c, p })));
  const visible = everyone.filter(
    ({ p, c }) =>
      (status === "all" ||
        (status === "selected" ? selectedIds.has(p.id) : ready.has(p.id))) &&
      (!company || c.id === company) &&
      (!team || audience(p) === team) &&
      key(
        [c.name, c.city, p.email, p.title, p.name, p.role].join(" "),
      ).includes(key(filter)),
  );
  const grouped = new Map<Firm, Recipient[]>();
  for (const r of visible) {
    const rows = grouped.get(r.c);
    if (rows) rows.push(r);
    else grouped.set(r.c, [r]);
  }
  function choose(ids: string[], on: boolean) {
    const copy = new Set(picked);
    for (const id of ids)
      if (on) copy.add(id);
      else copy.delete(id);
    pick(copy);
  }
  const ids = (rows: Recipient[]) =>
    rows.map((r) => r.p.id).filter((id) => ready.has(id));
  const tick = (rows: Recipient[], label: string) => (
    <Tick
      label={label}
      ids={ids(rows)}
      selected={selectedIds}
      change={choose}
    />
  );
  const visibleIds = ids(visible);
  const companyCount = new Set(selected.map((x) => x.c.id)).size;
  const hidden =
    selected.length - visibleIds.filter((id) => selectedIds.has(id)).length;
  const editCompany = (c: Firm) =>
    !c.people.some((p) => p.draft || pending.has(p.id) || last(p)) && (
      <button
        className="iconBtn"
        aria-label={"Edit company " + c.name}
        onClick={() => edit({ c })}
      >
        <Pencil />
      </button>
    );
  function contact({ p, c }: Recipient) {
    return (
      <div className="member" key={p.id}>
        {tick([{ c, p }], "Select " + p.email)}
        <div className="who">
          <strong>{p.name || "Unnamed contact"}</strong>
          <p>{p.email}</p>
        </div>
        <div className="employer">
          {mode === "table" && <strong>{c.name}</strong>}
          <p>{p.title}</p>
        </div>
        <div className="target">
          {p.role}
          <p>{p.kind}</p>
        </div>
        {ready.has(p.id) ? (
          <>
            <span className="greeting">{greeting(p.name)}</span>
            <button
              className="iconBtn"
              aria-label={"Edit " + p.email}
              onClick={() => edit({ c, p })}
            >
              <Pencil />
            </button>
          </>
        ) : (
          <span className="badge">
            {last(p) ||
              (p.draft ? "Draft" : pending.has(p.id) ? "Queued" : "Suppressed")}
          </span>
        )}
      </div>
    );
  }
  function toggle(k: string) {
    const next = new Set(folded);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    fold(next);
  }
  const branch = (k: string, label: string, rows: Recipient[], firm?: Firm) => (
    <div className={firm ? "firmTitle" : "teamTitle"}>
      {tick(rows, "Select " + label + (firm ? "" : " at " + rows[0].c.name))}
      <button
        className="toggle"
        aria-expanded={!folded.has(k)}
        onClick={() => toggle(k)}
      >
        {folded.has(k) ? <ChevronRight /> : <ChevronDown />}
        {firm && (
          <i>
            <Building2 />
          </i>
        )}
        <strong>{label}</strong>
        <b>{rows.length}</b>
        {firm && (
          <span>{[firm.city, firm.host].filter(Boolean).join(" · ")}</span>
        )}
      </button>
      {firm && editCompany(firm)}
    </div>
  );
  return (
    <section className="panel directory" id="recipients">
      <div className="row dirHeader">
        <h2>
          Recipients <b>{available.length}</b>
        </h2>
        <div className="row">
          <a href="?page=Import" className="btn">
            <Plus />
            Import contacts
          </a>
          <div className="switch">
            <button aria-pressed={mode === "tree"} onClick={() => view("tree")}>
              <FolderTree />
              Tree
            </button>
            <button
              aria-pressed={mode === "table"}
              onClick={() => view("table")}
            >
              <Table2 />
              Table
            </button>
          </div>
        </div>
      </div>
      {everyone.length > 0 && (
        <>
          <div className="filters">
            <input
              type="search"
              aria-label="Search recipients"
              placeholder="Search contacts or roles"
              value={filter}
              onChange={(e) => search(e.target.value)}
            />
            <select
              aria-label="Company filter"
              value={company}
              onChange={(e) => focus(e.target.value)}
            >
              <option value="">All companies</option>
              {data.firms.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Audience filter"
              value={team}
              onChange={(e) => department(e.target.value)}
            >
              <option value="">All audiences</option>
              {Object.entries(audienceLabels).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <select
              aria-label="Contact status"
              value={status}
              onChange={(e) => show(e.target.value)}
            >
              <option value="available">Ready to draft</option>
              <option value="selected">Selected only</option>
              <option value="all">All contacts</option>
            </select>
          </div>
          <div className="selectBar">
            {tick(visible, "Select all matching contacts")}
            <span>Select all matching ({visibleIds.length})</span>
            <button onClick={() => pick(new Set())} disabled={!selected.length}>
              Clear selection
            </button>
            {mode === "tree" && (
              <button
                onClick={() =>
                  fold(
                    folded.size
                      ? new Set()
                      : new Set([...grouped.keys()].map((c) => c.id)),
                  )
                }
              >
                {folded.size ? "Expand all" : "Collapse all"}
              </button>
            )}
            <button
              aria-label="Export selected contacts"
              disabled={!selected.length}
              onClick={() =>
                download(
                  "contacts.csv",
                  csv([
                    [
                      "company",
                      "contact_name",
                      "contact_title",
                      "email",
                      "website",
                      "location",
                      "target_role",
                      "opportunity",
                    ],
                    ...selected.map(({ p, c }) => [
                      c.name,
                      p.name,
                      p.title,
                      p.email,
                      c.host,
                      c.city,
                      p.role,
                      p.kind,
                    ]),
                  ]),
                )
              }
            >
              <Download />
              CSV
            </button>
          </div>
        </>
      )}
      {!visible.length ? (
        <div className="empty">
          <i>
            <Inbox />
          </i>
          <h3>
            {everyone.length
              ? "No matching recipients"
              : "Your contacts will appear here"}
          </h3>
          <p>
            {everyone.length
              ? "Try another filter or view all contacts."
              : "Import a list, then choose companies or individual people."}
          </p>
        </div>
      ) : mode === "tree" ? (
        Array.from(grouped, ([c, rows]) => (
          <div key={c.id} className="companyBlock">
            {branch(c.id, c.name, rows, c)}
            {!folded.has(c.id) &&
              Object.entries(audienceLabels).map(([k, label]) => {
                const teamRows = rows.filter(({ p }) => audience(p) === k),
                  id = c.id + k;
                if (!teamRows.length) return null;
                return (
                  <div key={id} className="teamBlock">
                    {branch(id, label, teamRows)}
                    {!folded.has(id) && teamRows.slice(0, limit).map(contact)}
                    {!folded.has(id) && teamRows.length > limit && (
                      <button onClick={() => more(limit + 100)}>
                        Show more contacts
                      </button>
                    )}
                  </div>
                );
              })}
          </div>
        ))
      ) : (
        <>
          <div className="member columns">
            <span />
            Name & email<strong>Company & title</strong>
            <span>Target</span>
            <span>Greeting</span>
          </div>
          {visible.slice(0, limit).map(contact)}
          {visible.length > limit && (
            <button onClick={() => more(limit + 100)}>
              Show more contacts
            </button>
          )}
        </>
      )}
      {!!data.issues.length && (
        <details>
          <summary>{data.issues.length} import issues</summary>
          {data.issues.map((x, i) => (
            <p key={i}>{x}</p>
          ))}
        </details>
      )}
      {!!everyone.length && (
        <div className="row generateBar">
          <div>
            <strong>
              {selected.length} selected · {companyCount}{" "}
              {companyCount === 1 ? "company" : "companies"} · {requests} AI{" "}
              {requests === 1 ? "request" : "requests"}
            </strong>
            <p>
              <a
                href="#instructions"
                title="Change sharing and email instructions"
              >
                {share} · Edit instructions
              </a>{" "}
              {hidden > 0 && hidden + " selected outside this filter. "}
              {tooMany
                ? "Over the batch or daily limit. Select fewer groups."
                : !data.profile.resumeName
                  ? "Upload your résumé to generate emails."
                  : !connected
                    ? "Connect OpenRouter to generate emails."
                    : "Review each draft before opening Gmail."}
            </p>
          </div>
          <LinkButton
            disabled={disabled}
            className="primary"
            onClick={generate}
          >
            Generate {selected.length || ""}{" "}
            {selected.length === 1 ? "email" : "emails"}
          </LinkButton>
        </div>
      )}
      {editing && (
        <Edit
          {...editing}
          send={send}
          close={() => edit(undefined)}
          busy={busy}
          data={data}
          notice={notice}
        />
      )}
    </section>
  );
}
