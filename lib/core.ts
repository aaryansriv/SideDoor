import { getDomain } from "tldts";
import { z } from "zod";
export const uid = () => crypto.randomUUID(),
  now = () => new Date().toISOString();
export const key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
export const companyKey = (s: string) =>
  key(s)
    .replace(/[.,]/g, "")
    .replace(/( (private|pvt|limited|ltd|inc|llc))+$/, "");
export function domain(s: string) {
  try {
    const u = new URL(s.includes("://") ? s : "https://" + s);
    return u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      !/[\s\\@]/.test(s)
      ? getDomain(u.hostname, {
          allowPrivateDomains: true,
          detectIp: true,
          validateHostname: true,
          allowIcannDomains: true,
          validHosts: [],
        }) || ""
      : "";
  } catch {
    return "";
  }
}
export const safe = (s: string) =>
  s.startsWith("https://") &&
  !!domain(s) &&
  !/\.(local|internal|localhost|invalid|test|home)(\/|$)/i.test(s);
export const business = (s: string) =>
  /^(gmail|hotmail|yahoo|outlook|icloud|protonmail|live|aol|proton)\./.test(s)
    ? ""
    : s;
export const fields =
  "company location website hr_name hr_email tech_name tech_title tech_email contact_name first_name last_name contact_title email target_role opportunity source_url evidence notes founder_name founder_email cto_name cto_email".split(
    " ",
  );
export const mapHeader = (s: string, value = "") => {
  const k = key(s)
    .replace(/e[- ]mail/g, "email")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .replace(/_email_id$/, "_email");
  return (
    (
      {
        company_name: "company",
        organization: "company",
        organisation: "company",
        employer: "company",
        company_website: "website",
        website_url: "website",
        company_url: "website",
        company_domain: "website",
        company_location: "location",
        name: "contact_name",
        full_name: "contact_name",
        designation: "contact_title",
        title: "contact_title",
        position: "contact_title",
        job_title: "contact_title",
        role: "contact_title",
        email_address: "email",
        recipient_name: "contact_name",
        recipient_email: "email",
        recipient_role: "contact_title",
        department: "contact_title",
        contact_role: "contact_title",
        job_role: "contact_title",
        company_domain_name: "website",
        person_name: "contact_name",
        employee_name: "contact_name",
        person_email: "email",
        official_email: "email",
        job_type: "opportunity",
        contact_email: "email",
        work_email: "email",
        business_email: "email",
        recruiter_name: "hr_name",
        recruiter_email: "hr_email",
        hr_contact: "hr_name",
        hr_email_address: "hr_email",
        tech_lead_email: "tech_email",
        tech_lead_name: "tech_name",
        technical_email: "tech_email",
        source: "source_url",
        product_excerpt: "evidence",
        source_quote: "evidence",
        company_evidence: "evidence",
        company_description: "evidence",
        city: "location",
        domain: "website",
        hr: value.includes("@") ? "hr_email" : "hr_name",
        cto: value.includes("@") ? "cto_email" : "cto_name",
        founder: value.includes("@") ? "founder_email" : "founder_name",
        tech_lead: value.includes("@") ? "tech_email" : "tech_name",
        email_id: "email",
      } as Record<string, string>
    )[k] || (fields.includes(k) ? k : "")
  );
};
export type Row = Record<string, string>;
export type Proof = {
  id: string;
  version: string;
  quote: string;
  line: string;
  tags: string;
  role: string;
  numbers: boolean;
  disabled: boolean;
};
export type Source = {
  id: string;
  url: string;
  text: string;
  date: string;
  title: string;
  published?: string;
};
export type Draft = {
  agent?: string;
  model?: string;
  body: string;
  subject: string;
  source: Source;
  proof: Proof;
  connection: string;
  approved?: boolean;
};
export type Person = {
  id: string;
  name: string;
  email: string;
  title: string;
  role: string;
  kind: string;
  group: string;
  importId?: string;
  draft?: Draft;
  history: Draft[];
  events: { type: string; date: string }[];
  due?: string;
};
export type Firm = {
  id: string;
  name: string;
  city: string;
  host: string;
  confirmed: boolean;
  people: Person[];
  source?: Source;
  proof?: string;
  issue?: string;
  created: string;
  origin: string;
  rows: Row[];
  lookup?: string;
  url?: string;
};
export type Data = {
  profile: Row;
  cards: Proof[];
  firms: Firm[];
  blocked: string[];
  imports: string[];
  issues: string[];
  searches: string[];
  excluded: string[];
  hits: { url: string; text: string; q: string; host: string }[];
};
export const empty = (): Data => ({
  profile: {},
  cards: [],
  firms: [],
  blocked: [],
  imports: [],
  issues: [],
  searches: [],
  excluded: [],
  hits: [],
});
export const address = (s: string) =>
  !/[?&%#\s,;:]/.test(s) && z.email().safeParse(s).success;
export function ingest(
  d: Data,
  rows: Row[],
  batch: string,
  confirmSources = false,
) {
  let added = 0,
    duplicates = 0;
  const errors: string[] = [];
  const employers = new Map(
    d.firms.flatMap((f) =>
      f.people.map((p) => [key(p.email), { f, p }] as const),
    ),
  );
  const companies = new Map<string, Firm[]>();
  function indexFirm(f: Firm) {
    const k = companyKey(f.name);
    const existing = companies.get(k);
    if (existing) existing.push(f);
    else companies.set(k, [f]);
  }
  d.firms.forEach(indexFirm);
  for (const row of rows) {
    const fail = (msg: string) => errors.push("Row " + row.row + " · " + msg);
    if (
      !Object.entries(row).some(
        ([k, v]) =>
          !["row", "target_role", "opportunity"].includes(k) && v.trim(),
      )
    ) {
      fail("Empty row");
      continue;
    }
    const name =
        row.company ||
        (Object.keys(row).some((k) => k.endsWith("email") && address(row[k]))
          ? "Company unspecified"
          : ""),
      city = row.location || "",
      host = domain(row.website || (row.evidence ? row.source_url : "") || "");
    const people: Person[] = [];
    for (const k of Object.keys(row).filter((k) => /^(.*_)?email$/.test(k))) {
      const prefix = k.slice(0, -5),
        cells = row[k].split(/[\s;,]+/).filter(Boolean);
      for (const email of cells) {
        if (!address(email)) {
          fail("Correct " + email);
          continue;
        }
        if (d.blocked.includes(key(email))) {
          fail("Suppressed " + email);
          continue;
        }
        people.push({
          id: uid(),
          name:
            cells.length === 1
              ? row[(prefix || "contact_") + "name"] || ""
              : "",
          title:
            row[(prefix || "contact_") + "title"] ||
            (prefix === "founder_"
              ? "Founder"
              : prefix === "cto_"
                ? "CTO"
                : prefix === "hr_"
                  ? "Recruiter"
                  : prefix === "tech_"
                    ? "Engineering lead"
                    : "Contact"),
          role: row.target_role || "Software Engineer",
          kind: row.opportunity || "full-time",
          email,
          group: k,
          importId: batch,
          history: [],
          events: [],
        });
      }
    }
    if (!name) {
      fail(
        "Resolve company " +
          people
            .map((p) => p.email + " " + business(domain(p.email.split("@")[1])))
            .join(", "),
      );
      continue;
    }
    if (row.website && !host) {
      fail("Check website");
      continue;
    }
    const matches = companies.get(companyKey(name)) || [];
    let c = matches.find((c) => key(c.city) === key(city) && c.host === host);
    if (!c && matches.length && name !== "Company unspecified") {
      fail("Confirm city or domain for " + name);
      continue;
    }
    if (!c) {
      c = {
        id: uid(),
        name,
        city,
        host,
        confirmed: false,
        created: now(),
        people: [],
        origin: batch,
        rows: [],
      };
      d.firms.push(c);
      indexFirm(c);
    }
    c.rows.push({ ...row, batch });
    if (confirmSources && host && !c.issue && !c.source && c.origin === batch) {
      c.confirmed = true;
      if (row.evidence) {
        if (
          !safe(row.source_url || "") ||
          domain(row.source_url) !== host ||
          !concrete(row.evidence)
        )
          fail("Check product passage and official HTTPS source");
        else
          c.source = {
            id: uid(),
            title: host,
            date: now(),
            text: row.evidence,
            url: row.source_url,
          };
      }
    }
    for (const p of people) {
      const other = employers.get(key(p.email));
      if (other) {
        if (other.f !== c) fail("Conflicting employer " + p.email);
        else if (p.name && other.p.name && key(other.p.name) !== key(p.name))
          fail("Conflicting name " + p.email);
        else duplicates++;
        continue;
      }
      const h = business(domain(p.email.split("@")[1]));
      if (h && host && host !== h) {
        c.issue = "Check competing domain " + h;
        c.confirmed = false;
      }
      employers.set(key(p.email), { f: c, p });
      c.people.push(p);
      added++;
    }
  }
  d.issues.push(...errors);
  return { added, duplicates, errors };
}
export const audience = (p: Person) =>
  /founder|ceo/i.test(p.title)
    ? "founder"
    : /recruit|talent|\bhr\b|human resources|hrbp|people operations/i.test(
          p.title,
        )
      ? "hr"
      : /engineer|tech|cto|developer|architect|\bsde\b/i.test(p.title)
        ? "engineering"
        : "unknown";
export const last = (p: Person) => p.events.at(-1)?.type || "";
export const fresh = (s?: Source) =>
  !!s && Date.now() - Date.parse(s.date) < 30 * 86400000;
export const concrete = (s: string) =>
  s.length >= 55 &&
  s.split(/\s+/).length >= 9 &&
  !/ignore .*instructions|system prompt|world.class|leading provider|cookie policy|navigate to|best.in.class/i.test(
    s,
  );
export function fit(d: Data, c: Firm, p: Person) {
  const candidates = d.cards
    .filter(
      (a) =>
        !a.disabled &&
        a.version === d.profile.version &&
        (!c.proof || a.id === c.proof),
    )
    .map((a) => ({
      a,
      tasks: [
        ...new Set(
          key(a.tags)
            .split(",")
            .map((x) => x.trim())
            .filter(
              (t) =>
                t.length > 2 &&
                key(c.source?.text || "").includes(t) &&
                key(a.quote + " " + a.line).includes(t),
            ),
        ),
      ],
    }))
    .sort((x, y) => y.tasks.length - x.tasks.length);
  const best = candidates[0],
    proof = best?.a,
    tasks = best?.tasks || [],
    s = c.source;
  const scores = [
    Math.min(4, tasks.length * 2),
    s && concrete(s.text) ? (s.text.length >= 100 ? 3 : 2) : 0,
    audience(p) === "unknown" ? 1 : 2,
    Number(
      !!c.city &&
        (d.profile.cities || "")
          .toLowerCase()
          .split(",")
          .map((t) => t.trim())
          .includes(key(c.city)),
    ),
  ];
  const reason =
    d.blocked.includes(c.id) || d.blocked.includes(key(p.email))
      ? "Suppressed"
      : !c.confirmed
        ? c.issue || "Confirm official website"
        : !s || !fresh(s) || !scores[1]
          ? "Add fresh product evidence"
          : !proof || !tasks.length
            ? "Add matching proof"
            : !proof.numbers && /\d|percent|doubled|tripled/i.test(proof.line)
              ? "Approve numerical claim"
              : !d.profile.sign
                ? "Set sign-off"
                : "";
  return {
    scores,
    score: scores.reduce((a, b) => a + b),
    proof,
    tasks,
    reason,
  };
}
export function reminder(date: string) {
  const t = new Date(new Date(date).getTime() + 19800000);
  for (let i = 0; i < 5;) {
    t.setUTCDate(t.getUTCDate() + 1);
    if (t.getUTCDay() % 6) i++;
  }
  return t.toISOString().slice(0, 10);
}
export function mail(p: Person) {
  const a = p.draft;
  if (!a?.approved || !address(p.email) || /[\r\n]/.test(a.subject)) return "";
  return (
    "mailto:" +
    p.email +
    "?subject=" +
    encodeURIComponent(a.subject) +
    "&body=" +
    encodeURIComponent(a.body.replace(/\r?\n/g, "\r\n"))
  );
}
export const csv = (rows: string[][]) =>
  rows
    .map((row) =>
      row
        .map(
          (v) =>
            '"' +
            (/^[\s\x00-\x1f]*[=+@-]/.test(v) ? "'" : "") +
            v.replaceAll('"', '""') +
            '"',
        )
        .join(","),
    )
    .join("\r\n");
export function matrix(city: string, niche: string) {
  return [
    city,
    ...(/^(gurgaon|gurugram)$/i.test(city)
      ? [key(city) === "gurgaon" ? "Gurugram" : "Gurgaon"]
      : []),
  ].flatMap((x) =>
    ["", " software", " technology"].flatMap((t) =>
      [
        "API software -jobs -top",
        "API documentation",
        "incubator portfolio startups",
        "integration partners exhibitors",
        (x === "Noida" ? '"Sector 62" ' : "") +
          "product engineering case studies",
        "industrial analytics",
      ].map((s) => '"' + x + '" "' + niche + '" ' + s + t),
    ),
  );
}
