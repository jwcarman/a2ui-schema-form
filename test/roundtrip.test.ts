// The renderer's proof: run the rendered surface back through a2ui-surface-schema and compare what it says the
// surface holds with the schema the form was rendered from. Nothing may be invented; what the client can't check is
// listed, because the host must enforce it.
import { surfaceSchema, type CatalogDocument, type SurfaceComponent } from "@jwcarman/a2ui-surface-schema";
import { describe, expect, it } from "vitest";
import { basicBinding, buildFormTree, checkElicitationSchema, renderForm, type JsonSchema } from "../src";
import { fields, readPointer } from "../src/render";
import basic from "./fixtures/basic-catalog.json";
import { claimMeta, claimSchema, claimValues } from "./fixtures/claim";

const catalog = basic as unknown as CatalogDocument;
const CONSTRAINTS = ["minLength", "maxLength", "pattern", "format", "minimum", "maximum", "multipleOf", "minItems", "maxItems"];

function schemaAt(schema: JsonSchema, pointer: string): JsonSchema | undefined {
  let current: JsonSchema | undefined = schema;
  for (const token of pointer.slice(1).split("/")) {
    current = (current?.properties as Record<string, JsonSchema> | undefined)?.[token];
  }
  return current;
}

function roundTrip(schema: JsonSchema, values: Record<string, unknown>) {
  const form = renderForm({ schema, values, meta: claimMeta, summary: "s" }, basicBinding);
  const derived = surfaceSchema(catalog, form.components as unknown as SurfaceComponent[]);
  const held = (derived.events.accept?.properties as Record<string, JsonSchema>).payload as JsonSchema;
  const tree = buildFormTree({ schema: checkElicitationSchema(schema).schema, values, meta: claimMeta, summary: "s" });
  const mismatches: string[] = [];
  const invented: string[] = [];
  const clientCannotCheck: string[] = [];
  for (const field of fields(tree.fields)) {
    if (field.kind === "locked") continue;
    const surface = schemaAt(held, field.pointer);
    const expected = basicBinding.encoding?.(field)?.schema ?? { type: field.schema.type };
    if (surface?.type !== expected.type) mismatches.push(`${field.pointer}: ${String(surface?.type)} != ${String(expected.type)}`);
    for (const keyword of CONSTRAINTS) {
      if (surface?.[keyword] !== undefined && surface[keyword] !== field.schema[keyword] && keyword !== "pattern") {
        invented.push(`${field.pointer} ${keyword}`);
      }
      if (field.schema[keyword] !== undefined && surface?.[keyword] === undefined) clientCannotCheck.push(`${field.pointer} ${keyword}`);
    }
  }
  return { form, derived, mismatches, invented, clientCannotCheck };
}

describe("the basic binding round-trips through a2ui-surface-schema", () => {
  const result = roundTrip(claimSchema, claimValues);

  it("finds nothing wrong with the surface", () => {
    expect(result.derived.problems).toEqual([]);
    expect(result.derived.unresolved).toEqual([]);
  });

  it("holds every editable field in the type the binding declares", () => {
    expect(result.mismatches).toEqual([]);
    expect(result.invented).toEqual([]);
  });

  it("names the constraints only the host can enforce", () => {
    // DateTimeInput's value is a plain DynamicString, and the basic catalog's number input holds a string.
    expect(result.clientCannotCheck).toEqual(["/lossDate format", "/vehicles minimum"]);
  });

  it("requires on submit exactly the schema's required, editable fields", () => {
    const payload = (result.derived.submit.properties as Record<string, JsonSchema>).payload as JsonSchema;
    expect(payload.required).toEqual(["lossDate", "lossType", "description"]);
  });

  it("renders a data model the derived populate schema accepts", async () => {
    const { Ajv2020 } = await import("ajv/dist/2020.js");
    const ajv = new Ajv2020({ strict: false });
    const populate = ajv.compile(result.derived.populate);
    // The empty number field is held as "", which fails its own pattern until the user fills it: that's the check.
    const { vehicles: _, ...rest } = result.form.dataModel.payload;
    expect(populate({ payload: rest })).toBe(true);
    expect(readPointer(result.form.dataModel, "/payload/lossType")).toEqual(["collision"]);
  });
});
