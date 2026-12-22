import { audience, key, last, type Data, type Firm, type Person } from "./core";

export type Recipient = { c: Firm; p: Person };
export const styles = {
  audience: "By audience",
  company: "By company",
  individual: "Individual",
};
export type Style = keyof typeof styles;
export const styleOf = (v?: string): Style =>
  v === "individual" || v === "company" ? v : "audience";
export const audienceLabels = {
  hr: "HR & recruiting",
  engineering: "Engineering",
  founder: "Leadership",
  unknown: "Other",
};
export function eligible(d: Data, { c, p }: Recipient) {
  return (
    !last(p) &&
    !p.draft &&
    !d.blocked.includes(c.id) &&
    !d.blocked.includes(key(p.email))
  );
}
export function groupRecipients(rows: Recipient[], style: Style) {
  const groups = new Map<string, Recipient[]>();
  for (const row of rows) {
    const { c, p } = row;
    const segment =
      style === "individual" || c.name === "Company unspecified"
        ? p.id
        : style === "company"
          ? "all"
          : audience(p) === "unknown"
            ? "other/" + key(p.title)
            : audience(p);
    const k = JSON.stringify([c.id, key(p.role), key(p.kind), segment]);
    const group = groups.get(k);
    if (group) group.push(row);
    else groups.set(k, [row]);
  }
  return Array.from(groups.values());
}
export function jobPeople(payload: { person?: string; people?: string[] }) {
  return payload.people ?? (payload.person ? [payload.person] : []);
}
export function greeting(name: string) {
  const first = name
    .trim()
    .replace(/^(?:Mr|Ms|Mrs|Dr|Prof)\.?\s+/i, "")
    .split(/\s+/)[0];
  return !first ||
    /[@\r\n,;<>]/.test(name) ||
    /^(?:hr|n\/a|team|unknown|null|none|-|recruiter)$/i.test(first)
    ? "Hello,"
    : "Dear " + first + ",";
}
