// The demo's "host": a few endpoints on the Vite dev server, running the library on the server side.
import type { IncomingMessage, ServerResponse } from "node:http";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin, type ViteDevServer } from "vite";

const SECRET = "demo-secret-not-for-production";
const ACTION_ID = "claims.create_fnol";

function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => resolve(body === "" ? {} : JSON.parse(body)));
    req.on("error", reject);
  });
}

function host(): Plugin {
  return {
    name: "confirmation-host",
    configureServer(server: ViteDevServer) {
      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
        if (!req.url?.startsWith("/api/")) return next();
        const lib = await server.ssrLoadModule("../src/index.ts");
        const { form } = await server.ssrLoadModule("./src/claim.ts");
        const send = (body: unknown) => {
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify(body));
        };
        if (req.url === "/api/form") {
          // The agent called request_confirmation; the host renders the form from the registered schema.
          const rendered = lib.renderForm(form, lib.basicBinding);
          return send({
            messages: [
              { version: "1.0", createSurface: { surfaceId: "confirm", catalogId: lib.BASIC_CATALOG_ID, components: rendered.components } },
              { version: "1.0", updateDataModel: { surfaceId: "confirm", path: "/", value: rendered.dataModel } },
            ],
          });
        }
        const body = await readJson(req);
        if (req.url === "/api/accept") {
          return send(lib.acceptSubmission({ form, binding: lib.basicBinding, actionId: ACTION_ID, submitted: body.payload, secret: SECRET }));
        }
        if (req.url === "/api/execute") {
          // The target tool: runs only with a payload whose token verifies.
          const ok = typeof body.token === "string" && lib.verifyConfirmation(SECRET, body.token, ACTION_ID, body.payload);
          return send(ok ? { ok: true, claimNumber: "CLM-2026-004211" } : { ok: false, error: "Refused: the confirmation token doesn't match this payload." });
        }
        next();
      });
    },
  };
}

export default defineConfig({ plugins: [react(), host()] });
