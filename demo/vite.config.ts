// Two builds. Dev (`npm run dev`): the demo's host runs on the Vite dev server and reaches real MCP servers over
// stdio. Pages (`npm run build:pages`): the host runs in the page, so the demo is static files on the docs site.
import type { IncomingMessage, ServerResponse } from "node:http";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin, type ViteDevServer } from "vite";
import { createHost, type HostModules } from "./host/host.ts";
import { connectStdio, stdioServers } from "./host/stdioServers.ts";

function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => resolve(body === "" ? {} : JSON.parse(body)));
    req.on("error", reject);
  });
}

function devHost(): Plugin {
  return {
    name: "demo-host",
    configureServer(server: ViteDevServer) {
      const host = createHost({
        modules: async (): Promise<HostModules> =>
          ({
            lib: await server.ssrLoadModule("../src/index.ts"),
            mcp: await server.ssrLoadModule("../src/mcp.ts"),
            form: (await server.ssrLoadModule("./src/claim.ts")).form,
          }) as HostModules,
        servers: stdioServers,
        connect: (name) => connectStdio(name, server.config.root),
      });
      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
        if (!req.url?.startsWith("/api/")) return next();
        const url = new URL(req.url, "http://demo");
        const body = req.method === "POST" ? await readJson(req) : {};
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify(await host(url, body)));
      });
    },
  };
}

export default defineConfig(({ mode }) =>
  mode === "pages"
    ? {
        base: "./",
        plugins: [react()],
        // The library imports createHmac and timingSafeEqual from node:crypto; the page gets them from @noble/hashes.
        resolve: { alias: { "node:crypto": fileURLToPath(new URL("./src/browser/nodeCrypto.ts", import.meta.url)) } },
        define: { "import.meta.env.VITE_HOST_IN_PAGE": JSON.stringify("true") },
        build: { outDir: "dist-pages", chunkSizeWarningLimit: 4096 },
      }
    : { plugins: [react(), devHost()] },
);
