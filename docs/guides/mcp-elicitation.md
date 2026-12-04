# MCP Elicitation

An MCP server can ask the user for input in the middle of a tool call. In MCP 2026-07-28 that arrives as an
`inputRequests` entry with method `elicitation/create` (or, from 2025-era servers, as an `elicitation/create`
request). In form mode it carries a `message` and a `requestedSchema`.

`@jwcarman/a2ui-schema-form/mcp` turns that request into a form, and the form's event into the `ElicitResult` you send
back. It uses the spec's wire shapes and needs no MCP SDK.

```ts
import { basicBinding, renderForm } from "@jwcarman/a2ui-schema-form";
import { elicitationForm, elicitationResult } from "@jwcarman/a2ui-schema-form/mcp";

const form = elicitationForm(request.params, { serverName: "Claims Desk" });
const { components, dataModel } = renderForm(form, basicBinding); // send to the renderer

// When the user acts on the form:
const result = elicitationResult(event, form, basicBinding);
if (result.action === "invalid") {
  // show result.errors; send nothing to the server yet
} else {
  // accept (with re-validated content), decline or cancel: the inputResponses entry for the retry
}
```

## The form

`elicitationForm` makes:

- **the heading** from `serverName` ("Claims Desk needs your input"), else the schema's `title`, else "Input
  requested". MCP asks clients to make clear which server wants the input, so pass the server's title or name from
  its `serverInfo`.
- **the summary** from the server's `message`, escaped as plain text so the server can't show a link or an image as
  if it were the host's.
- **the values** from the schema's `default`s; they count as "to check".
- **the button** "Submit" (`approveLabel` changes it): the user is answering a server, not approving an action.

Legacy `enumNames` labels are read. URL-mode requests aren't forms: `elicitationForm` throws on them, so open the URL
instead.

## The answer

`elicitationResult` maps the form's three events onto MCP's three actions:

| Event | Result |
| --- | --- |
| `accept` | `{ action: "accept", content }`, after re-validating against `requestedSchema` |
| `decline` | `{ action: "decline" }` |
| `cancel` | `{ action: "cancel" }` |

When accept fails validation the result is `{ action: "invalid", errors }`. Don't send that: show the errors and let
the user fix them.

## Why not `callMcpTool`

The A2UI MCP catalog has a `callMcpTool` action, and it's tempting to wire Approve straight to it. Don't: that calls
the server from the client and skips the host's re-validation, and for a tool confirmation it also skips the token.
The buttons send events to the host; the host decides what reaches the server.

## Why no token

In a tool confirmation the agent holds the approved values between approval and execution, so a token proves it
didn't change them. In elicitation the client answers the server directly: no agent holds the values in between, so
there's nothing for a token to protect. `elicitationResult` uses `checkSubmission`, which validates without minting
one.

## Try it

The [MCP showcase](../../demo/?demo=mcp) in the live demo connects to **Claims Desk**, a small server that takes
whatever values the agent passes to `file_claim`, elicits the rest in one form with the agent's values as defaults,
and validates the answer before filing. Run the demo locally (`npm run dev` in `demo/`) to also reach the
[Everything reference server](https://www.npmjs.com/package/@modelcontextprotocol/server-everything) over stdio,
including its multi-step and URL-mode elicitations.
