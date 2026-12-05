// The demo's host: the side that renders forms, checks answers and mints tokens. The page's requests reach it on the
// Vite dev server (vite.config.ts) or, in the docs site's live demo, inside the page itself (src/browserHost.ts).
// The code is the same either way; only how MCP servers are reached differs.
//
// MCP is manual multi-round-trip (2026-07-28): the browser holds requestState and the collected inputResponses
// between rounds; the host keeps only the forms it rendered, so an answer is checked against the schema the server
// sent, never one the browser sends back.
import type { Client } from "@modelcontextprotocol/client";
import type {
  acceptSubmission,
  basicBinding,
  Binding,
  chakraBinding,
  FormRequest,
  renderForm,
  verifyConfirmation,
} from "../../src/index.ts";
import type { ElicitationFormParams, elicitationForm, elicitationResult, FormEvent } from "../../src/mcp.ts";

/** Not a secret anywhere it matters: the demo's host runs in the page on the docs site. */
const SECRET = "demo-secret-not-for-production";
const ACTION_ID = "claims.create_fnol";
/** The demo's Chakra catalog id; the browser defines the catalog under the same id (src/catalog.ts). */
const CHAKRA_CATALOG_ID = "https://a2ui-schema-form.example/demo/chakra/v1";

/** The parts of the library the host uses: the dev server reloads them per request, the page imports them. */
export type HostModules = {
  lib: {
    acceptSubmission: typeof acceptSubmission;
    basicBinding: typeof basicBinding;
    chakraBinding: typeof chakraBinding;
    renderForm: typeof renderForm;
    verifyConfirmation: typeof verifyConfirmation;
  };
  mcp: { elicitationForm: typeof elicitationForm; elicitationResult: typeof elicitationResult };
  form: FormRequest;
};

export type McpServerEntry = {
  label: string;
  description: string;
  tools: readonly { name: string; description: string; arguments: Record<string, unknown> }[];
};

export type HostOptions = {
  /** Called per request, so the dev server picks up edits to the library without a restart. */
  modules: () => Promise<HostModules>;
  servers: Record<string, McpServerEntry>;
  /** Connects to a server in `servers`, once; the host keeps the client. */
  connect: (server: string) => Promise<Client>;
};

type Pending = { form: FormRequest; binding: Binding };

/** Answers one request from the page: its path, query and JSON body in, a JSON-ready value out. */
export type Host = (url: URL, body: Record<string, unknown>) => Promise<unknown>;

export function createHost(options: HostOptions): Host {
  const clients = new Map<string, Promise<Client>>();
  const pending = new Map<string, Pending>();
  const client = (name: string) => {
    let connected = clients.get(name);
    if (connected === undefined) {
      connected = options.connect(name);
      clients.set(name, connected);
    }
    return connected;
  };

  return async (url, body) => {
    const modules = await options.modules();
    const { lib } = modules;
    const binding =
      url.searchParams.get("catalog") === "basic" ? lib.basicBinding : lib.chakraBinding(CHAKRA_CATALOG_ID);
    if (url.pathname.endsWith("/api/form")) {
      // The agent called request_confirmation; the host renders the form from the registered schema.
      const rendered = lib.renderForm(modules.form, binding);
      return { messages: surface("confirm", binding.catalogId, rendered) };
    }
    if (url.pathname.endsWith("/api/accept")) {
      return lib.acceptSubmission({
        form: modules.form,
        binding,
        actionId: ACTION_ID,
        submitted: body.payload,
        secret: SECRET,
      });
    }
    if (url.pathname.endsWith("/api/execute")) {
      // The target tool: runs only with a payload whose token verifies.
      const ok = typeof body.token === "string" && lib.verifyConfirmation(SECRET, body.token, ACTION_ID, body.payload);
      return ok
        ? { ok: true, claimNumber: "CLM-2026-004211" }
        : { ok: false, error: "Refused: the confirmation token doesn't match this payload." };
    }
    try {
      return await mcpRoute(url, body, modules, binding);
    } catch (error) {
      return { kind: "error", message: error instanceof Error ? error.message : String(error) };
    }
  };

  async function mcpRoute(url: URL, body: Record<string, unknown>, { lib, mcp }: HostModules, binding: Binding) {
    if (url.pathname.endsWith("/api/mcp/servers")) {
      return Object.entries(options.servers).map(([id, spec]) => ({
        id,
        label: spec.label,
        description: spec.description,
        tools: spec.tools,
      }));
    }
    if (url.pathname.endsWith("/api/mcp/call")) {
      const connected = await client(String(body.server));
      const params: Record<string, unknown> = { name: body.tool, arguments: body.arguments ?? {} };
      if (body.inputResponses !== undefined) params.inputResponses = body.inputResponses;
      if (body.requestState !== undefined) params.requestState = body.requestState;
      const result = (await connected.callTool(params as never, { allowInputRequired: true })) as Record<
        string,
        unknown
      >;
      if (result.resultType !== "input_required") return { kind: "complete", result };
      const requests = Object.entries(
        result.inputRequests as Record<string, { method: string; params: Record<string, unknown> }>,
      ).map(([key, request]) => {
        if (request.method !== "elicitation/create") return { key, kind: "unsupported", method: request.method };
        if (request.params.mode === "url")
          return { key, kind: "url", message: request.params.message, url: request.params.url };
        const info = connected.getServerVersion() as { title?: string; name?: string } | undefined;
        const form = mcp.elicitationForm(request.params as unknown as ElicitationFormParams, {
          serverName: info?.title ?? info?.name,
        });
        const id = crypto.randomUUID();
        pending.set(id, { form, binding });
        return {
          key,
          kind: "form",
          id,
          message: request.params.message,
          requestedSchema: request.params.requestedSchema,
          messages: surface(`elicit-${id}`, binding.catalogId, lib.renderForm(form, binding)),
        };
      });
      return { kind: "input_required", requestState: result.requestState, requests, raw: result };
    }
    if (url.pathname.endsWith("/api/mcp/answer")) {
      const form = pending.get(String(body.id));
      if (form === undefined)
        return { action: "invalid", errors: [{ pointer: "", message: "This form has expired; call the tool again." }] };
      const answer = mcp.elicitationResult(body.event as FormEvent, form.form, form.binding);
      if (answer.action !== "invalid") pending.delete(String(body.id));
      return answer;
    }
    return { kind: "error", message: `No endpoint ${url.pathname}` };
  }
}

function surface(surfaceId: string, catalogId: string, rendered: { components: unknown; dataModel: unknown }) {
  return [
    { version: "1.0", createSurface: { surfaceId, catalogId, components: rendered.components } },
    { version: "1.0", updateDataModel: { surfaceId, path: "/", value: rendered.dataModel } },
  ];
}
