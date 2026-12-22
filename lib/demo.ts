import {
  empty,
  uid,
  now,
  ingest,
  fit,
  type Person,
  type Firm,
  type Data,
  audience,
} from "./core";
export function localDraft(d: Data, c: Firm, p: Person) {
  const proof = fit(d, c, p).proof!,
    source = c.source!,
    task = fit(d, c, p).tasks[0];
  const question = {
    hr: "Could you introduce me to the person recruiting for this team?",
    engineering:
      "Would your team consider an early-career engineer to work on this?",
    founder: "Could I help your team improve this workflow for your users?",
    unknown: "Could you introduce me to the person responsible for this work?",
  }[audience(p)];
  return {
    proof,
    source,
    subject: p.role + " · " + task + " at " + c.name,
    body:
      "Hello " +
      c.name +
      " team,\n\nI read about how your team works on " +
      task +
      ". " +
      source.text +
      "\n\n" +
      proof.line +
      " I’d like to bring that experience to a " +
      (p.kind === "internship" ? "role as an intern" : "full-time role") +
      " in " +
      p.role +
      ".\n\n" +
      question +
      "\n\n" +
      d.profile.sign,
    connection: "Shared work on " + fit(d, c, p).tasks.join(" and "),
  };
}
export function seed() {
  const d = empty();
  d.profile = {
    name: "Alex Morgan",
    sign: "Alex Morgan",
    version: "CV 1",
    cities: "Noida, Gurugram, Bengaluru",
  };
  const records = [
    [
      "Layerwise",
      "Bengaluru",
      "Priya Shah",
      "Head of Engineering",
      "Search ranking",
      "retrieval",
      "Layerwise combines semantic retrieval with search ranking to surface relevant documents across connected workspaces.",
      "I built a document retrieval service and tuned search ranking for technical queries.",
    ],
    [
      "Orbitflow",
      "Gurugram",
      "Arjun Rao",
      "Co-founder",
      "Workflow automation",
      "integrations",
      "Orbitflow uses workflow automation to connect support tickets with internal tools through custom integrations.",
      "I built workflow automation for support teams using webhook integrations.",
    ],
    [
      "Prism Data",
      "Noida",
      "Meera Jain",
      "Talent Lead",
      "Data pipelines",
      "validation",
      "Prism Data runs validation checks on streaming data pipelines before records reach customer dashboards.",
      "I added schema validation to data pipelines for real-time reporting.",
    ],
    [
      "Kiteworks Labs",
      "Pune",
      "Rohan Das",
      "CTO",
      "API monitoring",
      "alerts",
      "Kite tracks response times with API monitoring and routes latency alerts to on-call engineers.",
      "I built API monitoring tools with threshold alerts for backend services.",
    ],
    [
      "Bloomstack",
      "Remote",
      "Sara Paul",
      "Recruiter",
      "Analytics",
      "reports",
      "Bloomstack delivers product analytics in weekly reports for subscription teams.",
      "I created analytics reports for subscription activity.",
    ],
    ["Northstar", "Delhi", "Ira Roy", "Engineer"],
    ["Forma", "Pune", "Sam Lee", "Founder"],
    ["Halcyon", "Remote", "Kai Bell", "HR"],
    ["Tempo", "Noida", "", ""],
    ["Fieldnote", "Delhi", "Ali Ray", "CTO"],
  ];
  for (const [
    i,
    [name, location, contact_name, contact_title, tag, second, text, line],
  ] of records.entries()) {
    const host = "example" + i + ".example";
    ingest(
      d,
      [
        {
          company: name,
          location,
          contact_name,
          contact_title,
          email: contact_name ? "hello@" + host : "",
          website: host,
        },
      ],
      "Sample",
    );
    const c = d.firms[i],
      p = c.people[0];
    c.confirmed = i !== 9;
    if (tag) {
      d.cards.push({
        id: uid(),
        version: "CV 1",
        line,
        quote: line,
        tags: tag + ", " + second,
        role: "Software Engineer",
        disabled: false,
        numbers: false,
      });
      c.source = {
        id: uid(),
        text,
        title: name + " product",
        url: "https://" + host + "/product",
        date: now(),
      };
      p.draft = localDraft(d, c, p);
    } else if (i < 8) {
      p.events.push({
        type: "Sent",
        date: new Date(Date.now() - 86400000 * (9 - i + 5)).toISOString(),
      });
      p.due = new Date(Date.now() - 86400000 * (8 - i))
        .toISOString()
        .slice(0, 10);
    }
  }
  return d;
}
