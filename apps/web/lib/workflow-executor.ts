import { pool, serviceQuery } from "./db";

/**
 * Minimal code-only workflow executor.
 *
 * A workflow version stores a linear step list under `graph.steps`. Each step
 * is `{ id, type, config }`; the executor runs them in order, carrying a
 * mutable `state` object between steps. Branching is intentionally omitted —
 * add it when there's a real customer use case we can't solve with linear.
 *
 * Supported step types:
 *   - log            : append `config.message` to the trace (template-rendered)
 *   - http.request   : GET/POST a URL, bind the response under state[config.bind]
 *   - agent.ask      : call the agent service's /v1/chat for an employee
 *   - sleep          : pause briefly (ms, max 10s)
 *
 * Every step writes a trace entry with input/output/latency/error so the run
 * page can show exactly what happened.
 */

interface Step {
  id: string;
  type: "log" | "http.request" | "agent.ask" | "sleep";
  config: Record<string, unknown>;
}

interface Graph {
  steps: Step[];
}

interface TraceEntry {
  step_id: string;
  type: string;
  started_at: string;
  finished_at: string;
  latency_ms: number;
  ok: boolean;
  output?: unknown;
  error?: string;
}

const MAX_STEPS = 50;
const MAX_HTTP_BODY = 50_000;

/** Entry point: run a workflow by id, optionally with a trigger payload. */
export async function runWorkflow(args: {
  organizationId: string;
  workflowId: string;
  triggerSource?: string;
  triggerPayload?: Record<string, unknown>;
}): Promise<{ executionId: string; status: "succeeded" | "failed"; error?: string }> {
  const client = await pool.connect();
  let executionId = "";
  try {
    await client.query("begin");
    await client.query("select set_config('app.organization_id', $1, true)", [args.organizationId]);

    const wf = await client.query<{
      id: string; current_version_id: string | null; status: string;
    }>(
      "select id, current_version_id, status from workflows where id = $1 and organization_id = $2",
      [args.workflowId, args.organizationId],
    );
    if (!wf.rows[0]) { await client.query("rollback"); throw new Error("workflow_not_found"); }
    if (wf.rows[0].status !== "active") { await client.query("rollback"); throw new Error("workflow_not_active"); }
    const versionId = wf.rows[0].current_version_id;
    if (!versionId) { await client.query("rollback"); throw new Error("workflow_has_no_version"); }

    const ver = await client.query<{ graph: Graph }>(
      "select graph from workflow_versions where id = $1",
      [versionId],
    );
    const graph = ver.rows[0]?.graph;

    const exec = await client.query<{ id: string }>(
      `insert into workflow_executions
         (organization_id, workflow_id, version_id, trigger_source, trigger_payload, status, started_at)
       values ($1, $2, $3, $4, $5, 'running', now())
       returning id`,
      [
        args.organizationId,
        args.workflowId,
        versionId,
        args.triggerSource ?? "manual",
        JSON.stringify(args.triggerPayload ?? {}),
      ],
    );
    executionId = exec.rows[0].id;
    await client.query("commit");

    const state: Record<string, unknown> = {
      trigger: args.triggerPayload ?? {},
    };
    const trace: TraceEntry[] = [];
    let runError: string | undefined;

    try {
      const steps = (graph?.steps ?? []).slice(0, MAX_STEPS);
      for (const step of steps) {
        const started = Date.now();
        const entry: TraceEntry = {
          step_id: step.id,
          type: step.type,
          started_at: new Date(started).toISOString(),
          finished_at: "",
          latency_ms: 0,
          ok: false,
        };
        try {
          const output = await runStep(step, state, args.organizationId);
          entry.output = output;
          entry.ok = true;
          if (step.config.bind && typeof step.config.bind === "string") {
            state[step.config.bind] = output;
          }
        } catch (e) {
          entry.ok = false;
          entry.error = e instanceof Error ? e.message : String(e);
          entry.finished_at = new Date().toISOString();
          entry.latency_ms = Date.now() - started;
          trace.push(entry);
          runError = entry.error;
          break;
        }
        entry.finished_at = new Date().toISOString();
        entry.latency_ms = Date.now() - started;
        trace.push(entry);
      }
    } finally {
      await serviceQuery(
        `update workflow_executions
            set status = $1, node_trace = $2::jsonb, finished_at = now(), error = $3
          where id = $4`,
        [
          runError ? "failed" : "succeeded",
          JSON.stringify(trace),
          runError ?? null,
          executionId,
        ],
      );
    }

    return { executionId, status: runError ? "failed" : "succeeded", error: runError };
  } catch (e) {
    try { await client.query("rollback"); } catch { /* no-op */ }
    throw e;
  } finally {
    client.release();
  }
}

async function runStep(step: Step, state: Record<string, unknown>, organizationId: string): Promise<unknown> {
  switch (step.type) {
    case "log": {
      const msg = template(String(step.config.message ?? ""), state);
      return { message: msg };
    }
    case "sleep": {
      const ms = clamp(Number(step.config.ms ?? 100), 0, 10_000);
      await new Promise((r) => setTimeout(r, ms));
      return { slept_ms: ms };
    }
    case "http.request": {
      const method = String(step.config.method ?? "GET").toUpperCase();
      const url = template(String(step.config.url ?? ""), state);
      if (!/^https?:\/\//.test(url)) throw new Error("http.request: url must be http(s)");
      const headers = (step.config.headers && typeof step.config.headers === "object")
        ? Object.fromEntries(Object.entries(step.config.headers as Record<string, unknown>)
            .map(([k, v]) => [k, template(String(v), state)]))
        : undefined;
      const body = step.config.body !== undefined
        ? template(String(step.config.body), state)
        : undefined;
      const r = await fetch(url, { method, headers, body });
      const text = (await r.text()).slice(0, MAX_HTTP_BODY);
      let json: unknown = undefined;
      try { json = JSON.parse(text); } catch { /* keep text */ }
      return { status: r.status, ok: r.ok, body: json ?? text };
    }
    case "agent.ask": {
      const employeeId = String(step.config.employee_id ?? "");
      const prompt = template(String(step.config.prompt ?? ""), state);
      if (!employeeId || !prompt) throw new Error("agent.ask: employee_id and prompt required");
      const agentUrl = process.env.AGENT_SERVICE_URL ?? "http://localhost:8001";
      const secret = process.env.AGENT_SERVICE_SHARED_SECRET;
      if (!secret) throw new Error("AGENT_SERVICE_SHARED_SECRET missing");
      const r = await fetch(`${agentUrl}/v1/chat`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-agent-key": secret },
        body: JSON.stringify({
          organization_id: organizationId,
          employee_id: employeeId,
          channel: "internal",
          messages: [{ role: "user", content: prompt }],
        }),
      });
      if (!r.ok) throw new Error(`agent.ask: ${r.status} ${(await r.text()).slice(0, 200)}`);
      return { reply: (await r.text()).slice(0, 10_000) };
    }
    default:
      throw new Error(`unknown step type: ${(step as { type: string }).type}`);
  }
}

/** Resolve `{{path.to.value}}` against state. Unknown paths render as empty. */
function template(s: string, state: Record<string, unknown>): string {
  return s.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_m, path: string) => {
    const parts = path.split(".");
    let cur: unknown = state;
    for (const p of parts) {
      if (cur && typeof cur === "object" && p in (cur as Record<string, unknown>)) {
        cur = (cur as Record<string, unknown>)[p];
      } else { return ""; }
    }
    if (cur == null) return "";
    if (typeof cur === "object") return JSON.stringify(cur);
    return String(cur);
  });
}

function clamp(n: number, lo: number, hi: number): number {
  if (Number.isNaN(n)) return lo;
  return Math.max(lo, Math.min(hi, n));
}
