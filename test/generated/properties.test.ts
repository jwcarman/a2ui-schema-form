// Generated tests over the whole MCP form-mode elicitation subset: random requested schemas and random values, valid
// or not. They check what no hand-picked example can: every schema renders and round-trips, an untouched form gives
// back the values it was filled with, and the client never blocks an answer the host would accept.
import type { CatalogDocument } from "@jwcarman/a2ui-surface-schema";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  basicBinding,
  chakraBinding,
  checkElicitationSchema,
  checkSubmission,
  renderForm,
  type Binding,
  type JsonSchema,
} from "../../src";
import chakra from "../fixtures/chakra-catalog.json";
import { roundTrip } from "../roundTrip";
import { elicitationSchema, values } from "./arbitraries";
import { failingChecks } from "./clientChecks";

/** `npm run test:deep` multiplies every run count (PROPERTY_RUNS=20) to search harder than CI does. */
const RUNS = Number(process.env.PROPERTY_RUNS ?? 1);
const runs = (n: number) => ({ numRuns: n * RUNS });

const chakraCatalog = chakra as unknown as CatalogDocument;
const BINDINGS: Array<[string, Binding]> = [
  ["basic", basicBinding],
  ["chakra", chakraBinding("https://example.test/chakra/v1")],
];
const schemaAndValues = elicitationSchema.chain((schema) => fc.tuple(fc.constant(schema), values(schema)));

const ajv = new Ajv2020({ strict: false, allErrors: true });
(addFormats as unknown as (ajv: Ajv2020) => void)(ajv);

type Checks = Array<{ condition: unknown; message: string }>;
const acceptChecks = (components: Array<Record<string, unknown>>): Checks =>
  ((components.find((c) => c.id === "form__accept") ?? {})["@checks"] as Checks | undefined) ?? [];

/**
 * Where @a2ui/web_core's validators are stricter than JSON Schema, so the client may refuse what the host accepts.
 * Both are upstream: web_core's `length` counts UTF-16 units where JSON Schema counts code points, and its `email`
 * wants a top-level domain of two letters or more where Ajv's `email` format takes one. Filed upstream as
 * https://github.com/a2ui-project/a2ui/issues/4606 and https://github.com/a2ui-project/a2ui/issues/4607; drop each
 * case here once its fix ships in @a2ui/web_core.
 */
function knownDivergence(schema: JsonSchema, payload: Record<string, unknown>): boolean {
  const properties = schema.properties as Record<string, JsonSchema>;
  return Object.entries(payload).some(([name, value]) => {
    if (typeof value !== "string") return false;
    const astral = [...value].length !== value.length;
    const oneLetterTld = properties[name]?.format === "email" && /\.[^.]$/.test(value);
    return astral || oneLetterTld;
  });
}

describe("every generated elicitation schema", () => {
  it("is inside the subset", () => {
    fc.assert(
      fc.property(elicitationSchema, (schema) => {
        expect(checkElicitationSchema(schema, { problems: "collect" }).problems).toEqual([]);
      }),
      runs(400),
    );
  }, 600_000);

  it("round-trips through a2ui-surface-schema in both bindings: same types, nothing invented", () => {
    fc.assert(
      fc.property(schemaAndValues, ([schema, vals]) => {
        expect(roundTrip(schema, vals)).toMatchObject({ mismatches: [], invented: [] });
        expect(roundTrip(schema, vals, {}, BINDINGS[1]![1], chakraCatalog)).toMatchObject({
          mismatches: [],
          invented: [],
        });
      }),
      runs(60),
    );
  }, 600_000);
});

describe.each(BINDINGS)("the %s binding", (_name, binding) => {
  it("gives back the values an untouched form was filled with, when they were valid", () => {
    fc.assert(
      fc.property(schemaAndValues, ([schema, vals]) => {
        // An empty string is "not given" to the form (a required one is missing), so leave it out here.
        fc.pre(ajv.validate(schema, vals) && !Object.values(vals).includes(""));
        const form = { schema, values: vals, summary: "s" };
        const { dataModel } = renderForm(form, binding);
        const result = checkSubmission({ form, binding, submitted: dataModel.payload });
        if (result.action !== "accept") return void expect(result.errors).toEqual([]);
        // A checkbox can't be unanswered (false), and a required list is there even when empty.
        const properties = schema.properties as Record<string, JsonSchema>;
        const required = (schema.required ?? []) as string[];
        const filled = Object.fromEntries(
          Object.entries(properties).flatMap(([name, s]): Array<[string, unknown]> => {
            const empty = Array.isArray(vals[name]) && (vals[name] as unknown[]).length === 0;
            // An optional list left empty is "not given".
            if (vals[name] !== undefined && !(empty && !required.includes(name))) return [[name, vals[name]]];
            if (s.type === "boolean") return [[name, false]];
            if (s.type === "array" && required.includes(name)) return [[name, []]];
            return [];
          }),
        );
        // Through JSON, as a payload travels: -0 and 0 are the same answer.
        expect(JSON.parse(JSON.stringify(result.content))).toEqual(JSON.parse(JSON.stringify(filled)));
      }),
      runs(400),
    );
  }, 600_000);

  it("never blocks on the client an answer the host accepts", () => {
    fc.assert(
      fc.property(schemaAndValues, ([schema, vals]) => {
        const form = { schema, values: vals, summary: "s" };
        const { components, dataModel } = renderForm(form, binding);
        const host = checkSubmission({ form, binding, submitted: dataModel.payload });
        fc.pre(host.action === "accept" && !knownDivergence(schema, dataModel.payload as Record<string, unknown>));
        expect(failingChecks(acceptChecks(components as unknown as Array<Record<string, unknown>>), dataModel)).toEqual(
          [],
        );
      }),
      runs(400),
    );
  }, 600_000);
});
