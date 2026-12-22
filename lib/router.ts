import { Problem } from "./runtime";

export class BusyProvider extends Problem {
  constructor(readonly seconds: number) {
    super(
      "OpenRouter 429 · Rate limited. Retry after " +
        new Date(Date.now() + seconds * 1000).toISOString() +
        " or switch agents.",
    );
  }
}
export function routerFailure(status: number, wait?: string | null) {
  const seconds = wait && /^\d{1,7}$/.test(wait) ? Number(wait) : 0;
  if (status === 429)
    return new BusyProvider(
      seconds ||
        Math.max(1, Math.ceil((Date.parse(wait || "") - Date.now()) / 1000)) ||
        30,
    );
  const reason: Record<number, string> = {
    400: "The model rejected the request format. Check structured output support.",
    401: "The key was rejected. Replace the key in Agents.",
    402: "The key has insufficient credits or has reached its spending limit.",
    403: "Access denied. Check key permissions and OpenRouter privacy settings.",
    404: "No endpoint matched this model, JSON Schema and zero retention. Check Agents.",
    408: "The model timed out. Check usage before retrying.",
    413: "The request was too large. Shorten the instructions.",
    422: "This model rejected the output schema. Choose a compatible agent.",
    502: "The upstream model failed. Retry later.",
    503: "No matching provider is available. Retry later.",
  };
  return new Problem(
    "OpenRouter " +
      status +
      " · " +
      (reason[status] || "Request failed. Check the agent or retry later."),
  );
}
export async function routerRequest(
  path: string,
  token?: string,
  body?: object,
) {
  let res: Response;
  try {
    res = await fetch("https://openrouter.ai/api/v1/" + path, {
      method: body ? "POST" : "GET",
      cache: "no-store",
      redirect: "error",
      headers: {
        ...(token ? { Authorization: "Bearer " + token } : {}),
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(body ? 90000 : 12000),
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch (err) {
    throw new Problem(
      err instanceof Error && /Timeout|Abort/.test(err.name)
        ? "OpenRouter timed out. Check usage before retrying."
        : "Could not reach OpenRouter. Check your network.",
    );
  }
  if (!res.ok) throw routerFailure(res.status, res.headers.get("Retry-After"));
  const d = await res.json().catch(() => null);
  if (!d) throw new Problem("OpenRouter returned an unreadable response.");
  if (d.error) throw routerFailure(Number(d.error.code) || 502);
  return d;
}
type Endpoint = {
  model_id: string;
  pricing?: { prompt?: string; completion?: string };
  supported_parameters?: string[];
};
export async function compatibleModels() {
  const { data } = await routerRequest("endpoints/zdr");
  if (!Array.isArray(data))
    throw new Problem("Unable to read the OpenRouter model list.");
  return [
    ...new Set(
      (data as Endpoint[])
        .filter(
          (e) =>
            e.model_id?.endsWith(":free") &&
            Number(e.pricing?.prompt) === 0 &&
            Number(e.pricing?.completion) === 0 &&
            e.supported_parameters?.includes("structured_outputs") &&
            e.supported_parameters.includes("response_format"),
        )
        .map((e) => e.model_id),
    ),
  ].sort();
}
export async function verifyAgent(token: string, model: string) {
  if (!/^sk-or-[A-Za-z0-9_-]{16,256}$/.test(token))
    throw new Problem("Enter a valid OpenRouter key.");
  const info = await routerRequest("key", token);
  if (!info.data) throw new Problem("OpenRouter could not verify this key.");
  if (!(await compatibleModels()).includes(model))
    throw new Problem(
      "Key accepted. Model lacks a free endpoint with JSON Schema and zero retention. Refresh models in Agents.",
    );
}
export async function completion(token: string, body: object) {
  const data = await routerRequest("chat/completions", token, body);
  const choice = data.choices?.[0];
  if (choice?.error) throw routerFailure(Number(choice.error.code) || 502);
  if (choice?.finish_reason === "length")
    throw new Problem(
      "The model stopped before completing the email. Retry with a shorter brief.",
    );
  const raw = choice?.message?.content;
  if (typeof raw !== "string" || !raw.trim())
    throw new Problem("The model returned no email. Check the selected agent.");
  try {
    return JSON.parse(
      raw.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi, ""),
    );
  } catch {
    throw new Problem(
      "The model returned invalid JSON. Check structured output support.",
    );
  }
}
