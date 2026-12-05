# Getting Started

## Install

```sh
npm install @jwcarman/a2ui-schema-form
```

Node 22 or later. The library's runtime dependencies are Ajv, ajv-formats and re2js (a pure-JavaScript RE2, for
schema patterns); it imports `createHmac` and
`timingSafeEqual` from `node:crypto`, which a host outside Node can supply (the live demo aliases them to
`@noble/hashes`).

## 1. Describe the form

A form is the tool's schema, what the agent has so far, and what it knows about each value:

```ts
import type { FormRequest } from "@jwcarman/a2ui-schema-form";

const form: FormRequest = {
  summary: "Files a first notice of loss with your insurer.",
  approveLabel: "Submit claim",
  schema: {
    title: "Report a vehicle claim",
    type: "object",
    required: ["policyNumber", "lossDate", "lossType", "description"],
    properties: {
      policyNumber: { type: "string", title: "Policy number", pattern: "^AU-[0-9]{8}$" },
      lossDate: { type: "string", format: "date", title: "Date of loss" },
      lossType: {
        type: "string",
        title: "What happened",
        oneOf: [
          { const: "collision", title: "Collision" },
          { const: "theft", title: "Theft" },
        ],
      },
      description: { type: "string", title: "Describe what happened", minLength: 20, "x-ui-widget": "textarea" },
    },
  },
  values: { policyNumber: "AU-12345678", lossDate: "2026-12-01", lossType: "collision" },
  meta: {
    "/policyNumber": { source: "lookup", locked: true, note: "From the policy on file" },
    "/lossDate": { source: "inferred", confidence: 0.7, note: 'From "Tuesday"' },
  },
};
```

`meta` is keyed by JSON Pointer and never goes in the schema, so one schema serves every call.

| `meta` field | Effect |
| --- | --- |
| `source` | `user`, `inferred`, `lookup` or `missing`. Shown beside the field. |
| `confidence` | 0 to 1. A value below `lowConfidence` (default 0.6) counts as "to check", and its caption says "please check". |
| `locked` | Shown read-only. The host keeps the prefilled value whatever comes back. On a section (an object), it locks every field inside, as `readOnly` does. A lock at a pointer the schema has no field or section at throws, so a typo can't leave a value editable. |
| `note` | One short line on why: "From the policy on file". |

## 2. Render it

```ts
import { basicBinding, BASIC_CATALOG_ID, renderForm } from "@jwcarman/a2ui-schema-form";

const { components, dataModel, tree } = renderForm(form, basicBinding);
// createSurface with catalogId BASIC_CATALOG_ID, then updateComponents(components) and updateDataModel(dataModel).
```

`renderForm` first checks the schema is inside the subset it renders; outside it, it throws an
`ElicitationSchemaError` listing every problem by `code`. `tree.status` holds the counts the form's status strip shows:
confirmed, to check, missing.

The form's buttons send three events: `accept` (with the payload as `context.payload`), `decline` and `cancel`.

## 3. Accept the answer

When the renderer sends `accept`, check it on the host. The form is the one you kept: never take it back from the
client.

```ts
import { acceptSubmission } from "@jwcarman/a2ui-schema-form";

const result = acceptSubmission({
  form,
  binding: basicBinding,
  actionId: "claims.create_fnol",
  submitted: event.context.payload,
  secret: process.env.CONFIRM_SECRET!,
});

if (result.action === "invalid") {
  // result.errors: [{ pointer, message }]. Show them; nothing runs.
} else {
  // result.content: the validated payload, locked values restored from the original.
  // result.changed: pointers the user changed.
  // result.unreviewed: values to check that came back unchanged (see below).
  // result.token: hand it to whatever runs the tool.
}
```

`acceptSubmission` decodes what the binding encoded, puts locked values back, re-validates with Ajv against the
schema and only then mints the token.

### Guesses approved unchanged

A form is valid as soon as every required field has a value, and an agent's guesses usually fill them. So a user can
approve the form without looking at a single guess. `unreviewed` lists the pointers of the values the form asked the
user to check (an agent's guess, a value below `lowConfidence`, a schema default) that came back unchanged. Locked
values are never listed, since the user can't change them.

Unchanged can mean "checked and agreed" or "never looked": the library can't tell, so the host decides. Accept and
log it, warn the user, or ask again for those fields:

```ts
if (result.action === "accept" && result.unreviewed.length > 0) {
  audit.log("approved unchanged", result.unreviewed); // or refuse, or re-render asking about those fields
}
```

Each field's status is also on the form tree (`node.status`: `confirmed`, `toCheck` or `missing`), the same status
the form's status strip counts.

## 4. Verify before running

The token is an HMAC-SHA256 over the action id and the canonical JSON of the payload. Check it right before the tool
runs:

```ts
import { verifyConfirmation } from "@jwcarman/a2ui-schema-form";

if (!verifyConfirmation(secret, token, "claims.create_fnol", payload)) {
  throw new Error("This payload isn't the one the user approved.");
}
```

Change anything (a date, a key's value, the action id) and it returns `false`. Key order doesn't matter: the JSON is
canonical.

!!! warning "A token can be used again"
    A token proves the user approved this payload for this action. It doesn't expire, and nothing stops the same
    token running the same payload twice: it carries no nonce and no time. Where running twice matters (filing a
    claim, paying), make it one-time on the host:

    - **Bind it to one request.** Put an id the host made for this confirmation into the action id, such as
      `claims.create_fnol#7f3c…`, both when minting and when verifying. A token from another confirmation then
      fails.
    - **Spend it.** Record each token when its tool runs (in the store the host already uses, with the time) and
      refuse one already recorded. Drop records older than the confirmation could live.

## What the subset covers

Everything MCP 2026-07-28 form-mode elicitation allows: strings (`minLength`, `maxLength`, formats `email`, `uri`,
`date`, `date-time`), numbers and integers (`minimum`, `maximum`), booleans, single-select (`enum`, or `oneOf` of
`const` + `title`), multi-select (array of `enum` or `anyOf` of `const` + `title`, with `minItems`/`maxItems`), and
`default` on all of them. Defaults are prefilled and counted as "to check".

Beyond MCP: nested objects (rendered as sections), `pattern`, local `$ref`s (inlined), and the `x-ui-` hints:

| Hint | Effect |
| --- | --- |
| `x-ui-widget` | `textarea`, `radio` or `select` |
| `x-ui-order` | property order on an object |
| `x-ui-group` | groups fields into a section |
| `x-ui-sensitive` | an obscured input; the value is never echoed to the agent. Locked, it shows as `••••••••`, and the value isn't in the components the client gets |
| `x-ui-help` | help text under the field |

Arrays of objects aren't rendered yet.
