// Runs a rendered surface back through a2ui-surface-schema and compares what it says the surface holds with the
// schema the form was rendered from. Nothing may be invented; what the client can't check is listed, because the host
// must enforce it.
import { surfaceSchema, type CatalogDocument } from "@jwcarman/a2ui-surface-schema";
import {
  basicBinding,
  buildFormTree,
  checkElicitationSchema,
  renderForm,
  type Binding,
  type JsonSchema,
  type Meta,
} from "../src";
import { fields } from "../src/render";
import basic from "./fixtures/basic-catalog.json";

const basicCatalog = basic as unknown as CatalogDocument;
const CONSTRAINTS = [
  "minLength",
  "maxLength",
  "pattern",
  "format",
  "minimum",
  "maximum",
  "multipleOf",
  "minItems",
  "maxItems",
];

function schemaAt(schema: JsonSchema, pointer: string): JsonSchema | undefined {
  let current: JsonSchema | undefined = schema;
  for (const token of pointer.slice(1).split("/")) {
    current = (current?.properties as Record<string, JsonSchema> | undefined)?.[token];
  }
  return current;
}

export function roundTrip(
  schema: JsonSchema,
  values: Record<string, unknown>,
  meta: Meta = {},
  binding: Binding = basicBinding,
  catalog: CatalogDocument = basicCatalog,
) {
  const form = renderForm({ schema, values, meta, summary: "s" }, binding);
  const derived = surfaceSchema(catalog, form.components);
  const held = defined((derived.events.accept?.properties as Record<string, JsonSchema>).payload, "accept's payload");
  const tree = buildFormTree({ schema: checkElicitationSchema(schema).schema, values, meta, summary: "s" });
  const mismatches: string[] = [];
  const invented: string[] = [];
  const clientCannotCheck: string[] = [];
  for (const field of fields(tree.fields)) {
    if (field.kind === "locked") continue;
    const surface = schemaAt(held, field.pointer);
    const expected = binding.encoding?.(field)?.schema ?? { type: field.schema.type };
    // A catalog number (the Slider's value) can't say "integer": the host checks it.
    if (expected.type === "integer" && surface?.type === "number") clientCannotCheck.push(`${field.pointer} integer`);
    else if (surface?.type !== expected.type)
      mismatches.push(`${field.pointer}: ${String(surface?.type)} != ${String(expected.type)}`);
    for (const keyword of CONSTRAINTS) {
      if (surface?.[keyword] !== undefined && surface[keyword] !== field.schema[keyword] && keyword !== "pattern") {
        invented.push(`${field.pointer} ${keyword}`);
      }
      if (field.schema[keyword] !== undefined && surface?.[keyword] === undefined)
        clientCannotCheck.push(`${field.pointer} ${keyword}`);
    }
  }
  return { form, derived, mismatches, invented, clientCannotCheck };
}

/** The value, or a failed test naming what was missing. */
export function defined<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`Expected ${what}, got undefined.`);
  return value;
}
