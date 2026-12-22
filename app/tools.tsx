import LinkButton from "./link-button";
import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import type { Row } from "../lib/core";
import type { State } from "../lib/db";
import type { SendAction } from "./workspace";
export function download(name: string, value: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([value]));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

type Props = { s: State; send: SendAction; busy: boolean };
function fields(form: HTMLFormElement) {
  return Object.fromEntries(new FormData(form)) as Row;
}
function Password() {
  return (
    <label>
      Admin password
      <input
        type="password"
        required
        name="password"
        autoComplete="current-password"
        maxLength={256}
      />
    </label>
  );
}
export function AgentPicker({ s, send, busy }: Props) {
  return (
    <div className="agentPick">
      {s.selected ? (
        <label>
          Writing agent
          <select
            disabled={busy || s.agents.length === 1}
            value={s.selected.id}
            onChange={(e) => void send("switchAgent", e.target.value)}
          >
            {s.agents.map((a) => (
              <option value={a.id} key={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <p>{s.selected.model}</p>
        </label>
      ) : (
        <p>Connect an OpenRouter key to start writing.</p>
      )}
      <LinkButton href="?page=Profile" btnText="Agents" />
    </div>
  );
}
export function Profile({ s, send, busy }: Props) {
  const [editing, edit] = useState(""),
    [models, setModels] = useState<string[]>([]),
    [loading, load] = useState(false),
    [info, show] = useState(""),
    [issued, issue] = useState(false);
  const current = s.agents.find((a) => a.id === editing);
  async function refresh() {
    load(true);
    show("");
    try {
      const r = await fetch("/api/state", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op: "models", rev: s.rev }),
      });
      const result = await r.json();
      setModels(result.models || []);
      show(
        result.error ||
          (!result.models?.length
            ? "No free models currently match. Try again later."
            : ""),
      );
    } catch {
      show("Could not load models. Check your connection.");
    } finally {
      load(false);
    }
  }
  function start(id: string) {
    edit(id);
    void refresh();
  }
  return (
    <>
      <div className="agentGrid">
        <section className="panel agentList">
          <small>OpenRouter</small>
          <div className="row">
            <h2>Writing agents</h2>
            {s.local && (
              <LinkButton
                className="primary"
                onClick={() => start("new")}
                disabled={busy || !s.adminReady}
              >
                New agent
              </LinkButton>
            )}
          </div>
          <p>
            Each agent pairs a named key with a free model. Switching affects
            new batches and retries.
          </p>
          {s.agents.map((a) => (
            <article key={a.id} className="agentItem">
              <div className="row">
                <strong>{a.name}</strong>
                {a.id === s.selected?.id ? (
                  <b>Selected</b>
                ) : (
                  <LinkButton
                    disabled={busy}
                    onClick={() => send("switchAgent", a.id)}
                  >
                    Select
                  </LinkButton>
                )}
              </div>
              <p>{a.model}</p>
              {s.local && (
                <div className="row">
                  <LinkButton
                    disabled={busy}
                    onClick={() => send("checkAgent", a.id)}
                  >
                    Check key & model
                  </LinkButton>
                  {a.id !== "env" && (
                    <LinkButton
                      disabled={busy || !s.adminReady}
                      onClick={() => start(a.id)}
                    >
                      Edit agent
                    </LinkButton>
                  )}
                </div>
              )}
            </article>
          ))}
          {!s.agents.length && <p>No saved agents.</p>}
          <p>
            Checks verify the key and model listing without sending résumé data.
            Live availability depends on the provider.
          </p>
        </section>
        {s.local ? (
          <section className="panel agentList">
            {editing ? (
              <form
                key={editing}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget,
                    v = fields(form);
                  const remove =
                    (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                      "value",
                    ) === "remove";
                  if (
                    remove &&
                    !confirm("Remove this agent and its saved key?")
                  )
                    return;
                  if (
                    await send(
                      remove ? "removeAgent" : "saveAgent",
                      current?.id || "",
                      { ...v, revision: String(current?.revision || 0) },
                    )
                  ) {
                    form.reset();
                    edit("");
                  }
                }}
              >
                <small>Protected settings</small>
                <h2>{current ? "Edit agent" : "New agent"}</h2>
                <label>
                  Agent name
                  <input
                    name="name"
                    placeholder="My writing agent"
                    defaultValue={current?.name}
                    required
                    maxLength={50}
                  />
                </label>
                <label>
                  OpenRouter key
                  <input
                    name="token"
                    type="password"
                    autoComplete="off"
                    placeholder={
                      current ? "Leave blank to keep saved key" : "sk-or-…"
                    }
                    required={!current}
                  />
                </label>
                <div className="row">
                  <a
                    href="https://openrouter.ai/settings/keys"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Get a key ↗
                  </a>
                  <LinkButton
                    disabled={loading || busy}
                    type="button"
                    onClick={refresh}
                  >
                    Refresh models
                  </LinkButton>
                </div>
                <label>
                  Free model
                  <select
                    key={models.join()}
                    name="model"
                    required
                    defaultValue={
                      current && models.includes(current.model)
                        ? current.model
                        : models.length === 1
                          ? models[0]
                          : ""
                    }
                  >
                    <option value="">
                      {loading ? "Checking compatibility…" : "Choose model"}
                    </option>
                    {models.map((m) => (
                      <option key={m}>{m}</option>
                    ))}
                  </select>
                </label>
                <p role="status">
                  {info ||
                    "Only free endpoints with JSON Schema and zero data retention are listed."}
                </p>
                <Password />
                <div className="row">
                  <LinkButton
                    type="submit"
                    disabled={busy || loading || !models.length}
                    className="primary"
                  >
                    Verify & save
                  </LinkButton>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => edit("")}
                  >
                    Cancel
                  </button>
                  {current && (
                    <button value="remove" formNoValidate disabled={busy}>
                      Remove agent
                    </button>
                  )}
                </div>
              </form>
            ) : (
              <>
                <small>Access control</small>
                <h2>
                  <ShieldCheck />
                  Agent administration
                </h2>
                <p>
                  Anyone using this local workspace can switch agents. Adding,
                  editing or removing keys requires your admin password. Windows
                  encrypts keys for your account.
                </p>
                <details key={String(s.adminReady)} open={!s.adminReady}>
                  <summary>
                    {s.adminReady
                      ? "Change admin password"
                      : "Set up admin password"}
                  </summary>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const form = e.currentTarget;
                      const v = fields(form);
                      if (v.next !== v.repeat) {
                        form
                          .querySelector<HTMLInputElement>("[name=repeat]")
                          ?.setCustomValidity("Passwords must match.");
                        form.reportValidity();
                        return;
                      }
                      if (await send("adminPassword", "", v)) form.reset();
                    }}
                  >
                    {s.adminReady ? (
                      <Password />
                    ) : (
                      <>
                        <LinkButton
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            if (await send("setupCode")) issue(true);
                          }}
                        >
                          {issued
                            ? "Setup code requested"
                            : "Create Windows setup code"}
                        </LinkButton>
                        <p>
                          Open this file in Windows to verify this account.
                          Paste the code below.
                        </p>
                        <code>%LOCALAPPDATA%\SideDoor\agent-setup.txt</code>
                        <label>
                          Setup code
                          <input
                            name="code"
                            type="password"
                            required
                            autoComplete="off"
                          />
                        </label>
                      </>
                    )}
                    <label>
                      New password
                      <input
                        name="next"
                        type="password"
                        required
                        autoComplete="new-password"
                        minLength={12}
                        maxLength={256}
                        placeholder="At least 12 characters"
                        onInput={(e) =>
                          e.currentTarget.form
                            ?.querySelector<HTMLInputElement>("[name=repeat]")
                            ?.setCustomValidity("")
                        }
                      />
                    </label>
                    <label>
                      Confirm password
                      <input
                        name="repeat"
                        type="password"
                        required
                        autoComplete="new-password"
                        onInput={(e) => e.currentTarget.setCustomValidity("")}
                      />
                    </label>
                    <LinkButton className="primary" disabled={busy}>
                      Save admin password
                    </LinkButton>
                  </form>
                </details>
              </>
            )}
          </section>
        ) : (
          <section className="panel">
            A server administrator manages this deployment’s OpenRouter
            configuration.
          </section>
        )}
      </div>
      <details>
        <summary>Workspace data</summary>
        <button
          onClick={() => download("contacts.json", JSON.stringify(s.data))}
        >
          Export
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (confirm("Delete contacts, drafts, résumé and local agents?"))
              void send("delete", "", fields(e.currentTarget));
          }}
        >
          {s.local && <Password />}
          <button disabled={busy || (s.local && !s.adminReady)}>
            Delete workspace
          </button>
        </form>
      </details>
    </>
  );
}
