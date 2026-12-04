// Claims Desk over stdio: `node servers/claims-desk.ts`. The server itself is claimsDesk.ts.
import { serveStdio, StdioServerTransport } from "@modelcontextprotocol/server/stdio";
import { createClaimsDesk } from "./claimsDesk.ts";

serveStdio(() => createClaimsDesk(), {
  transport: new StdioServerTransport(),
  onerror: (error) => {
    console.error("Transport error:", error);
    process.exitCode = 1;
  },
});
