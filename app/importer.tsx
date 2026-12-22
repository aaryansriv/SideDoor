import LinkButton from "./link-button";
import { useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Clipboard,
  Download,
  FileSpreadsheet,
  Layers3,
  Pencil,
  UploadCloud,
  X,
} from "lucide-react";
import {
  csv,
  fields,
  ingest,
  mapHeader,
  type Row,
  type Data,
} from "../lib/core";
import { download } from "./tools";
import type { SendAction } from "./workspace";

const prompt =
  "Convert my contact list to UTF-8 CSV. Output only CSV with this header:\ncompany,contact_name,contact_title,email,website,location,target_role,opportunity\nUse one person per row. Repeat the same company, website and location for coworkers. For 10 HR contacts and 20 engineers at one company, output 30 rows. contact_title is the recipient’s job title. target_role is the job I want. opportunity is full-time, internship or either. Keep only addresses I supplied, never guess names, addresses or facts. Leave missing fields empty. Quote cells with commas or line breaks and escape embedded double quotes. Remove duplicate emails. My contacts follow:\n";
const standard = [
  "company",
  "contact_name",
  "contact_title",
  "email",
  "website",
  "location",
  "target_role",
  "opportunity",
  "first_name",
  "last_name",
  "notes",
  "source_url",
  "evidence",
];
const labels: Row = {
  contact_title: "Recipient’s job title",
  contact_name: "Recipient name",
  email: "Email address",
  target_role: "Job I want",
  location: "City",
  website: "Company website",
  opportunity: "Opportunity type",
};
function label(field: string) {
  return (
    labels[field] ||
    field
      .replaceAll("_", " ")
      .replace(/^\w/, (s) => s.toUpperCase())
      .replace(/^Hr /, "HR ")
  );
}
type Props = { data: Data; send: SendAction };
export function Importer({ data, send }: Props) {
  const [file, setFile] = useState<File>(),
    [names, tabs] = useState<string[]>([]),
    [rows, show] = useState<string[][]>([]),
    [head, header] = useState(0),
    [map, setMap] = useState<string[]>([]),
    [note, msg] = useState(""),
    [pasted, paste] = useState(""),
    [busy, wait] = useState(false),
    [role, target] = useState("Software Engineer"),
    [kind, setKind] = useState("full-time"),
    [drag, hover] = useState(false),
    [copied, copy] = useState(false),
    [page, go] = useState(0),
    [editing, edit] = useState(-1),
    [sheet, choose] = useState(0);
  const input = useRef<HTMLInputElement>(null),
    dialog = useRef<HTMLDialogElement>(null);
  function mapping(r: string[][], h: number) {
    header(h);
    go(0);
    edit(-1);
    setMap(
      Array.from(r[h] || [], (v, i) =>
        mapHeader(
          v || "",
          r.slice(h + 1, h + 30).find((row) => row[i]?.trim())?.[i],
        ),
      ),
    );
  }
  function parse(f?: File, sheetIndex = 0) {
    if (busy) return;
    setFile(f);
    choose(sheetIndex);
    msg("Reading on this device…");
    wait(true);
    const worker = new Worker(new URL("./parser.ts", import.meta.url));
    const stop = () => {
      worker.terminate();
      wait(false);
      msg("Could not read this file. Try saving it as CSV.");
    };
    const timer = setTimeout(stop, 30000);
    worker.onerror = () => {
      clearTimeout(timer);
      stop();
    };
    worker.onmessage = ({ data: r }) => {
      clearTimeout(timer);
      worker.terminate();
      wait(false);
      if (r.error || !r.rows?.length) {
        msg(r.error || "No rows found. Include column headings and contacts.");
        return;
      }
      msg("");
      tabs(r.names);
      show(r.rows);
      mapping(r.rows, 0);
      window.scrollTo(0, 0);
    };
    worker.postMessage({ file: f, text: pasted, sheet: sheetIndex });
  }
  const { errors, normalized, stats, newCompanies } = useMemo(() => {
    const errors: string[] = [];
    const normalized = rows.slice(head + 1).map((r, i) => {
      const row: Row = { row: String(i + head + 2) };
      map.forEach((k, j) => {
        if (!k) return;
        const v = (r[j] || "").trim();
        if (/^⚠ Formula|^=/.test(v)) {
          errors.push("Row " + row.row + " · replace formula in " + k);
          return;
        }
        row[k] = v;
      });
      row.contact_name ||= [row.first_name, row.last_name]
        .filter(Boolean)
        .join(" ");
      row.target_role ||= role;
      row.opportunity ||= kind;
      return row;
    });
    const preview = normalized.length ? structuredClone(data) : data,
      stats = ingest(preview, normalized, "preview");
    errors.push(...stats.errors);
    return {
      errors,
      normalized,
      stats,
      newCompanies: preview.firms.length - data.firms.length,
    };
  }, [data, rows, map, head, role, kind]);
  const conflict = map.find((k) => k && map.indexOf(k) !== map.lastIndexOf(k));
  const blocker = conflict
    ? "Map " +
      label(conflict) +
      " only once. Ignore the extra column or choose a different field."
    : !normalized.length
      ? "Choose a header above at least one data row."
      : normalized.length > 2000
        ? "Split this file into batches of up to 2,000 rows."
        : !map.some((k) => k.endsWith("email")) && !map.includes("company")
          ? "Map an email or company column."
          : !stats.added && !newCompanies
            ? "No new contacts or companies. Check the mappings and duplicates."
            : "";
  async function commit() {
    if (blocker || busy) return;
    wait(true);
    try {
      const bytes = (x: unknown) => new TextEncoder().encode(JSON.stringify(x));
      const hash = await crypto.subtle.digest("SHA-256", bytes(normalized));
      const id = Array.from(new Uint8Array(hash)).join("-");
      let part = 0;
      for (let i = 0; i < normalized.length;) {
        let chunk = normalized.slice(i, i + 100);
        while (bytes(chunk).length > 520000)
          chunk = chunk.slice(0, Math.floor(chunk.length / 2));
        msg(
          "Saving rows " +
            (i + 1) +
            "–" +
            (i + chunk.length) +
            " of " +
            normalized.length,
        );
        if (
          !chunk.length ||
          !(await send("chunk", id, {}, { rows: chunk, part }))
        )
          return;
        i += chunk.length;
        part++;
      }
      if (await send("finish", id, {}, { part })) {
        sessionStorage.setItem("sd-import", id);
        // Reload the workspace from the committed server snapshot before selecting the import.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign("?page=Compose#recipients");
      }
    } finally {
      wait(false);
      msg("");
    }
  }
  const start = page * 10;
  return (
    <>
      {data.firms.some((f) => f.people.length > 0) && (
        <LinkButton className="directoryLink" href={"?page=Compose#recipients"}>
          View and edit saved contacts
        </LinkButton>
      )}
      <div className="steps">
        {["Upload list", "Map & review", "Select & generate"].map((s, i) => (
          <div key={s} className={i === Number(!!rows.length) ? "current" : ""}>
            <b>{i === 0 && !!rows.length ? <Check /> : i + 1}</b>
            {s}
          </div>
        ))}
      </div>
      <p role="status" className="importStatus">
        {note}
      </p>
      {!rows.length ? (
        <div className="intake">
          <section className="panel uploadCol">
            <h2>
              <FileSpreadsheet />
              Import a spreadsheet
            </h2>
            <p>CSV, TSV or XLSX · Up to 5 MiB and 2,000 rows</p>
            <div
              className={"dropzone " + (drag ? "over" : "")}
              onDragOver={(e) => {
                e.preventDefault();
                hover(true);
              }}
              onDragLeave={() => hover(false)}
              onDrop={(e) => {
                e.preventDefault();
                hover(false);
                const f = e.dataTransfer.files[0];
                if (f) parse(f);
              }}
            >
              <i>
                <UploadCloud />
              </i>
              <h3>Drop your contact list here</h3>
              <input
                ref={input}
                type="file"
                hidden
                accept=".csv,.tsv,.xlsx"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) parse(f);
                }}
              />
              <LinkButton
                disabled={busy}
                className="primary"
                onClick={() => input.current?.click()}
              >
                Choose file
              </LinkButton>
            </div>
            <div className="divider">or paste from a spreadsheet</div>
            <textarea
              aria-label="Paste contacts"
              placeholder="Paste your table here, including column headers"
              value={pasted}
              onChange={(e) => paste(e.target.value)}
            />
            <div className="row">
              <a href="/template.csv" download>
                <Download /> Blank CSV
              </a>
              <LinkButton
                disabled={busy || !pasted.trim()}
                onClick={() => parse()}
              >
                Preview table
              </LinkButton>
            </div>
          </section>
          <section className="panel guide">
            <small>CSV GUIDE</small>
            <h2>One row per person</h2>
            <p>
              Repeat the company name, website and city for teammates. Give each
              person their own email and job title.
            </p>
            <div className="example">
              <div className="exampleTop">
                <i>
                  <Building2 />
                </i>
                <strong>Atlas Labs</strong>
                <b>30 rows</b>
              </div>
              {["10 HR contacts", "20 engineers"].map((group, i) => (
                <div className="branch" key={group}>
                  <div className="avatars">
                    {(i ? ["AD", "DG", "AN"] : ["RM", "AR", "KD"]).map((x) => (
                      <span key={x}>{x}</span>
                    ))}
                  </div>
                  <strong>{group}</strong>
                </div>
              ))}
            </div>
            <div className="sampleRows">
              <div>Company</div>
              <div>Name</div>
              <div>Job title</div>
              <div>Email</div>
              {["Raj", "Anjali", "Dev"].map((x, i) => (
                <div className="sampleItem" key={x}>
                  <span>Atlas Labs</span>
                  <span>{x}</span>
                  <span>{["Recruiter", "HR Manager", "Engineer"][i]}</span>
                  <span>
                    {["raj.mehta", "anjali.rao", "dev.gupta"][i]}@atlas.example
                  </span>
                </div>
              ))}
            </div>
            <a className="btn" href="/team-example.csv" download>
              <Download />
              Download 30-person example
            </a>
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(prompt);
                  copy(true);
                } catch {
                  dialog.current?.showModal();
                }
              }}
            >
              {copied ? <Check /> : <Clipboard />}
              {copied ? "Prompt copied" : "Copy CSV generation prompt"}
            </button>
            <dialog ref={dialog}>
              <h2>Copy this prompt</h2>
              <pre
                style={{
                  whiteSpace: "pre-wrap",
                  userSelect: "all",
                  paddingBlock: 16,
                }}
              >
                {prompt}
              </pre>
              <button onClick={() => dialog.current?.close()}>Close</button>
            </dialog>
            <p className="hint">
              Paste the prompt into your writing tool with a contact list you’re
              allowed to share. SideDoor also maps custom column names.
            </p>
          </section>
        </div>
      ) : (
        <>
          <section className="panel mappings">
            <div className="row">
              <div>
                <h2>
                  <Layers3 />
                  Match your columns
                </h2>
                <p>
                  {file?.name || "Pasted table"} · {normalized.length} data rows
                </p>
              </div>
              <button
                disabled={busy}
                onClick={() => {
                  show([]);
                  msg("");
                }}
              >
                <X />
                Change file
              </button>
            </div>
            <div className="mapConfig">
              {!!names.length && (
                <label>
                  Worksheet
                  <select
                    disabled={busy}
                    value={sheet}
                    onChange={(e) => parse(file, +e.target.value)}
                  >
                    {names.map((n, i) => (
                      <option value={i} key={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Header row
                <input
                  disabled={busy}
                  type="number"
                  min={1}
                  max={rows.length}
                  value={head + 1}
                  onChange={(e) =>
                    mapping(
                      rows,
                      Math.max(
                        0,
                        Math.min(
                          rows.length - 1,
                          Math.floor(+e.target.value) - 1,
                        ),
                      ),
                    )
                  }
                />
              </label>
              <label>
                Default job I want
                <input
                  disabled={busy}
                  value={role}
                  maxLength={120}
                  onChange={(e) => target(e.target.value)}
                />
              </label>
              <label>
                Default opportunity
                <select
                  disabled={busy}
                  value={kind}
                  onChange={(e) => setKind(e.target.value)}
                >
                  <option>full-time</option>
                  <option>internship</option>
                  <option>either</option>
                </select>
              </label>
            </div>
            <p>
              Use the sample values to check each match. Map the person’s
              current role to Recipient’s job title. Defaults fill blank target
              fields.
            </p>
            <div className="mapLine legend">
              <span>File column</span>
              <span>Sample value</span>
              <span />
              <span>SideDoor field</span>
            </div>
            {map.map((v, i) => (
              <div className="mapLine" key={i}>
                <strong>{rows[head][i] || "Column " + (i + 1)}</strong>
                <span>
                  {rows
                    .slice(head + 1, head + 30)
                    .find((r) => r[i]?.trim())
                    ?.[i]?.slice(0, 95) || "—"}
                </span>
                <ArrowRight />
                <select
                  disabled={busy}
                  aria-label={"Map " + (rows[head][i] || i + 1)}
                  aria-invalid={!!v && v === conflict}
                  value={v}
                  onChange={(e) =>
                    setMap(map.map((x, j) => (i === j ? e.target.value : x)))
                  }
                >
                  <option value="">Ignore column</option>
                  <optgroup label="One person per row">
                    {standard.map((k) => (
                      <option key={k} value={k}>
                        {label(k)}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Multiple contacts on one row">
                    {[
                      ...fields.filter((k) => !standard.includes(k)),
                      "other_name",
                      "other_title",
                      "other_email",
                    ].map((k) => (
                      <option key={k} value={k}>
                        {label(k)}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
            ))}
          </section>
          <section className="panel preview">
            <h2>Review your import</h2>
            <h3>
              {newCompanies} new {newCompanies === 1 ? "company" : "companies"}{" "}
              · {stats.added} {stats.added === 1 ? "contact" : "contacts"} ·{" "}
              {stats.duplicates}{" "}
              {stats.duplicates === 1 ? "duplicate" : "duplicates"}
            </h3>
            {!!errors.length && (
              <div className="problems">
                <strong>
                  {errors.length} issues · valid contacts will still import
                </strong>
                {errors.slice(0, 5).map((x, i) => (
                  <p key={i}>{x}</p>
                ))}
                <button
                  onClick={() =>
                    download("issues.csv", csv(errors.map((x) => [x])))
                  }
                >
                  Download issues
                </button>
              </div>
            )}
            {normalized.slice(start, start + 10).map((r, i) => (
              <div key={r.row} className="previewRow">
                <b>{r.row}</b>
                {editing === i + start ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const values = new FormData(e.currentTarget);
                      show(
                        rows.map((line, j) =>
                          j !== head + 1 + editing
                            ? line
                            : map.map((_, idx) =>
                                String(
                                  values.get(String(idx)) ?? line[idx] ?? "",
                                ),
                              ),
                        ),
                      );
                      edit(-1);
                    }}
                  >
                    {map.map(
                      (k, j) =>
                        k && (
                          <label key={j}>
                            {label(k)}
                            <input
                              name={String(j)}
                              defaultValue={rows[head + 1 + editing][j]}
                              maxLength={2000}
                            />
                          </label>
                        ),
                    )}
                    <LinkButton>Apply changes</LinkButton>
                    <button type="button" onClick={() => edit(-1)}>
                      Cancel
                    </button>
                  </form>
                ) : (
                  <>
                    <div>
                      <strong>{r.company || "Company unspecified"}</strong>
                      <p>
                        {[r.location, r.target_role, r.opportunity]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <div>
                      {Object.keys(r)
                        .filter((k) => k.endsWith("email") && r[k])
                        .map((k) => {
                          const prefix =
                            k === "email" ? "contact_" : k.slice(0, -5);
                          return (
                            <div key={k}>
                              {[r[prefix + "name"], r[prefix + "title"], r[k]]
                                .filter(Boolean)
                                .join(" · ")}
                            </div>
                          );
                        })}
                    </div>
                    <button
                      disabled={busy}
                      aria-label={"Edit row " + r.row}
                      onClick={() => edit(i + start)}
                    >
                      <Pencil />
                    </button>
                  </>
                )}
              </div>
            ))}
            <div className="row">
              <button
                disabled={page === 0 || editing >= 0}
                onClick={() => go(page - 1)}
              >
                <ChevronLeft />
                Previous
              </button>
              Page {page + 1} of{" "}
              {Math.max(1, Math.ceil(normalized.length / 10))}
              <button
                disabled={start + 10 >= normalized.length || editing >= 0}
                onClick={() => go(page + 1)}
              >
                Next
                <ChevronRight />
              </button>
            </div>
          </section>
          <div className="panel importFoot row">
            <p>{blocker || "No AI requests until you generate emails."}</p>
            <LinkButton
              disabled={busy || !!blocker || editing >= 0}
              className="primary"
              onClick={commit}
            >
              Confirm import
            </LinkButton>
          </div>
        </>
      )}
    </>
  );
}
