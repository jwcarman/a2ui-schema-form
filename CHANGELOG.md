# Changelog

All notable changes to this project are documented in this file. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/). Before 1.0, a minor version may change the API.

## [Unreleased]

## [0.3.0] - 2026-12-05

### Security

- **A locked `x-ui-sensitive` value was sent to the client in the clear**, in the component that shows it. Both
  bindings now show `••••••••` (always eight: the mask doesn't tell the length) and leave the value out; the host
  restores it as before.

### Changed

- **`changed` compares with what the form showed**: an unset toggle that comes back `false`, or an unset multi-select
  that comes back `[]`, is no longer listed as changed.
- **"please check" follows `lowConfidence`**: both bindings hard-coded 0.6, and only for inferred values, so a custom
  threshold changed the status strip but not the caption. `FieldNode` gains `lowConfidence`, set for any value whose
  `confidence` is below the request's threshold, whatever its source.

### Fixed

- **A string with `anyOf` options is a choice**, as with `oneOf`, instead of free text.
- **`canonicalJson` writes `undefined` in an array as `null`**, as JSON does, so `[undefined]` and `[]` no longer sign
  alike.

## [0.2.0] - 2026-12-05

### Security

Found by a review of 0.1.0; upgrade if a schema, a renderer or an agent you don't control reaches this library.

- **A schema could change `Object.prototype` for the whole process**: a property named `__proto__`, ordered with
  `x-ui-order`, made `renderForm` write through it. Such a property is now refused (`reservedName`), properties and
  values are looked up as own keys only (`x-ui-order: ["toString"]` no longer draws a field), and writing a payload
  never goes through `__proto__`.
- **A number field could be approved as `NaN` or `Infinity`, and run as `null`**: the basic binding decoded `"abc"`
  as `NaN` and `"1e999"` as `Infinity`, Ajv let both through, and the token, over JSON that writes them as `null`,
  verified for `null`. Number text now decodes only when it is a finite number as JSON writes it (anything else is
  refused as "must be number"), Ajv's `strictNumbers` is on, `canonicalJson` throws on a non-finite number, and
  `verifyConfirmation` returns false for one.
- **A lock on a section locked nothing**: `meta: {"/payee": {locked: true}}` left every field inside editable, and
  what the user typed was accepted. A lock (or `readOnly`) on a section now locks every field in it, and a lock at a
  pointer the schema has no field or section at throws instead of being ignored. `readOnly: false` beside a `$ref`
  no longer unlocks a `readOnly` target: true on either side wins.
- **A schema's `pattern` could hang the host** (ReDoS): Ajv ran it with JavaScript's backtracking engine, so
  `^(a+)+$` against a few dozen characters never finished. Every pattern now runs on the host with RE2, in linear
  time, through re2js (a pure-JavaScript port, so nothing native to build): a new runtime dependency. Linear in the
  pattern's size too, so a pattern may be 1,000 characters and 3,000 RE2 instructions at most, and the host matches
  at most 100,000 characters (longer text fails the pattern). A pattern RE2 can't run (lookaround, backreferences) or
  past those caps is refused as `invalidValue`.
- **A locked value could show other than it runs**: shown as plain text, `"line1\n\n   line2  "` read as
  `line1 line2`, and the display is all the user approves of a locked value. A string whose spaces or line breaks
  plain text would hide is now shown quoted, as JSON.
- **Number text could run as a number nobody typed**: `9007199254740993` decoded to …992 and `1e-400` to 0. Text
  a double can't hold as written is now refused, as other non-numbers are.
- **Markdown blocks got through plain text**: a summary of `"Pay $5\n==="` showed as a heading, and lists, quotes,
  code blocks, tables and strikethrough rendered too. Text from a schema, a server or an agent is now put on one line
  (each line trimmed) before it is escaped, and `~` and a leading `-`, `+` or `1.` are escaped as well.

### Changed

- **Schema mistakes are now reported instead of passed over**, so a schema that rendered in 0.1.0 may be refused:
  - a property that is `true` or `false` rather than a schema (`notASchema`; 0.1.0 drew `true` as an unchecked text
    box);
  - an `x-ui-order` that isn't a list of property names (`orderNotAList`; 0.1.0 ignored it);
  - a keyword's value of the wrong kind, such as `pattern: "("`, `required: "a"`, `minLength: "5"`, `multipleOf: 0` or
    `enum: []` (`invalidValue`; 0.1.0 rendered the form, then threw from Ajv when the user submitted);
  - a `required` name with no property, also on an object without `properties` (`requiredUnknownProperty`; the
    form could never be submitted), or one listed twice (`invalidValue`; Ajv threw at submit);
  - a `oneOf` or `anyOf` option with anything but a string `const` and `title` (`unsupportedChoice`; options never
    pass through the schema's checks, so a `pattern` or `$ref` in one threw at submit);
  - a constraint beside a `$ref` that contradicts the target's (`refConflict`).
- **Keywords beside a `$ref` apply**, as in 2020-12: 0.1.0 dropped them, so `{ $ref, maxLength: 3, readOnly: true }`
  became an editable string with no limit, and the host validated against a laxer schema than the tool's.
- **`checkElicitationSchema` reports a schema that isn't an object** (`null`, say) as `notAnObject` instead of
  throwing a `TypeError`.

### Fixed

- **Component ids no longer collide**: a property named `root` or `form`, `a-b` beside `a_b`, two names with no Latin
  letters, or a property and an `x-ui-group` of one name made `renderForm` throw. The later one now gets `_2`, `_3`;
  ids that didn't collide are unchanged, except that a name's leading and trailing `_` are dropped. A name
  `x-ui-order` lists twice is drawn once.
- **A required object whose fields were all left empty can be submitted**: it is sent as `{}` instead of missing, which
  re-validation refused with nothing the user could fix. `SectionNode` gains `required`.
- **`multipleOf` accepts a decimal multiple and refuses the rest**: Ajv's exact binary check refused 0.3, 0.6 and 0.7
  as multiples of 0.1, and the 0.30000000000000004 a slider sends. The host now allows floating-point noise, relative
  to the value's size (1e-12), and nothing more: 5.0000000001 isn't a multiple of 1.
- **An optional object whose name holds a `#` can be left empty**: it was taken for an `x-ui-group`. `SectionNode`
  gains `group`.
- **An untitled section draws no horizontal rule** in the basic binding (`****` is one in Markdown).
- **`fitsA2uiRegex` refuses what isn't a pattern** (`*`, `+`, `a{2,1}`, `a*{2}`), which a renderer would throw on.

## [0.1.0] - 2026-12-04

### Added

- **`renderForm(request, binding)`** renders a JSON Schema (an MCP tool's `inputSchema`) plus the agent's `values`
  and `meta` (where each value came from, how confident, locked or not) as an A2UI v1.0 surface: components and a
  data model. The agent never writes UI; every component comes from a catalog, deterministically.
- **The elicitation subset**: everything MCP 2026-07-28 form-mode elicitation allows (strings with lengths and the
  `email`, `uri`, `date` and `date-time` formats, numbers and integers with bounds, booleans, single and multi-select
  as `enum`, `oneOf` or `anyOf`, legacy `enumNames`, `default`), plus nested objects, `pattern`, local `$ref`s and the
  `x-ui-widget`, `x-ui-order`, `x-ui-group`, `x-ui-sensitive` and `x-ui-help` hints. `checkElicitationSchema` reports
  everything outside it as an `ElicitationSchemaError` listing each problem by code, or `{ problems: "collect" }`.
- **Two bindings**: `basicBinding` for the A2UI v1.0 basic catalog, drawn unchanged by any v1.0 renderer, and
  `chakraBinding(catalogId)` for an [a2ui-chakra](https://github.com/jwcarman/a2ui-chakra) catalog. A binding is one
  renderer per node kind, a frame and optional encodings; write your own for another catalog.
- **The schema's constraints as A2UI checks** on each input, so the client validates as the user types. An optional
  field's check becomes "empty, or valid", and a `pattern` is sent to the client only when it is surely inside A2UI's
  regex subset (`fitsA2uiRegex`); the host checks the rest.
- **`acceptSubmission`** decodes the accept event, restores locked values, re-validates with Ajv, lists the
  `changed` pointers and the `unreviewed` ones (values to check that came back unchanged), and mints a confirmation
  token. **`verifyConfirmation`** checks it before the tool runs: an HMAC-SHA256 over the action id and the canonical
  JSON of the payload, so a changed payload is refused. **`checkSubmission`** does the same without a token.
- **`@jwcarman/a2ui-schema-form/mcp`**: `elicitationForm` turns a form-mode elicitation request into a form, and
  `elicitationResult` turns the form's event into the `ElicitResult` (accept, decline or cancel), re-validated first.
  The spec's wire shapes, no MCP SDK needed.
- **Text from a schema, a server or an agent is plain text**: titles, the summary, labels and notes are escaped
  before they reach a Markdown `Text`, so nobody else's text can show a link or an image as the host's own.
- Only `node:crypto` is needed at runtime besides Ajv, so a host can supply it outside Node.
