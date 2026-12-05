// Every schema form MCP 2026-07-28 form-mode elicitation allows, taken from the spec's examples: each renders with the
// basic catalog, round-trips, and comes back through acceptSubmission.
import { describe, expect, it } from "vitest";
import {
  acceptSubmission,
  basicBinding,
  buildFormTree,
  checkElicitationSchema,
  renderForm,
  type JsonSchema,
} from "../src";
import { roundTrip } from "./roundTrip";

const COLORS = [
  { const: "#FF0000", title: "Red" },
  { const: "#00FF00", title: "Green" },
  { const: "#0000FF", title: "Blue" },
];

const schema: JsonSchema = {
  type: "object",
  required: ["name", "email"],
  properties: {
    name: { type: "string", title: "Display Name", description: "Description text", minLength: 3, maxLength: 50 },
    email: { type: "string", format: "email", default: "user@example.com" },
    website: { type: "string", format: "uri" },
    birthday: { type: "string", format: "date" },
    meeting: { type: "string", format: "date-time" },
    score: { type: "number", minimum: 0, maximum: 100, default: 50 },
    age: { type: "integer", minimum: 18 },
    subscribe: { type: "boolean", default: false },
    color: { type: "string", enum: ["Red", "Green", "Blue"], default: "Red" },
    hex: { type: "string", oneOf: COLORS, default: "#FF0000" },
    colors: {
      type: "array",
      minItems: 1,
      maxItems: 2,
      items: { type: "string", enum: ["Red", "Green", "Blue"] },
      default: ["Red", "Green"],
    },
    hexes: { type: "array", minItems: 1, maxItems: 2, items: { anyOf: COLORS }, default: ["#FF0000", "#00FF00"] },
  },
};

describe("MCP form-mode elicitation schemas", () => {
  it("are all inside the subset", () => {
    expect(checkElicitationSchema(schema, { problems: "collect" }).problems).toEqual([]);
  });

  it("each become the field the spec describes", () => {
    const tree = buildFormTree({ schema, values: { name: "Ada" }, summary: "s" });
    expect(
      tree.fields.map((node) => (node.kind === "section" ? node.kind : [node.kind, node.pointer, node.value])),
    ).toEqual([
      ["text", "/name", "Ada"],
      ["text", "/email", "user@example.com"],
      ["text", "/website", undefined],
      ["date", "/birthday", undefined],
      ["date", "/meeting", undefined],
      ["number", "/score", 50],
      ["number", "/age", undefined],
      ["toggle", "/subscribe", false],
      ["choice", "/color", "Red"],
      ["choice", "/hex", "#FF0000"],
      ["choice", "/colors", ["Red", "Green"]],
      ["choice", "/hexes", ["#FF0000", "#00FF00"]],
    ]);
    // Defaults are prefilled but nobody has answered them yet.
    expect(tree.status).toEqual({ confirmed: 1, toCheck: 7, missing: 4 });
  });

  it("render and round-trip through the basic catalog", () => {
    const result = roundTrip(schema, { name: "Ada" });
    expect(result.derived.problems).toEqual([]);
    expect(result.mismatches).toEqual([]);
    expect(result.invented).toEqual([]);
    expect(result.clientCannotCheck).toEqual([
      "/website format",
      "/birthday format",
      "/meeting format",
      "/age minimum",
      "/colors minItems",
      "/colors maxItems",
      "/hexes minItems",
      "/hexes maxItems",
    ]);
  });

  it("prefill the spec's defaults in the data model, in the catalog's shapes", () => {
    const { dataModel } = renderForm({ schema, values: { name: "Ada" }, summary: "s" }, basicBinding);
    expect(dataModel.payload).toEqual({
      name: "Ada",
      email: "user@example.com",
      website: "",
      birthday: "",
      meeting: "",
      score: 50,
      age: "",
      subscribe: false,
      color: ["Red"],
      hex: ["#FF0000"],
      colors: ["Red", "Green"],
      hexes: ["#FF0000", "#00FF00"],
    });
  });

  it("come back as the spec's accept content, with the host enforcing what the client couldn't", () => {
    const form = { schema, values: { name: "Ada" }, summary: "s" };
    const { dataModel } = renderForm(form, basicBinding);
    const accept = (submitted: Record<string, unknown>) =>
      acceptSubmission({
        form,
        binding: basicBinding,
        actionId: "a",
        secret: "k",
        submitted: { ...dataModel.payload, ...submitted },
      });

    expect(accept({ age: "30", birthday: "1990-05-01" })).toMatchObject({
      action: "accept",
      content: {
        name: "Ada",
        email: "user@example.com",
        birthday: "1990-05-01",
        score: 50,
        age: 30,
        subscribe: false,
        color: "Red",
        hex: "#FF0000",
        colors: ["Red", "Green"],
        hexes: ["#FF0000", "#00FF00"],
      },
      changed: ["/birthday", "/age"],
    });
    expect(accept({ age: "12", colors: ["Red", "Green", "Blue"], website: "not a uri" })).toEqual({
      action: "invalid",
      errors: [
        { pointer: "/website", message: 'must match format "uri"' },
        { pointer: "/age", message: "must be >= 18" },
        { pointer: "/colors", message: "must NOT have more than 2 items" },
      ],
    });
  });
});
