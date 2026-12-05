// What the 0.1.0 review found an untrusted schema, renderer or agent could do: reach Object.prototype, slip NaN or
// Infinity past re-validation, or edit a value the host believed was locked.
import { afterEach, describe, expect, it } from "vitest";
import {
  ElicitationSchemaError,
  acceptSubmission,
  basicBinding,
  buildFormTree,
  canonicalJson,
  chakraBinding,
  checkElicitationSchema,
  checkSubmission,
  renderForm,
  verifyConfirmation,
  type FormRequest,
  type JsonSchema,
} from "../src";
import { readPointer, writePointer } from "../src/render";

const chakra = chakraBinding("https://example.test/chakra/v1");
const form = (schema: JsonSchema, extra: Partial<FormRequest> = {}): FormRequest => ({
  schema,
  values: {},
  summary: "s",
  ...extra,
});

describe("a schema can't reach Object.prototype", () => {
  afterEach(() => {
    delete (Object.prototype as Record<string, unknown>).polluted;
  });

  const hostile = JSON.parse(
    '{"type":"object","x-ui-order":["__proto__"],"properties":{"__proto__":{"type":"object","properties":{"polluted":{"type":"string","default":"yes"}}}}}',
  ) as JsonSchema;

  it("refuses a property named __proto__", () => {
    expect(() => renderForm(form(hostile), basicBinding)).toThrow(ElicitationSchemaError);
    expect(checkElicitationSchema(hostile, { problems: "collect" }).problems.map((p) => p.code)).toEqual([
      "reservedName",
      "orderUnknownProperty",
    ]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("leaves a __proto__ property out of the checked schema, even when collecting problems", () => {
    const { schema } = checkElicitationSchema(hostile, { problems: "collect" });
    expect(Object.getPrototypeOf(schema.properties)).toBe(Object.prototype);
    buildFormTree(form(schema));
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("refuses an x-ui-order naming what every object inherits", () => {
    for (const name of ["toString", "constructor", "hasOwnProperty"]) {
      const { problems } = checkElicitationSchema(
        { type: "object", "x-ui-order": [name], properties: { a: { type: "string" } } },
        { problems: "collect" },
      );
      expect(problems.map((p) => p.code)).toEqual(["orderUnknownProperty"]);
    }
  });

  it("draws no field for an inherited name, even from an unchecked tree", () => {
    const tree = buildFormTree(
      form({ type: "object", "x-ui-order": ["toString"], properties: { a: { type: "string" } } }),
    );
    expect(tree.fields.map((field) => field.pointer)).toEqual(["/a"]);
  });

  it("doesn't take an inherited member as a property's value", () => {
    const tree = buildFormTree(form({ type: "object", properties: { constructor: { type: "string" } } }));
    expect(tree.fields[0]).toMatchObject({ pointer: "/constructor", value: undefined, status: "missing" });
    expect(readPointer({}, "/constructor")).toBeUndefined();
  });

  it("never writes through __proto__", () => {
    const document: Record<string, unknown> = {};
    expect(() => {
      writePointer(document, "/__proto__/polluted", "yes");
    }).toThrow("__proto__ isn't a field");
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("never replaces the whole document", () => {
    expect(() => {
      writePointer({}, "", "yes");
    }).toThrow("Refusing to write the whole document");
  });

  it("ignores a submitted __proto__ key", () => {
    const schema: JsonSchema = { type: "object", properties: { name: { type: "string" } } };
    const submitted = JSON.parse('{"name":"x","__proto__":{"polluted":"yes"}}') as unknown;
    expect(checkSubmission({ form: form(schema), binding: basicBinding, submitted })).toMatchObject({
      action: "accept",
      content: { name: "x" },
    });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe("a number is a finite number, or re-validation refuses it", () => {
  const schema: JsonSchema = { type: "object", properties: { amount: { type: "number" } }, required: ["amount"] };
  const submit = (amount: unknown, binding = basicBinding) =>
    checkSubmission({ form: form(schema), binding, submitted: { amount } });

  it("refuses text that isn't a number as JSON writes it, in the basic binding", () => {
    for (const text of ["abc", "0x10", " 7 ", "1e999", "-1e999", "Infinity", "NaN", "1.", ".5"]) {
      expect(submit(text), text).toMatchObject({
        action: "invalid",
        errors: [{ pointer: "/amount", message: "must be number" }],
      });
    }
  });

  it("decodes a number as JSON writes it", () => {
    expect(submit("-2.5e3")).toMatchObject({ action: "accept", content: { amount: -2500 } });
    expect(submit(7)).toMatchObject({ action: "accept", content: { amount: 7 } });
    expect(submit(null)).toMatchObject({
      action: "invalid",
      errors: [{ message: "must have required property 'amount'" }],
    });
  });

  it("refuses NaN, Infinity and text from a number input, in Chakra", () => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, "5"]) {
      expect(submit(value, chakra), String(value)).toMatchObject({ action: "invalid" });
    }
    expect(submit(null, chakra)).toMatchObject({
      action: "invalid",
      errors: [{ pointer: "/amount", message: "must have required property 'amount'" }],
    });
  });

  it("never signs NaN or Infinity, and never verifies them", () => {
    expect(() => canonicalJson({ amount: Number.NaN })).toThrow(TypeError);
    const accepted = acceptSubmission({
      form: form(schema),
      binding: basicBinding,
      submitted: { amount: "5" },
      actionId: "a",
      secret: "k",
    });
    if (accepted.action !== "accept") throw new Error("expected accept");
    expect(verifyConfirmation("k", accepted.token, "a", { amount: Number.NaN })).toBe(false);
    expect(verifyConfirmation("k", accepted.token, "a", { amount: null })).toBe(false);
    expect(verifyConfirmation("k", accepted.token, "a", { amount: 5 })).toBe(true);
  });
});

describe("a lock pins everything under it", () => {
  const payee: JsonSchema = {
    type: "object",
    properties: { payee: { type: "object", properties: { iban: { type: "string" }, name: { type: "string" } } } },
  };
  const values = { payee: { iban: "GOOD", name: "Acme" } };
  const submitted = { payee: { iban: "EVIL", name: "Mallory" } };

  it("locks every field of a section locked by meta", () => {
    const request = form(payee, { values, meta: { "/payee": { locked: true } } });
    expect(buildFormTree(request).fields[0]).toMatchObject({
      kind: "section",
      children: [{ kind: "locked" }, { kind: "locked" }],
    });
    expect(checkSubmission({ form: request, binding: basicBinding, submitted })).toMatchObject({
      action: "accept",
      content: values,
      changed: [],
    });
  });

  it("locks every field of a readOnly section", () => {
    const schema: JsonSchema = {
      type: "object",
      properties: { payee: { ...(payee.properties as Record<string, JsonSchema>).payee, readOnly: true } },
    };
    expect(checkSubmission({ form: form(schema, { values }), binding: basicBinding, submitted })).toMatchObject({
      action: "accept",
      content: values,
    });
  });

  it("refuses a lock that names no field or section, rather than leave the value editable", () => {
    for (const pointer of ["payee/iban", "/nope", "/payee/IBAN"]) {
      expect(() => renderForm(form(payee, { values, meta: { [pointer]: { locked: true } } }), basicBinding)).toThrow(
        `meta locks "${pointer}"`,
      );
    }
  });

  it("still allows other meta at a pointer the schema doesn't have", () => {
    expect(() => buildFormTree(form(payee, { meta: { "/nope": { source: "inferred" } } }))).not.toThrow();
  });
});

describe("a schema's pattern can't hang the host", () => {
  const schema = (pattern: string): JsonSchema => ({
    type: "object",
    properties: { code: { type: "string", pattern } },
    required: ["code"],
  });

  it("runs in linear time, even when JavaScript's engine would backtrack for years", () => {
    // JavaScript takes about 2^n steps here: 40 characters is beyond any request timeout.
    const started = performance.now();
    const result = checkSubmission({
      form: form(schema("^(a+)+$")),
      binding: basicBinding,
      submitted: { code: `${"a".repeat(40)}!` },
    });
    expect(performance.now() - started).toBeLessThan(500);
    expect(result).toMatchObject({
      action: "invalid",
      errors: [{ pointer: "/code", message: 'must match pattern "^(a+)+$"' }],
    });
  });

  it("still checks an ordinary pattern, named groups and Unicode classes included", () => {
    const submit = (pattern: string, code: string) =>
      checkSubmission({ form: form(schema(pattern)), binding: basicBinding, submitted: { code } }).action;
    expect(submit("^[A-Z]{2}-\\d+$", "AU-123")).toBe("accept");
    expect(submit("^[A-Z]{2}-\\d+$", "au-123")).toBe("invalid");
    expect(submit("^(?<year>\\d{4})$", "2026")).toBe("accept");
    expect(submit("^\\p{L}+$", "名前")).toBe("accept");
  });

  it("refuses lookaround and backreferences, which RE2 can't run", () => {
    for (const pattern of ["^(?=.*\\d).+$", "(?<!x)y", "(a)\\1"]) {
      expect(
        checkElicitationSchema(schema(pattern), { problems: "collect" }).problems.map((p) => p.code),
        pattern,
      ).toEqual(["invalidValue"]);
    }
  });
});
