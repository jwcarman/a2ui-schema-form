// The host in the page, for the docs site's live demo: the same host the dev server runs (host/host.ts), with Claims
// Desk served in the page too, through the MCP SDK's web-standard handler. The reference server needs Node, so it is
// only in the local demo.
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { acceptSubmission, basicBinding, chakraBinding, renderForm, verifyConfirmation } from "../../../src/index";
import { elicitationForm, elicitationResult } from "../../../src/mcp";
import { createHost } from "../../host/host";
import { CLAIMS_DESK, CLIENT_OPTIONS } from "../../host/servers";
import { createClaimsDesk } from "../../servers/claimsDesk";
import { form } from "../claim";

const claimsDesk = createMcpHandler(() => createClaimsDesk());

export const host = createHost({
  modules: async () => ({
    lib: { acceptSubmission, basicBinding, chakraBinding, renderForm, verifyConfirmation },
    mcp: { elicitationForm, elicitationResult },
    form,
  }),
  servers: { claimsDesk: CLAIMS_DESK },
  connect: async () => {
    const client = new Client({ name: "a2ui-schema-form-demo", version: "0.0.0" }, CLIENT_OPTIONS);
    // Requests to this URL never leave the page: the transport's fetch is the server's handler.
    const transport = new StreamableHTTPClientTransport(new URL("https://claims-desk.invalid/mcp"), {
      fetch: (input, init) => claimsDesk.fetch(new Request(input, init)),
    });
    await client.connect(transport);
    return client;
  },
});
