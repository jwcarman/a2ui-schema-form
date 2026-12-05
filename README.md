<p align="center">
  <a href="https://jwcarman.github.io/a2ui-schema-form/">
    <img src="https://jwcarman.github.io/a2ui-schema-form/assets/favicon.svg" alt="a2ui-schema-form logo" width="160">
  </a>
</p>

# a2ui-schema-form

[![npm](https://img.shields.io/npm/v/@jwcarman/a2ui-schema-form)](https://www.npmjs.com/package/@jwcarman/a2ui-schema-form)
[![Docs](https://img.shields.io/badge/docs-jwcarman.github.io-3a4bc7)](https://jwcarman.github.io/a2ui-schema-form/)
[![Live demo](https://img.shields.io/badge/live-demo-3a4bc7)](https://jwcarman.github.io/a2ui-schema-form/demo/)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

[![CI](https://github.com/jwcarman/a2ui-schema-form/actions/workflows/ci.yml/badge.svg)](https://github.com/jwcarman/a2ui-schema-form/actions/workflows/ci.yml)
[![CodeQL](https://github.com/jwcarman/a2ui-schema-form/actions/workflows/github-code-scanning/codeql/badge.svg)](https://github.com/jwcarman/a2ui-schema-form/actions/workflows/github-code-scanning/codeql)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/jwcarman/a2ui-schema-form/badge)](https://scorecard.dev/viewer/?uri=github.com/jwcarman/a2ui-schema-form)

[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=jwcarman_a2ui-schema-form&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=jwcarman_a2ui-schema-form)
[![Coverage](https://sonarcloud.io/api/project_badges/measure?project=jwcarman_a2ui-schema-form&metric=coverage)](https://sonarcloud.io/summary/new_code?id=jwcarman_a2ui-schema-form)
[![Maintainability Rating](https://sonarcloud.io/api/project_badges/measure?project=jwcarman_a2ui-schema-form&metric=sqale_rating)](https://sonarcloud.io/summary/new_code?id=jwcarman_a2ui-schema-form)

[![A2UI v1.0](https://img.shields.io/badge/A2UI-v1.0-6f42c1)](https://a2ui.org)
[![MCP 2026-07-28](https://img.shields.io/badge/MCP-2026--07--28-6f42c1)](https://modelcontextprotocol.io)

Render a JSON Schema (an MCP tool's `inputSchema`) as an A2UI confirmation form, and check what comes back.
Targets MCP 2026-07-28 and A2UI v1.0.

**[Documentation](https://jwcarman.github.io/a2ui-schema-form/)** ·
**[Live demo](https://jwcarman.github.io/a2ui-schema-form/demo/)**

The agent never writes UI. It sends data (`values`, plus `meta` saying where each value came from); this library
picks every component from a catalog, deterministically.

```ts
import { acceptSubmission, basicBinding, renderForm, verifyConfirmation } from "@jwcarman/a2ui-schema-form";

const form = { schema: tool.inputSchema, values, meta, summary: "Files a claim with your insurer." };
const { components, dataModel } = renderForm(form, basicBinding); // send as updateComponents + updateDataModel

// When the renderer sends the "accept" event:
const result = acceptSubmission({ form, binding: basicBinding, actionId: "claims.create_fnol", submitted: event.context.payload, secret });
if (result.action === "accept") {
  // later, before running the tool:
  verifyConfirmation(secret, result.token, "claims.create_fnol", payload); // false if anything changed
}
```

MCP form-mode elicitation has its own entry, `@jwcarman/a2ui-schema-form/mcp` (`elicitationForm`,
`elicitationResult`). See the [docs](https://jwcarman.github.io/a2ui-schema-form/) for the guides and the API.

## Demo

The [live demo](https://jwcarman.github.io/a2ui-schema-form/demo/) runs entirely in the page. To run it locally,
with the [Everything reference server](https://www.npmjs.com/package/@modelcontextprotocol/server-everything) over
stdio as well:

```sh
npm install && cd demo && npm install && npm run dev
```

(the root install is for the library the demo host runs), then open http://localhost:5173. Buttons at the top pick a
showcase and the kit that renders it.

- **Tool confirmation**: an agent filled in a tool call and the user confirms it. Submitting sends the accept event to
  a small host that validates the payload and mints the token. "Run approved call" runs the tool; "Agent changes the
  date" is refused, because the token doesn't match.
- **MCP elicitation**: the page is an MCP client. **Claims Desk** (`demo/servers/claimsDesk.ts`) takes whatever the
  agent passes to `file_claim`, elicits the rest in one form with the agent's values as defaults, and validates the
  answer before filing. Locally, the Everything server adds `trigger-elicitation-request`,
  `trigger-multi-step-elicitation` and `trigger-url-elicitation`. The Wire panel shows `input_required`, the
  answers, and the retry.

Kits:

| Kit | Catalog | Binding |
| --- | --- | --- |
| [a2ui-chakra](https://github.com/jwcarman/a2ui-chakra) | its Chakra catalog | `chakraBinding` |
| a2ui-chakra | the v1.0 basic catalog, through its adapters | `basicBinding` |
| A2UI reference (`@a2ui/react` with web_core's basic catalog) | the v1.0 basic catalog | `basicBinding` |
| [Material 3 Expressive](https://www.npmjs.com/package/@language-lit/material3-expressive-a2ui) (community) | the v1.0 basic catalog | `basicBinding` |

Material 3 Expressive 0.3.0 declares `@a2ui/web_core` ^0.16.1, so the demo installs with `legacy-peer-deps`
(demo/.npmrc) against 0.17; it renders and submits fine.

## Development

```sh
npm test               # unit, round-trip and property tests
npm run test:deep      # property tests at 20x the cases
npm run typecheck
npm run test:coverage
```

In `demo/` (run `npx playwright install chromium` once first):

```sh
npm run e2e            # every showcase in every kit, against the dev server
npm run e2e:pages      # the same against the static build the docs site serves
```

The docs site is MkDocs Material (`mkdocs.yml`, `docs/`); its workflow builds the demo into `site/demo/`.
