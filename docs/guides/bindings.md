# Bindings

The library works in two steps. `buildFormTree` turns the schema, values and meta into a neutral tree of nodes
(text, date, number, toggle, choice, locked, section) with no catalog in it. A **binding** turns each node into
components of one A2UI catalog, the way a Markdown renderer turns an AST into HTML. The core knows no catalog; a
binding knows no JSON Schema.

## The two bindings

`basicBinding` renders for the A2UI v1.0 basic catalog (`BASIC_CATALOG_ID`), so any renderer of that catalog draws
its output unchanged. `chakraBinding(catalogId)` renders for an [a2ui-chakra](https://github.com/jwcarman/a2ui-chakra)
catalog; Chakra catalogs are named by the app, so pass the id your `createSurface` message uses.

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

Both put the schema's constraints on each input as A2UI checks (`required`, `length`, `regex`, `numeric`, `email`,
and "empty, or valid" for optional fields), so the client validates as the user types.

## Encodings

A catalog's component doesn't always hold the payload's own type. The basic catalog has no input that holds a number
(TextField's `number` variant holds a string), and its ChoicePicker always holds a list. A binding says so with an
**encoding**: `encode` turns the payload value into what the component holds, `decode` turns it back, and `schema`
is the held type, for checking a round trip.

`renderForm` encodes the data model; `decodePayload` (and so `acceptSubmission` and `elicitationResult`) decodes the
answer. The basic binding's encodings:

| Field | Held as |
| --- | --- |
| number in a TextField | a string, decoded with the integer or number pattern |
| single choice | a one-item list |
| optional toggle | `false` when untouched, not missing |
| optional multi-select | missing when left empty |

A catalog with typed inputs needs fewer: the Chakra binding keeps only the "not given" ones (`""` for text and single
choices, `null` for an empty number box).

## Text is plain text

The basic catalog's `Text` renders Markdown. Everything that comes from a schema, a server or an agent (title, summary,
labels, notes, values shown as literals) is escaped first, so a server's message can't show a link, an image or
emphasis the user would take for the host's own. Material 3 Expressive's parser ignores backslash escapes inside
`[text](url)`, so `](` is broken too.

It is also put on one line, each line trimmed: every Markdown block (a heading, a `===` underline, a list, a quote, a
code block, a table) starts a line, and a blank line would break out of a binding's `**…**`. Markdown shows a single
line break as a space anyway, so only paragraph breaks are lost.

## Component ids

A field's components are named after its pointer: `/location/city` is `location_city`, its caption
`location_city__caption`. When two pointers read the same (`/a-b` and `/a_b`, two names with no Latin letters, a
property and an `x-ui-group` of one name) or a pointer reads as the frame's `root` or `form`, the later one in form
order gets `_2`, `_3`. A base never holds `__`, so a suffixed id is never another field's.

## Writing a binding

A binding is a plain object:

```ts
import type { Binding } from "@jwcarman/a2ui-schema-form";

export const myBinding: Binding = {
  catalogId: "https://example.com/my-catalog.json",
  nodes: {
    text: (node, ctx) => ctx.add({ id: ctx.id(node.pointer), component: "TextField", label: node.label, value: { "@path": ctx.path(node.pointer) } }),
    // date, number, toggle, choice, locked, section ...
  },
  frame: (tree, fieldIds, ctx) => { /* header, status, the fields, Approve/Decline/Cancel buttons; return the root id */ },
  encoding: (node) => undefined, // identity everywhere
};
```

`ctx.path(pointer)` gives the data-model path (`/payload/location/city`), `ctx.id` a stable component id,
`ctx.render(child)` renders a section's children, and `ctx.add` adds a component. The frame's buttons must send the
`ACCEPT_EVENT`, `DECLINE_EVENT` and `CANCEL_EVENT` events, the accept one with `{ payload: { "@path": PAYLOAD_PATH } }`
as its context.

To check a new binding, run its output through the round-trip test (see [Testing](testing.md)).
