import { describe, expect, it } from "vitest";
import { ElicitationSchemaError, checkElicitationSchema } from "../src";

const codes = (schema: Record<string, unknown>) =>
  checkElicitationSchema(schema, { problems: "collect" }).problems.map((problem) => [problem.code, problem.at]);

describe("checkElicitationSchema", () => {
  it("accepts an MCP form schema and ignores other vendors' x- keywords", () => {
    const schema = {
      type: "object",
      properties: { name: { type: "string", "x-mcp-header": "X-Name" }, age: { type: "integer", minimum: 18 } },
    };
    expect(checkElicitationSchema(schema).schema).toEqual({
      type: "object",
      properties: { name: { type: "string" }, age: { type: "integer", minimum: 18 } },
    });
  });

  it("inlines local refs into $defs", () => {
    const schema = {
      type: "object",
      $defs: { address: { type: "object", properties: { city: { type: "string" } } } },
      properties: { home: { $ref: "#/$defs/address" } },
    };
    expect(checkElicitationSchema(schema).schema).toEqual({
      type: "object",
      properties: { home: { type: "object", properties: { city: { type: "string" } } } },
    });
  });

  it("reports every keyword outside the subset, with where it is", () => {
    expect(
      codes({
        type: "object",
        $defs: { node: { type: "object", properties: { next: { $ref: "#/$defs/node" } } } },
        properties: {
          a: { allOf: [{ type: "string" }] },
          b: { $ref: "other.json#/x" },
          c: { $ref: "#/$defs/missing" },
          d: { $ref: "#/$defs/node" },
          e: { type: "string", format: "password" },
          f: { type: "string", format: "hostname" },
          g: { type: "array", items: { type: "object", properties: {} } },
          h: { type: ["string", "null"] },
          i: { type: "string", "x-ui-widget": "currency", "x-ui-colour": "red" },
          j: { type: "string", oneOf: [{ type: "string" }] },
          k: { type: "object", properties: {}, additionalProperties: true },
        },
        "x-ui-order": ["zzz"],
      }),
    ).toEqual([
      ["unsupportedKeyword", "/properties/a/allOf"],
      ["externalRef", "/properties/b/$ref"],
      ["unknownRef", "/properties/c/$ref"],
      ["recursiveRef", "/properties/d/properties/next/$ref"],
      ["credentialInForm", "/properties/e"],
      ["unsupportedFormat", "/properties/f/format"],
      ["unsupportedType", "/properties/g/items"],
      ["unsupportedType", "/properties/h/type"],
      ["unsupportedKeyword", "/properties/i/x-ui-colour"],
      ["unknownWidget", "/properties/i/x-ui-widget"],
      ["unsupportedChoice", "/properties/j/oneOf"],
      ["unsupportedKeyword", "/properties/k/additionalProperties"],
      ["orderUnknownProperty", "/x-ui-order"],
    ]);
  });

  it("throws by default, naming each problem and its fix", () => {
    expect(() => checkElicitationSchema({ type: "string" })).toThrow(ElicitationSchemaError);
    expect(() => checkElicitationSchema({ type: "object", properties: { key: { type: "string", writeOnly: true } } })).toThrow(
      /credentialInForm at \/properties\/key: .*URL mode/,
    );
  });
});
