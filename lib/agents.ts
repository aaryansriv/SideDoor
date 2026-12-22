import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { sql } from "drizzle-orm";
import type { Tx } from "./db";
import { Problem, owner, local } from "./runtime";
import { type Row, type Data, uid } from "./core";
import { getRouterKey, sealKey, issueSetup, validSetup } from "./vault";
import { BusyProvider, verifyAgent } from "./router";
const derive = promisify(scrypt);
export type Agent = {
  id: string;
  name: string;
  model: string;
  revision: number;
};
export type AgentRef = {
  agentId?: string;
  agentRevision?: number;
  agentName?: string;
  agentModel?: string;
};
export async function agentList(tx: Tx): Promise<Agent[]> {
  if (!local)
    return process.env.OPENROUTER_API_KEY && process.env.OPENROUTER_MODEL
      ? [
          {
            id: "env",
            name: "Server agent",
            model: process.env.OPENROUTER_MODEL,
            revision: 1,
          },
        ]
      : [];
  const { rows } = await tx.execute(
    sql`select id,name,model,revision from mail_agents where owner=${owner} order by lower(name)`,
  );
  const entries = rows as Agent[];
  if (
    process.env.OPENROUTER_MODEL?.endsWith(":free") &&
    process.env.OPENROUTER_API_KEY
  )
    entries.push({
      id: "env",
      name: "Server agent",
      model: process.env.OPENROUTER_MODEL,
      revision: 1,
    });
  return entries;
}
export async function pinned(tx: Tx, d: Data, id?: string) {
  const list = await agentList(tx);
  const a = list.find((x) => x.id === (id || d.profile.agentId || list[0]?.id));
  if (!a) throw new Problem("Choose a saved agent in Settings.");
  return {
    agentId: a.id,
    agentRevision: a.revision,
    agentName: a.name,
    agentModel: a.model,
  };
}
export async function credentials(tx: Tx, id: string, revision?: number) {
  if (
    id === "env" &&
    process.env.OPENROUTER_API_KEY &&
    process.env.OPENROUTER_MODEL
  )
    return {
      token: process.env.OPENROUTER_API_KEY,
      model: process.env.OPENROUTER_MODEL,
    };
  if (!local) throw new Problem("Agent unavailable.");
  const r = (
    await tx.execute(
      sql`select encrypted_key,model,revision,ceil(extract(epoch from (retry_after-now()))) as cooldown from mail_agents where owner=${owner} and id=${id}`,
    )
  ).rows[0];
  if (!r || (revision !== undefined && r.revision !== revision))
    throw new Problem("Agent changed. Select a current agent and retry.");
  if (revision !== undefined && Number(r.cooldown) > 0)
    throw new BusyProvider(Number(r.cooldown));
  try {
    return {
      token: getRouterKey(r.encrypted_key as string | null),
      model: String(r.model),
    };
  } catch {
    throw new Problem(
      "Windows could not read this agent’s saved key. Replace it in Settings.",
    );
  }
}
export async function adminHash(tx: Tx) {
  const r = await tx.execute(
    sql`select password_hash from agent_admin where owner=${owner}`,
  );
  return r.rows[0]?.password_hash as string | undefined;
}
export async function authorize(tx: Tx, password = "") {
  const hash = await adminHash(tx);
  if (!hash)
    throw new Problem("Set up an agent admin password in Settings first.");
  const [salt, digest] = hash.split(".");
  if (
    !password ||
    !timingSafeEqual(
      (await derive(password, salt, 64)) as Buffer,
      Buffer.from(digest, "hex"),
    )
  )
    throw new Problem("Incorrect admin password.");
}
export async function manage(tx: Tx, d: Data, op: string, id: string, v: Row) {
  if (!local)
    throw new Problem("Hosted agents are managed by the server administrator.");
  const list = await agentList(tx);
  if (op === "switchAgent") {
    d.profile.agentId = (await pinned(tx, d, id)).agentId;
    return;
  }
  if (op === "checkAgent") {
    const a = await credentials(tx, id);
    await verifyAgent(a.token, a.model);
    return {
      message:
        "Key accepted · Free JSON Schema endpoint listed with zero retention. Capacity may vary.",
    };
  }
  if (op === "setupCode") {
    if (await adminHash(tx))
      throw new Problem("An admin password is already configured.");
    issueSetup();
    return {
      message:
        "Open %LOCALAPPDATA%\\SideDoor\\agent-setup.txt for your setup code.",
    };
  }
  if (op === "adminPassword") {
    if (await adminHash(tx)) await authorize(tx, v.password);
    else if (!validSetup(v.code?.trim() || ""))
      throw new Problem(
        "Request a setup code and enter it from your Windows account.",
      );
    if (!v.next || v.next.trim().length < 12 || v.next.length > 256)
      throw new Problem("Use 12–256 characters for the admin password.");
    const salt = randomBytes(16).toString("hex");
    const hash =
      salt + "." + ((await derive(v.next, salt, 64)) as Buffer).toString("hex");
    await tx.execute(
      sql`insert into agent_admin values(${owner},${hash}) on conflict(owner) do update set password_hash=excluded.password_hash`,
    );
    return { message: "Admin password saved." };
  }
  await authorize(tx, v.password);
  const old = list.find((a) => a.id === id);
  if (id && (!old || id === "env" || old.revision !== Number(v.revision)))
    throw new Problem(
      "Agent changed or is managed by the server. Refresh and try again.",
    );
  if (old) {
    const current = await tx.execute(
      sql`select 1 from jobs where owner=${owner} and status in ('pending','running') and payload->>'agentId'=${id} limit 1`,
    );
    if (current.rowCount)
      throw new Problem(
        "Wait for this agent’s current batch to finish or cancel it first.",
      );
  }
  if (op === "removeAgent") {
    if (!old) throw new Problem("Select an agent.");
    const removed = await tx.execute(
      sql`delete from mail_agents where owner=${owner} and id=${id} returning encrypted_key is null as legacy`,
    );
    if (d.profile.agentId === id)
      d.profile.agentId = list.find((a) => a.id !== id)?.id || "";
    return {
      clearLegacy: !!removed.rows[0]?.legacy,
      message: "Agent removed.",
    };
  }
  if (op !== "saveAgent") throw new Problem("Invalid operation.");
  const name = v.name?.trim(),
    model = v.model?.trim();
  if (!name || name.length > 50 || /[\r\n]/.test(name) || /sk-or-/i.test(name))
    throw new Problem("Give the agent a short name.");
  if (
    list.some((a) => a.id !== id && a.name.toLowerCase() === name.toLowerCase())
  )
    throw new Problem("Choose a unique agent name.");
  if (!model?.endsWith(":free"))
    throw new Problem("Choose a compatible free model.");
  const token =
    v.token?.trim() || (old ? (await credentials(tx, id)).token : "");
  await verifyAgent(token, model);
  const cipher = sealKey(token),
    agentId = old?.id || uid();
  const wasLegacy =
    old &&
    (
      await tx.execute(
        sql`select 1 from mail_agents where owner=${owner} and id=${id} and encrypted_key is null`,
      )
    ).rowCount;
  await tx.execute(
    sql`insert into mail_agents(owner,id,name,model,encrypted_key) values(${owner},${agentId},${name},${model},${cipher}) on conflict(owner,id) do update set name=excluded.name,model=excluded.model,encrypted_key=excluded.encrypted_key,retry_after=null,revision=mail_agents.revision+1`,
  );
  d.profile.agentId = agentId;
  return {
    message: "Agent saved and selected. Key and model checked.",
    clearLegacy: !!wasLegacy,
  };
}
