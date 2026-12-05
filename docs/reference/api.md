# API

Two entry points: `@jwcarman/a2ui-schema-form` and `@jwcarman/a2ui-schema-form/mcp`.

## `@jwcarman/a2ui-schema-form`

### Rendering

#### `renderForm(request, binding): RenderedForm`

Checks the schema, builds the form tree and renders it through the binding. Throws `ElicitationSchemaError` when the
schema is outside the subset.

| `RenderedForm` | |
| --- | --- |
| `tree` | the `FormTree` |
| `components` | the components of an `updateComponents` message; the first is the root |
| `dataModel` | `{ payload }`, the initial data model of an `updateDataModel` message |

#### `FormRequest`

| Field | |
| --- | --- |
| `schema` | the JSON Schema (an MCP tool's `inputSchema`, an elicitation's `requestedSchema`) |
| `values` | the payload so far; partial is fine |
| `meta?` | `Meta`: per-value metadata keyed by JSON Pointer |
| `title?` | defaults to the schema's `title`, then "Please confirm" |
| `summary` | one or two sentences on what happens on approve |
| `approveLabel?` | defaults to "Approve" |
| `lowConfidence?` | values with a `confidence` below this count as "to check", and are marked `lowConfidence`; default 0.6 |

#### `checkElicitationSchema(schema, options?): CheckedSchema`

Checks a schema against the subset and inlines its local `$ref`s. Returns `{ schema, problems }`. With
`{ problems: "collect" }` it returns problems instead of throwing.

#### `buildFormTree(request): FormTree`

The neutral tree for a checked schema: `{ title, summary, approveLabel, status, fields }`, where `status` is
`{ confirmed, toCheck, missing }` and `fields` are `FormNode`s.

#### `decodePayload(tree, binding, held): Record<string, unknown>`

Turns the data model's payload back into the schema's types, undoing the binding's encodings.

### The host's side

#### `acceptSubmission(request): AcceptResult`

For a tool confirmation. `request` is `{ form, binding, submitted, actionId, secret }`. Decodes, restores locked
values, re-validates with Ajv and mints the token.

- `{ action: "accept", content, changed, unreviewed, token }`: `changed` lists the pointers the user changed
  (from what the form showed: an unset toggle that comes back `false` isn't changed); `unreviewed` lists the values to check (an agent's guess, a low-confidence value, a schema default) that came back
  unchanged, never a locked one. The host decides what to do with them.
- `{ action: "invalid", errors }`: `errors` are `{ pointer, message }`.

#### `checkSubmission(request): SubmissionResult`

The same without a token (`{ form, binding, submitted }`): `{ action: "accept", content, changed, unreviewed }` or
`invalid`, for flows where no agent holds the values between approval
and use.

#### `confirmationToken(secret, actionId, payload): string`

HMAC-SHA256 over `{ actionId, payload }` as canonical JSON, base64url.

#### `verifyConfirmation(secret, token, actionId, payload): boolean`

True only when the token was minted for exactly this action and payload. Constant-time comparison.

#### `canonicalJson(value): string`

JSON with object keys sorted and `undefined` members dropped.

### Bindings

| Export | |
| --- | --- |
| `basicBinding` | the binding for the A2UI v1.0 basic catalog |
| `BASIC_CATALOG_ID` | that catalog's id |
| `chakraBinding(catalogId)` | the binding for an a2ui-chakra catalog with that id |
| `Binding`, `BindingContext`, `Encoding`, `SurfaceComponent` | for writing a binding (see [Bindings](../guides/bindings.md)) |

### Constants

| Constant | Value |
| --- | --- |
| `ACCEPT_EVENT` | `"accept"` |
| `DECLINE_EVENT` | `"decline"` |
| `CANCEL_EVENT` | `"cancel"` |
| `PAYLOAD_PATH` | `"/payload"`: where the payload lives in the data model |

### Errors

#### `ElicitationSchemaError`

Thrown when a schema is outside the subset. `problems` lists every `SchemaProblem`: `{ code, at, message }`, `at`
being a JSON Pointer into the schema.

| Code | |
| --- | --- |
| `notAnObject` | the root isn't an object with properties |
| `reservedName` | a property named `__proto__`, which JavaScript objects treat specially |
| `notASchema` | a property that is `true`, `false` or anything else but a schema object |
| `invalidValue` | a keyword's value of the wrong kind: `pattern: "("` or one with lookaround or backreferences (the host runs patterns with RE2), `required: "a"`, `minLength: "5"`, `multipleOf: 0`, `enum: []` |
| `unsupportedKeyword` | a keyword outside the subset |
| `unsupportedType` | a type outside string, number, integer, boolean, object, array; or an array that isn't of choices |
| `unsupportedFormat` | a format other than `date`, `date-time`, `email`, `uri` |
| `unsupportedChoice` | non-string `enum` values or `enumNames`, or a `oneOf` / `anyOf` that isn't a list of options with nothing but a string `const` and `title` |
| `externalRef` | a `$ref` that isn't into `#/$defs/` |
| `unknownRef` | a `$ref` naming nothing in `$defs` |
| `recursiveRef` | a `$ref` that refers to itself |
| `refConflict` | a constraint beside a `$ref` that the target has with another value (others beside it are merged in) |
| `credentialInForm` | `writeOnly: true` or `format: password`: collect credentials with URL-mode elicitation |
| `unknownWidget` | an `x-ui-widget` other than `textarea`, `radio`, `select` |
| `orderNotAList` | an `x-ui-order` that isn't a list of property names |
| `orderUnknownProperty` | `x-ui-order` names a property that doesn't exist |
| `requiredUnknownProperty` | `required` names a property that doesn't exist (also on an object with no `properties`) |

### Types

`JsonSchema`, `Source`, `ValueMeta`, `Meta`, `SchemaProblem`, `SchemaProblemCode`, `ChoiceOption`, `FieldNode` (each
with a `status`: `FieldStatus`, one of `confirmed`, `toCheck`, `missing`), `FieldStatus`,
`SectionNode`, `FormNode`, `FormStatus`, `FormTree`, `FormRequest`, `RenderedForm`, `CheckOptions`, `CheckedSchema`,
`AcceptRequest`, `AcceptResult`, `SubmissionRequest`, `SubmissionResult`, `SubmissionErrors`.

## `@jwcarman/a2ui-schema-form/mcp`

#### `elicitationForm(params, options?): FormRequest`

The form for a form-mode elicitation request. `params` is `{ mode?, message, requestedSchema }`; throws on a non-form
mode. Options: `serverName` (the heading becomes "*serverName* needs your input") and `approveLabel` (default
"Submit").

#### `elicitationResult(event, form, binding): ElicitationResult | SubmissionErrors`

`event` is `{ name, context? }`. Returns `{ action: "accept", content }`, `{ action: "decline" }`,
`{ action: "cancel" }`, or `{ action: "invalid", errors }` when accept fails validation. Throws on an event name
that isn't one of the three.

#### Types

`ElicitationFormParams`, `ElicitationResult`, `FormEvent`, `ElicitationFormOptions`.
