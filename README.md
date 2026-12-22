# SideDoor

Personal bulk email drafting with résumé retrieval, OpenRouter and a single-recipient Gmail handoff.

## Use on this PC

Open http://127.0.0.1:3000/?page=Compose. The Windows workspace uses LOCAL_WORKSPACE=true and DEMO=false with a loopback PostgreSQL URL. It runs in development only. It does not require a Clerk login. Local users or processes that can access the server can access your workspace and initiate generation. Use a trusted computer and never expose this server through a tunnel or proxy.

1. Upload a text-based PDF, LaTeX source (.tex or .latex), or TXT résumé. You can also paste text or source. For pasted LaTeX, click Convert LaTeX to text. Review the extraction and add your sign-off. Saving a replacement archives unsent drafts. The original file stays in the browser.
2. Open Contacts for a blank CSV, a downloadable 30-person example and a prompt to format an existing list. Use one row per person. Repeat the company, website and city for coworkers. Map contact_title to the recipient’s current job and target_role to the position you want. Check sample values, correct any issues in the preview, then confirm the import. Only new contacts are preselected. Importing costs no AI requests.
3. In Settings, open Agent administration. Create a setup code, read %LOCALAPPDATA%/SideDoor/agent-setup.txt on this Windows account and use it once to set a password. Create a named OpenRouter agent with a key and one of the listed free models. Agents can be selected on Compose or Drafts. The admin password protects agent edits and workspace deletion. Keys are protected by Windows DPAPI, with ciphertext in Postgres. The original Personal agent reads its legacy openrouter.dpapi file until edited. Run pnpm migrate before upgrading. Hosted deployments use the server-managed environment agent.
4. On Compose, choose a company, team or individual in Tree, or use Table to scan and edit contacts. Filters keep existing selections. Check Selected only or Clear selection before starting a different batch. Write your instructions, choose how drafts are shared, then check the request count before generating. With the same target role and opportunity, 10 recruiters and 20 engineers at one company use two requests in By audience, one in By company or 30 in Individual. Different job targets stay separate. Contacts without a company get individual requests. Greetings are added locally and each draft is independently editable. If the batch exceeds the remaining DAILY_REQUESTS limit (default 20), reduce the selection or change grouping. Queued work keeps its agent and revision. Retry uses the agent currently selected. Check key & model verifies authentication and the free structured-output endpoint listing. A busy provider can still return 429. Wait for the specified interval before retrying. Leave the local server running while the queue works. Check blocked jobs before retrying.
5. Review each email in Drafts. Send via Gmail approves the saved version and opens Gmail with one recipient, subject and body. Attach the résumé yourself if needed. Send in Gmail, then click Mark sent in SideDoor. If a popup is blocked, use the copy controls.

## Résumé parsing

The browser reads files up to 5 MiB, 20 PDF pages, 250,000 source characters and 60,000 extracted characters. PDF.js uses the compatibility worker. If text reaches the right edge, the browser checks a widened in-memory copy for clipped words. Review any recovered text before saving. Scans require pasted text or a source file. The source parser handles common résumé macros and nested formatting without executing TeX or opening external files. For complex custom macros and multi-file projects, prefer the compiled PDF.

## Retrieval

PostgreSQL stores versioned, owner-scoped text passages and sparse term vectors in resume_vectors. The server weights terms by inverse document frequency and ranks passages by cosine similarity for each draft group and writing brief. It sends at most three excerpts to OpenRouter. This is lexical retrieval. Synonyms without shared terms can be missed. The model must return a supporting quote from a retrieved passage. Read the draft to catch unsupported claims. There is no web research or company discovery step in this flow.

## Local development

Use Node 22 and pnpm 10. Copy .env.example to .env.local and supply the pooled DATABASE_URL and direct DIRECT_DATABASE_URL. Set LOCAL_WORKSPACE=true for a trusted Windows development machine or configure Clerk for hosted access. Keep DEMO=false for personal use.

~~~sh
pnpm install --frozen-lockfile
pnpm migrate
pnpm dev
~~~

## Checks

Run pnpm lint, pnpm typecheck, pnpm test and pnpm build. The pnpm test:bulk integration suite uses a random test owner on a migrated loopback PostgreSQL database, mocks OpenRouter and checks the Gmail URL without opening Gmail. Run pnpm exec playwright install chromium then pnpm e2e with the local server running. CHROME_PATH can select an installed Chromium executable. The legacy stress test is skipped outside an explicit disposable DEMO=true environment and resets only demo data.

## Vercel checklist

1. Use a private repository. Import only this folder. Keep .env.local, logs, Postgres files and exports off Git and Vercel. Set the framework to Next.js, Node 22, pnpm install --frozen-lockfile and pnpm build. Use separate preview credentials, databases and Inngest environments. Disable preview access unless testing with fictional data.
2. Create an isolated Neon database. Set DATABASE_URL to its pooled TLS connection string and DIRECT_DATABASE_URL to its direct TLS URL for migration only. Review migration.sql, take a branch or backup, then run pnpm migrate against that target once. Keep the direct credential outside the runtime if possible. Check [Neon quotas](https://neon.com/pricing) and [Vercel function limits](https://vercel.com/docs/functions/limitations) for the selected plans.
3. Enable Google in Clerk, restrict sign-ups, register the exact HTTPS domain and configure NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY. Sign in as the owner, copy the exact user ID from Clerk into OWNER_CLERK_USER_ID and redeploy. Leave DEMO false. Verify an incognito visitor and a different user cannot get /api/state. Never use a client's email address for authorization.
4. Configure INNGEST_EVENT_KEY and INNGEST_SIGNING_KEY. Register https://YOUR-DOMAIN/api/inngest using the [Inngest Vercel guide](https://www.inngest.com/docs/deploy/vercel). Verify signed sync, a synthetic job and the queue after closing the tab. Unsigned requests must fail. A dispatch failure leaves pending work. Resume from the jobs panel after checking the provider dashboard.
5. Set OPENROUTER_API_KEY and pin OPENROUTER_MODEL to a specific :free model supporting [structured output](https://openrouter.ai/docs/guides/features/structured-outputs), zero retention and no data collection. No paid model fallback. Check [rate limits](https://openrouter.ai/docs/api/reference/limits). Profile reports configuration presence only. Validate generation with fictional inputs and check the actual cost dashboard before processing real rows.
6. Use one production HTTPS URL on both devices. Check the owner ID, denied clipboard fallback, edit conflicts and manual status changes. No installation is needed. Roll back by pausing jobs, restoring the previous Vercel deployment, reverting environment changes and reconnecting to the matching Neon backup. Check outstanding calls before retrying.

### Restart the prepared Windows workspace

The development machine has a local Postgres cluster in the ignored .pgdata directory. If the database has stopped, run this in PowerShell from the project root. Skip the first command when PostgreSQL is already running.

~~~powershell
.\.pgbin\package\native\bin\pg_ctl.exe start -D .pgdata -o "-p 55439 -h 127.0.0.1" -l pg.log
pnpm.cmd dev
~~~

Stop the dev server with Ctrl+C and use the same pg_ctl.exe with stop -D .pgdata to stop the local database. Do not copy the cluster or its credentials to a deployment.
