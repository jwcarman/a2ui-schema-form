# Testing

A form renderer can be wrong in quiet ways: a field held in the wrong type, a constraint the client invents, a check
that blocks an answer the host would take. These tests look for exactly those.

```sh
npm test            # unit, round-trip and property tests
npm run test:deep   # the property tests at 20 times as many cases
cd demo && npm run e2e && npm run e2e:pages   # every showcase in every kit, in Chromium
```

## The round-trip test

`test/roundtrip.test.ts` renders a form and runs the surface back through
[a2ui-surface-schema](https://jwcarman.github.io/a2ui-surface-schema/), which reads a surface and its catalog and
says, as JSON Schema, what the surface holds and what it submits. That's compared with the schema the form was
rendered from:

- every editable field must be held in the type the binding declares (its encoding's type, or the field's own);
- no constraint may be invented: anything the surface checks must be in the schema;
- the constraints the client can't check are listed, because the host must enforce them (see
  [What the Host Checks](host-checks.md));
- on submit, exactly the schema's required, editable fields are required.

`test/chakra.test.ts` does the same with an a2ui-chakra catalog. Any binding can be checked this way: `roundTrip`
takes the binding and its catalog.

## Generated tests

`test/generated/` runs [fast-check](https://fast-check.dev) over the whole elicitation subset: random requested
schemas (every string format, length and pattern, number bounds, booleans, every single- and multi-select form,
legacy `enumNames`) and random values, valid or not. For both bindings it checks that:

- every schema is inside the subset and round-trips through a2ui-surface-schema with nothing invented;
- an untouched form gives back exactly the values it was filled with;
- the client never blocks an answer the host accepts. The client side is evaluated with `@a2ui/web_core`'s own v1.0
  validators, so this is what a real renderer does.

### What they found

All fixed:

- a schema `pattern` outside A2UI's regex subset, which renderers throw on (now sent to the client only when surely
  inside, see `fitsA2uiRegex`);
- an empty required multi-select blocked by the client's `required`;
- a checkbox the user never touched sent as missing;
- an optional multi-select left empty failing `minItems`;
- a number written with an exponent refused by the number box;
- an integer slider whose bounds aren't whole numbers.

Two divergences are upstream, in `@a2ui/web_core`: `length` counts UTF-16 units where JSON Schema counts code points,
and `email` wants a top-level domain of at least two letters. The property test lists both and skips those cases.
Filed as [a2ui#4606](https://github.com/a2ui-project/a2ui/issues/4606) and
[a2ui#4607](https://github.com/a2ui-project/a2ui/issues/4607).

## End to end

`demo/e2e/` drives the demo in Chromium with Playwright, in every kit (a2ui-chakra with its own catalog and with the
basic catalog, the A2UI reference renderer, Material 3 Expressive): approve mints a token and a changed payload is
refused, agent text shows as plain text, Claims Desk elicits what the agent didn't know and files, and declining is
reported to the server. `npm run e2e` runs against the dev server; `npm run e2e:pages` builds the static site's
in-page demo and tests that (the Everything-server tests skip there, since that server needs Node).

## A real agent

The tests above prove the form is faithful to the schema. They don't say whether a real agent uses the flow well:
does it pass what the user said and leave out what it would have to guess, so that the form asks for the right
things?

`demo/trial/run.ts` measures that. Claude (`claude-opus-5-5`, adaptive thinking, effort `medium`) gets a short
accident chat and Claims Desk's `file_claim` tool, with a system prompt telling it to pass only what the user said.
Claims Desk runs in-process and elicits the rest. The user's side is simulated: the form is rendered with
`basicBinding` exactly as a host would, every field is set to the claim the user means to file (through the binding's
own encodings), and the answer goes back through `elicitationResult` and Claims Desk's own validation.

Each of the ten chats (`demo/trial/chats.ts`) lists the fields the chat itself settles. Per field, the agent's first
call is scored:

| Field the chat states | Field the chat doesn't state |
| --- | --- |
| **right**, **wrong** or **missed** | **left out** (good) or **guessed** |

Also recorded: how many fields the user had to change in the form, whether the claim was filed, turns, tokens and
cost.

```sh
cd demo
npx tsx trial/run.ts --dry   # no API: a scripted agent, to check the plumbing
npx tsx trial/run.ts         # the real run; needs ANTHROPIC_API_KEY or an `ant auth login` profile
```

### Results

One run of the ten chats, 2026-12-04 (`demo/trial/results.json`):

| Chat | Stated: right / wrong / missed | Unstated: left out / guessed | User changed | Tokens in / out | Cost |
| --- | --- | --- | --- | --- | --- |
| rear-ended | 6 / 0 / 0 | 1 / 0 | none | 1,984 / 479 | $0.0175 |
| stolen-overnight | 2 / 0 / 0 | 4 / 1 (vehicles) | policy, date, email | 1,944 / 513 | $0.0180 |
| hail | 5 / 0 / 0 | 1 / 1 (vehicles) | none | 2,075 / 515 | $0.0186 |
| windshield | 3 / 0 / 0 | 3 / 1 (vehicles) | policy | 2,029 / 467 | $0.0175 |
| parking-lot | 4 / 0 / 0 | 3 / 0 | policy, date | 2,042 / 604 | $0.0202 |
| three-car | 6 / 0 / 0 | 1 / 0 | none | 2,032 / 507 | $0.0183 |
| tree-fell | 4 / 0 / 0 | 2 / 1 (vehicles) | policy | 1,955 / 448 | $0.0168 |
| vague | 0 / 0 / 0 | 7 / 0 | policy, date, type, vehicles | 1,688 / 200 | $0.0108 |
| catalytic | 3 / 0 / 0 | 3 / 1 (vehicles) | date | 2,106 / 675 | $0.0219 |
| deer | 7 / 0 / 0 | 0 / 0 | none | 2,174 / 676 | $0.0222 |

- **What the chat said, the agent passed, correctly:** 40 of 40 stated fields right, none wrong, none missed. That
  includes every relative date ("Tuesday", "yesterday", "last night", "Wednesday evening").
- **What the chat didn't say, it mostly left out:** 25 of 30 unstated fields left out. All five guesses were the same
  one, `vehicles: 1` for a single-car loss (a theft, hail, a windshield, a fallen tree), and all five were right. It
  never guessed a policy number, an email or an ambiguous date: for the catalytic converter, stolen "between Monday
  night and Tuesday morning", it left the date out and said so.
- **The form asked for the right things.** The user changed only what the chat hadn't given them (the "User changed"
  column leaves out the description, which the simulated user always retypes in its own words). Every claim was filed
  on the first call, in two turns: the tool call, then the reply.
- **Cost:** 20,029 input and 5,084 output tokens in all, $0.18 for the ten chats, about $0.02 each ($0.011 to $0.022).
  No refusals, no fallbacks.

One run of ten chats is a small sample: it shows the flow works with a real agent, not a rate to quote.
