---
hide:
  - navigation
  - toc
---

<div class="jw-hero" markdown>

# ![](assets/favicon.svg){ .schema-form-hero__mark } a2ui-schema-form

<p class="jw-hero__tagline">Render a JSON Schema as an A2UI confirmation form, and check what comes back.</p>

MCP 2026-07-28 · A2UI v1.0 · JSON Schema 2020-12 · TypeScript

<p class="jw-hero__actions">
  <a class="md-button md-button--primary" href="guides/getting-started/">Get started</a>
  <a class="md-button" href="demo/">Try the live demo</a>
  <a class="md-button" href="https://github.com/jwcarman/a2ui-schema-form">View on GitHub</a>
</p>

</div>

An agent that calls a tool on your behalf has usually guessed some of the arguments. Before it runs, you want to see
them, fix what's wrong and approve. This library turns the tool's `inputSchema` and the agent's values into an
[A2UI](https://a2ui.org) form, and on the way back checks the answer against the same schema.

**The agent never writes UI.** It sends data: `values`, plus `meta` saying where each value came from (the user said
it, it was inferred, looked up, or is missing). The library picks every component from a catalog, deterministically,
so the same schema and values always give the same form.

```ts
import { acceptSubmission, basicBinding, renderForm, verifyConfirmation } from "@jwcarman/a2ui-schema-form";

const form = { schema: tool.inputSchema, values, meta, summary: "Files a claim with your insurer." };
const { components, dataModel } = renderForm(form, basicBinding); // updateComponents + updateDataModel

// The renderer sends the "accept" event:
const result = acceptSubmission({ form, binding: basicBinding, actionId: "claims.create_fnol", submitted: event.context.payload, secret });

// Later, right before the tool runs:
verifyConfirmation(secret, result.token, "claims.create_fnol", payload); // false if anything changed
```

## Two flows

<div class="grid cards" markdown>

-   **Tool confirmation**

    ---

    An agent filled in a tool call. The user checks the agent's guesses, fills what's missing and approves. The host
    re-validates the payload and mints a token bound to exactly those values, so the agent can't change a date
    between approval and execution. [Getting started](guides/getting-started.md)

-   **MCP elicitation**

    ---

    An MCP server asks the user for input mid-call (`elicitation/create`, or an `inputRequests` entry). The
    `/mcp` entry turns the request into a form and the user's answer into the `ElicitResult`.
    [MCP elicitation](guides/mcp-elicitation.md)

</div>

## Any catalog

A **binding** maps the form onto one A2UI catalog: `basicBinding` for the v1.0 basic catalog, which any v1.0 renderer
draws, and `chakraBinding` for an [a2ui-chakra](https://github.com/jwcarman/a2ui-chakra) catalog. The core knows no
catalog, and a binding knows no JSON Schema. [Bindings](guides/bindings.md)

## Checked both ways

Every rendered surface is run back through
[a2ui-surface-schema](https://jwcarman.github.io/a2ui-surface-schema/) to prove it holds every field in the right type
and invents no constraint. Property tests over the whole elicitation subset, with A2UI's own validators on the client
side, prove the client never blocks an answer the host accepts. [Testing](guides/testing.md)

## Live demo

The [demo](demo/) runs in your browser: a claim form in four renderer kits, and an MCP client connected to a
Claims Desk server running in the page ([MCP showcase](demo/?demo=mcp)). Nothing leaves the page.
