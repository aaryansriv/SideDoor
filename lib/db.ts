import { agentList, adminHash, type AgentRef } from "./agents";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import { empty, type Data } from "./core";
import { seed } from "./demo";
const e = process.env;
import { local, owner, demo, Problem } from "./runtime";
export { local, owner, demo, Problem };
export const db = drizzle(
  new pg.Pool({ connectionString: e.DATABASE_URL, max: 4 }),
);
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function lock<T>(
  fn: (d: Data, tx: Tx, rev: number) => Promise<T>,
  rev?: number,
) {
  if (!owner || !e.DATABASE_URL)
    throw new Problem("Configure owner and database");
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`insert into workspace(owner,data) values(${owner},${JSON.stringify(demo ? seed() : empty())}) on conflict do nothing`,
    );
    const {
      rows: [w],
    } = await tx.execute(
      sql`select * from workspace where owner=${owner} for update`,
    );
    if (rev !== undefined && rev !== w.revision)
      throw new Problem("Conflict · refresh before saving");
    const before = JSON.stringify(w.data),
      result = await fn(w.data as Data, tx, Number(w.revision));
    if (before !== JSON.stringify(w.data))
      await tx.execute(
        sql`update workspace set data=${JSON.stringify(w.data)},revision=revision+1 where owner=${owner}`,
      );
    return result;
  });
}
export type Job = {
  id: string;
  status: string;
  reason: string;
  payload: AgentRef & {
    person?: string;
    people?: string[];
    style?: string;
    charged?: boolean;
    version?: string;
    brief?: string;
    company?: string;
    q?: string;
    mode: string;
  };
  attempt: number;
};
export async function read() {
  return lock(async (data, tx, rev) => {
    const agents = await agentList(tx);
    const selected =
      agents.find((a) => a.id === data.profile.agentId) || agents[0];
    return {
      agents,
      selected,
      adminReady: local && !!(await adminHash(tx)),
      data,
      rev,
      demo,
      local,
      model: selected?.model || "",
      jobs: (
        await tx.execute(
          sql`select id,status,reason,payload,attempt from jobs where owner=${owner} order by id`,
        )
      ).rows as Job[],
      usage: (
        await tx.execute(
          sql`select count(*)::int n,sum(amount) reserved from usage where owner=${owner} and day=current_date`,
        )
      ).rows[0] as { n: number; reserved: string },
      health: {
        Tavily: !!e.TAVILY_API_KEY,
        OpenRouter: !!selected,
        Inngest: !!e.INNGEST_EVENT_KEY && !!e.INNGEST_SIGNING_KEY,
      },
      cap: e.DAILY_REQUESTS || "20",
      usd: e.DAILY_USD || "0",
    };
  });
}
export type State = Awaited<ReturnType<typeof read>>;
