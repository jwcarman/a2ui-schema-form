# a2ui-schema-form

Render a JSON Schema (an MCP tool's `inputSchema`) as an A2UI confirmation form, and check what comes back.
Prototype for the "A2UI Schema-Driven Confirmation Flow" design. Targets MCP 2026-07-28 and A2UI v1.0.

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

## What it renders

Everything MCP 2026-07-28 form-mode elicitation allows, proven field by field in `test/elicitation.test.ts`:
strings (`minLength`, `maxLength`, formats `email`, `uri`, `date`, `date-time`), numbers and integers (`minimum`,
`maximum`), booleans, single-select (`enum`, or `oneOf` of `const` + `title`), multi-select (array of `enum` or
`anyOf` of `const` + `title`, with `minItems`/`maxItems`), and `default` on all of them. Defaults are prefilled and
counted as "to check". Beyond MCP: nested objects, `pattern`, local `$ref`s and the `x-ui-` hints.

## Pieces

| Piece | What it does |
| --- | --- |
| `checkElicitationSchema` | Checks the schema is inside the subset and inlines local `$ref`s. Throws `ElicitationSchemaError` listing every problem with a `code` (`credentialInForm`, `externalRef`, `unsupportedKeyword`, ...). |
| `buildFormTree` | Schema + values + meta -> a neutral tree (text, date, number, toggle, choice, locked, section) with status counts. No catalog. |
| `renderForm` + a `Binding` | The tree -> A2UI components and a data model for one catalog. `chakraBinding(catalogId)` is for an [a2ui-chakra](https://github.com/jwcarman/a2ui-chakra) catalog; `basicBinding` for the A2UI v1.0 basic catalog. |
| `acceptSubmission` | Decodes the accept event, restores locked values from the original, re-validates with Ajv, lists `changed` pointers and mints a token. |
| `confirmationToken` / `verifyConfirmation` | HMAC-SHA256 over the action id and canonical JSON of the payload. |

Event names are MCP's elicitation actions: `accept`, `decline`, `cancel`.

## The round-trip test

`test/roundtrip.test.ts` runs each rendered surface back through
[a2ui-surface-schema](https://github.com/jwcarman/a2ui-surface-schema) and compares what it says the surface holds
with the schema the form came from: every editable field must be held in the type the binding declares, no
constraint may be invented, and the constraints the client can't check are listed, because the host must enforce
them. Any binding can be checked this way.

## Bindings

A binding is one renderer per node kind, a frame (header, status, actions), and optional encodings for a component
that holds another type than the payload. The core knows no catalog; a binding knows no JSON Schema.

| Node | `chakraBinding` | `basicBinding` |
| --- | --- | --- |
| text | TextField (`multiline`, `email`, `password` when `x-ui-sensitive`) | TextField |
| date | DateTimeInput (`date`, `datetime`) | DateTimeInput |
| number | NumberInput (`min`, `max`, `format`) | Slider with both bounds, else TextField `number` (held as a string) |
| toggle | Checkbox | CheckBox |
| choice | RadioGroup up to 6 options, Select past that or with `x-ui-widget: select`; CheckboxGroup for multi | ChoicePicker (single held as a one-item list) |
| locked | disabled TextField holding a literal | lock icon and text |
| section | Fieldset | Card |
| provenance | the input's description | a caption under the field |
| status | three Badges | a caption line |

With the Chakra catalog the round trip leaves only a date's `format` to the host. Its Button takes no checks, so
Approve isn't disabled while invalid: each input shows its errors and the host refuses an invalid payload.

## What the prototype found

- The basic catalog has no number input that holds a number (TextField's `number` variant holds a string), and its
  ChoicePicker always holds a list. The basic binding encodes those two in the data model and `decodePayload` undoes
  it. A catalog with typed inputs (Chakra) won't need encodings.
- With the basic catalog the client can't check a date's `format` (DateTimeInput's value is a plain string) or a
  number's bounds unless it's a Slider. The host's Ajv check catches them.
- Locked values are shown as literal text and kept out of the data model, so the client can't change them at all.

## Not done yet

Arrays of objects, `x-ui-sensitive` handling beyond the obscured TextField, `edited_needs_review`, live updates while
the form is open, the MCP fallback (`InputRequiredResult` with the token in `requestState`), one-time token use,
and a way to disable Approve in the Chakra catalog.

## Demo

`npm install && cd demo && npm install && npm run dev` (the root install is for the library the demo host runs), then open http://localhost:5173. Buttons at the top
switch the kit that renders the same form:

| Kit | Catalog | Binding |
| --- | --- | --- |
| [a2ui-chakra](https://github.com/jwcarman/a2ui-chakra) | its Chakra catalog | `chakraBinding` |
| a2ui-chakra | the v1.0 basic catalog, through its adapters | `basicBinding` |
| A2UI reference (`@a2ui/react` with web_core's basic catalog) | the v1.0 basic catalog | `basicBinding` |
| [Material 3 Expressive](https://www.npmjs.com/package/@language-lit/material3-expressive-a2ui) (community) | the v1.0 basic catalog | `basicBinding` |

Any renderer of the v1.0 basic catalog draws `basicBinding`'s output unchanged. Material 3 Expressive 0.3.0 declares
`@a2ui/web_core` ^0.16.1, so the demo installs with `legacy-peer-deps` (demo/.npmrc) against 0.17; it renders and submits fine. Submitting it sends the accept event to a
small host (Vite middleware) that validates the payload and mints the token. "Agent submits approved payload" runs
the tool. "Agent tries a different date" is refused, because the token doesn't match.

## Development

`npm test`, `npm run test:coverage`, `npm run typecheck`. Until a2ui-surface-schema is on npm, the round-trip test
reads it from a sibling checkout (`../a2ui-surface-schema`).
