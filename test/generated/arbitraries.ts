// fast-check generators for MCP form-mode elicitation schemas (2026-07-28: flat primitives and multi-selects) and for
// values a user or an agent might put in them, valid or not.
import fc from "fast-check";
import type { JsonSchema } from "../../src";

const PATTERNS = ["^[A-Z]{3}-[0-9]{4}$", "^[0-9]+$", "^[a-z]+(-[a-z]+)*$", "^\\S+$"];
const WORDS = ["red", "green", "blue", "cats", "dogs", "fish"];

const bounds = (integer: boolean) =>
  fc
    .tuple(
      fc.option(integer ? fc.integer({ min: -50, max: 50 }) : fc.double({ min: -50, max: 50, noNaN: true }), {
        nil: undefined,
      }),
      fc.option(fc.integer({ min: 0, max: 100 }), { nil: undefined }),
    )
    .map(
      ([a, b]) =>
        (a !== undefined && b !== undefined && a > b ? [b, a] : [a, b]) as [number | undefined, number | undefined],
    );

const string: fc.Arbitrary<JsonSchema> = fc.oneof(
  fc
    .record(
      {
        minLength: fc.integer({ min: 0, max: 4 }),
        maxLength: fc.integer({ min: 4, max: 12 }),
        pattern: fc.constantFrom(...PATTERNS),
      },
      { requiredKeys: [] },
    )
    .map((s) => ({ type: "string", ...s })),
  fc.constantFrom("email", "date", "date-time", "uri").map((format) => ({ type: "string", format })),
);

const number: fc.Arbitrary<JsonSchema> = fc.boolean().chain((integer) =>
  bounds(integer).map(([minimum, maximum]) => ({
    type: integer ? "integer" : "number",
    ...(minimum !== undefined ? { minimum } : {}),
    ...(maximum !== undefined ? { maximum } : {}),
  })),
);

const options = fc.uniqueArray(fc.constantFrom(...WORDS), { minLength: 2, maxLength: 5 });

const choice: fc.Arbitrary<JsonSchema> = fc.oneof(
  options.map((values) => ({ type: "string", enum: values })),
  options.map((values) => ({ type: "string", oneOf: values.map((v) => ({ const: v, title: v.toUpperCase() })) })),
  options.map((values) => ({ type: "string", enum: values, enumNames: values.map((v) => `${v}!`) })),
  fc
    .tuple(options, fc.integer({ min: 0, max: 2 }), fc.integer({ min: 2, max: 4 }), fc.boolean())
    .map(([values, minItems, maxItems, titled]) => ({
      type: "array",
      minItems,
      maxItems,
      items: titled ? { anyOf: values.map((v) => ({ const: v, title: v })) } : { type: "string", enum: values },
    })),
);

export const property: fc.Arbitrary<JsonSchema> = fc.oneof(string, number, fc.constant({ type: "boolean" }), choice);

/** A requested schema: 1 to 5 fields, some required. */
export const elicitationSchema: fc.Arbitrary<JsonSchema> = fc
  .uniqueArray(fc.tuple(fc.constantFrom("a", "b", "c", "d", "e", "f", "g"), property, fc.boolean()), {
    minLength: 1,
    maxLength: 5,
    selector: ([name]) => name,
  })
  .map((fields) => ({
    type: "object",
    properties: Object.fromEntries(fields.map(([name, schema]) => [name, schema])),
    required: fields.filter(([, , required]) => required).map(([name]) => name),
  }));

const text = fc.oneof(
  fc.string({ maxLength: 14 }),
  fc.string({ unit: "grapheme", maxLength: 6 }),
  fc.constantFrom(
    "",
    " ",
    "ABC-1234",
    "123",
    "a-b",
    "user@example.com",
    "a@b",
    "x@y.z",
    "2026-12-04",
    "2026-02-30",
    "2026-12-04T10:00:00Z",
    "https://example.com",
    "not a url",
    "😀😀😀😀",
  ),
);

/** A value for a field: often right for its schema, often not, sometimes absent. */
export function value(schema: JsonSchema): fc.Arbitrary<unknown> {
  const absent = fc.constant(undefined);
  if (schema.type === "boolean") return fc.oneof(fc.boolean(), absent);
  if (schema.type === "integer" || schema.type === "number") {
    return fc.oneof(fc.integer({ min: -120, max: 120 }), fc.double({ min: -120, max: 120, noNaN: true }), absent);
  }
  if (schema.type === "array") {
    const items = schema.items as JsonSchema;
    const values = (items.enum ?? (items.anyOf as Array<{ const: string }>).map((o) => o.const)) as string[];
    return fc.oneof(fc.subarray(values), absent);
  }
  const values = (schema.enum ?? (schema.oneOf as Array<{ const: string }> | undefined)?.map((o) => o.const)) as
    string[] | undefined;
  if (values !== undefined) return fc.oneof(fc.constantFrom(...values), absent);
  return fc.oneof(text, absent);
}

export function values(schema: JsonSchema): fc.Arbitrary<Record<string, unknown>> {
  const properties = schema.properties as Record<string, JsonSchema>;
  return fc
    .record(Object.fromEntries(Object.entries(properties).map(([name, s]) => [name, value(s)])), { requiredKeys: [] })
    .map((record) => Object.fromEntries(Object.entries(record).filter(([, v]) => v !== undefined)));
}
