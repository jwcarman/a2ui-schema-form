// What both hosts share about MCP servers: the client's options, and Claims Desk's entry in the server list.
import type { ClientOptions } from "@modelcontextprotocol/client";
import type { McpServerEntry } from "./host.ts";

/** Manual mode: input_required comes back to the host instead of to registered handlers. */
export const CLIENT_OPTIONS: ClientOptions = {
  capabilities: { elicitation: { form: {}, url: {} } },
  inputRequired: { autoFulfill: false },
  versionNegotiation: { mode: "auto" },
};

export const CLAIMS_DESK: McpServerEntry = {
  label: "Claims Desk",
  description: "Our example (servers/claimsDesk.ts): files a claim, asking for what the agent didn't know.",
  tools: [
    // What an agent might know from the chat: the rest is asked for.
    {
      name: "file_claim",
      description: "Called with what an agent knew from the chat.",
      arguments: { lossType: "collision", description: "Rear-ended at a stop light on Main St.", vehicles: 2 },
    },
  ],
};
