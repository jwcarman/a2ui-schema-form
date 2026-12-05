# What the Host Checks

The client's checks are for the user: they show errors as they type. They aren't the gate. A renderer can be
modified, a catalog may not be able to express a constraint, and a payload can be sent without any renderer at all.
So the host re-validates every answer with Ajv against the schema it kept, and only then mints a token or answers the
server.

## What the client can't check

The [round-trip test](testing.md#the-round-trip-test) runs each rendered surface through a2ui-surface-schema and lists
the constraints the surface can't express. For the claim form:

| Binding | Left to the host |
| --- | --- |
| `basicBinding` | a date's `format` (DateTimeInput holds a plain string); a number's `minimum` / `maximum` unless it's a Slider (TextField's `number` variant holds a string) |
| `chakraBinding` | a date's `format` only |

Two more are left to the host by design:

- **Patterns outside A2UI's regex subset.** A2UI v1.0's `regex` function takes a portable subset of ECMAScript and
  rejects patterns that could backtrack badly; a renderer throws on one, which would break the form. A binding sends a
  schema `pattern` to the client only when it's surely inside the subset (no groups, alternation, lookaround or
  backreferences, and at most one variable quantifier). Anything else is checked only on the host.

The host runs every `pattern` with RE2 (re2js, through Ajv's `code.regExp`), which matches in linear time: a schema's
author can't hang the host with a pattern like `^(a+)+$` (ReDoS). RE2 has no lookaround or backreferences, so a
schema that uses them is refused (`invalidValue`), and its `\s`, `\d` and `\w` are ASCII: `\s` doesn't match a
non-breaking space, as JavaScript's does, and its `.` matches `\r`, as JavaScript's doesn't. Matching is linear in
the pattern's size as well as the input's, so a pattern may be 1,000 characters and 3,000 RE2 instructions at most
(`^.{0,1000}$` is about 2,000), and the host matches at most 100,000 characters: longer text fails the pattern.
- **Locked values.** They're shown as literal text and kept out of the data model, so the client can't change them;
  the host puts the original back whatever arrives.

## Upstream differences

Two of A2UI's own validators (in `@a2ui/web_core`) disagree with JSON Schema:

- `length` counts UTF-16 code units; JSON Schema counts code points. An emoji can trip a `maxLength` the host accepts.
- `email` wants a top-level domain of at least two letters.

Both are filed upstream: [a2ui#4606](https://github.com/a2ui-project/a2ui/issues/4606) and
[a2ui#4607](https://github.com/a2ui-project/a2ui/issues/4607). Until they're fixed, the client can block a value the
host would accept in those corners.

## The Chakra catalog's Approve button

a2ui-chakra's Button takes no checks, so Approve isn't disabled while the form is invalid. Each input shows its
errors, and the host refuses an invalid payload with `{ action: "invalid", errors }`.

## Checklist for a host

1. Keep the `FormRequest` you rendered. Never rebuild it from what the client sends.
2. Pass the accept event's `context.payload` to `acceptSubmission` (tool confirmation) or `elicitationResult`
   (elicitation).
3. On `invalid`, show the errors and wait. Run nothing.
4. On `accept`, look at `unreviewed`: agent guesses the user approved without changing. A valid form isn't a reviewed
   one. Decide whether to accept them, warn, or ask again.
5. For a tool confirmation, call `verifyConfirmation` right before the tool runs, with the payload actually being run.
   A token doesn't expire and can be used again: where running twice matters, bind it to one request and spend it
   (see [Verify before running](getting-started.md#4-verify-before-running)).
