import { serve } from "inngest/next";
import { client, worker } from "../../../lib/jobs";
import { demo, local, owner } from "../../../lib/db";
const handlers = serve({ client, functions: [worker] });
const guard = (handler: typeof handlers.POST) => (req: Request) =>
  demo || local || !owner || !process.env.INNGEST_SIGNING_KEY
    ? new Response(null, { status: 403 })
    : handler(req as never, {} as never);
export const GET = guard(handlers.GET),
  POST = guard(handlers.POST),
  PUT = guard(handlers.PUT);
