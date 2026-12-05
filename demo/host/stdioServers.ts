// The MCP servers the dev server's host talks to, each spawned over stdio on first use and kept for the dev server's
// life: the MCP project's reference server, unchanged, and ours.
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type { McpServerEntry } from "./host.ts";
import { CLAIMS_DESK, CLIENT_OPTIONS } from "./servers.ts";

const SERVERS = {
  everything: {
    label: "Everything",
    description: "The MCP project's reference server, unchanged.",
    args: ["node_modules/@modelcontextprotocol/server-everything/dist/index.js", "stdio"],
    tools: [
      {
        name: "trigger-elicitation-request",
        description: "One form with every field type the spec allows.",
        arguments: {},
      },
      {
        name: "trigger-multi-step-elicitation",
        description: "Two questions in two rounds, carried by requestState.",
        arguments: {},
      },
      {
        name: "trigger-url-elicitation",
        description: "URL mode: not a form, the user opens a link.",
        arguments: { url: "https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation" },
      },
    ],
  },
  claimsDesk: { ...CLAIMS_DESK, args: ["servers/claims-desk.ts"] },
} as const;

export const stdioServers: Record<string, McpServerEntry> = SERVERS;

export async function connectStdio(name: string, cwd: string): Promise<Client> {
  const spec = SERVERS[name as keyof typeof SERVERS];
  if (spec === undefined) throw new Error(`No MCP server named ${name}.`);
  const client = new Client({ name: "a2ui-schema-form-demo", version: "0.0.0" }, CLIENT_OPTIONS);
  await client.connect(
    new StdioClientTransport({ command: process.execPath, args: [...spec.args], cwd, stderr: "ignore" }),
  );
  return client;
}
