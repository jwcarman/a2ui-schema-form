// Checks that a JSON Schema (an MCP tool's inputSchema, say) is inside the subset this library renders, and inlines
// its local `$ref`s. MCP 2026-07-28 lets a tool's inputSchema use any 2020-12 keyword, so many real schemas fall
// outside the subset: every such keyword is reported, never guessed at.
import { ElicitationSchemaError, type JsonSchema, type SchemaProblem } from "./types.js";

const KEYWORDS = new Set([
  "type",
  "properties",
  "required",
  "items",
  "minItems",
  "maxItems",
  "enum",
  "enumNames",
  "const",
  "oneOf",
  "anyOf",
  "minLength",
  "maxLength",
  "pattern",
  "format",
  "minimum",
  "maximum",
  "multipleOf",
  "title",
  "description",
  "default",
  "readOnly",
  "writeOnly",
  "examples",
  "$ref",
  "$defs",
  "$schema",
  "$id",
  "$comment",
  "additionalProperties",
  "x-ui-widget",
  "x-ui-order",
  "x-ui-group",
  "x-ui-sensitive",
  "x-ui-help",
]);

const TYPES = new Set(["string", "number", "integer", "boolean", "object", "array"]);
const FORMATS = new Set(["date", "date-time", "email", "uri"]);
const WIDGETS = new Set(["textarea", "radio", "select"]);

export interface CheckOptions {
  /** `throw` (the default) throws an ElicitationSchemaError; `collect` returns the problems instead. */
  problems?: "throw" | "collect";
}

export interface CheckedSchema {
  /** The schema with every local `$ref` inlined and `$defs` dropped. */
  schema: JsonSchema;
  problems: SchemaProblem[];
}

/** Checks a schema against the elicitation subset and inlines its local `$ref`s. */
export function checkElicitationSchema(schema: JsonSchema, options: CheckOptions = {}): CheckedSchema {
  const checker = new Checker(schema);
  const resolved = checker.root();
  if (checker.problems.length > 0 && options.problems !== "collect") {
    throw new ElicitationSchemaError(checker.problems);
  }
  return { schema: resolved, problems: checker.problems };
}

class Checker {
  readonly problems: SchemaProblem[] = [];
  private readonly defs: Record<string, unknown>;

  constructor(private readonly document: JsonSchema) {
    this.defs = isObject(document.$defs) ? document.$defs : {};
  }

  root(): JsonSchema {
    const resolved = this.node(this.document, "", []);
    if (resolved.type !== "object" || !isObject(resolved.properties)) {
      this.report("notAnObject", "", "The schema must be an object with properties: a form has fields.");
    }
    return resolved;
  }

  private report(code: SchemaProblem["code"], at: string, message: string): void {
    this.problems.push({ code, at, message });
  }

  private node(schema: JsonSchema, at: string, refs: string[]): JsonSchema {
    if (typeof schema.$ref === "string") return this.ref(schema.$ref, at, refs);
    const out: JsonSchema = {};
    for (const [keyword, value] of Object.entries(schema)) {
      if (keyword === "$defs" || keyword === "$schema" || keyword === "$id" || keyword === "$comment") continue;
      if (!KEYWORDS.has(keyword)) {
        // Other vendors' x- keywords (MCP's x-mcp-header) don't change the form. Unknown x-ui- ones are typos.
        if (!keyword.startsWith("x-") || keyword.startsWith("x-ui-")) {
          this.report("unsupportedKeyword", `${at}/${keyword}`, `"${keyword}" isn't in the elicitation subset.`);
        }
        continue;
      }
      out[keyword] = value;
    }
    this.checkLeaf(out, at);
    if (isObject(out.properties)) {
      const properties: Record<string, JsonSchema> = {};
      for (const [name, property] of Object.entries(out.properties)) {
        const where = `${at}/properties/${escape(name)}`;
        if (name === "__proto__") {
          // Assigning it would set an object's prototype, not add a key: the form, the payload and Ajv would disagree.
          this.report("reservedName", where, `"__proto__" can't be a property name: JavaScript objects treat it specially.`);
          continue;
        }
        if (!isObject(property)) {
          // `true` allows any value and `false` none: neither says what field to draw.
          this.report("notASchema", where, `Property "${name}" is ${JSON.stringify(property)}, not a schema: give it a type.`);
        }
        properties[name] = this.node(asSchema(property), where, refs);
      }
      out.properties = properties;
      this.checkOrder(out, at);
    }
    if (isObject(out.items)) out.items = this.node(out.items, `${at}/items`, refs);
    if (out.type === "array") this.checkArray(out, at);
    return out;
  }

  private ref(ref: string, at: string, refs: string[]): JsonSchema {
    if (!ref.startsWith("#/$defs/")) {
      this.report("externalRef", `${at}/$ref`, `Only local refs into $defs are inlined, not "${ref}".`);
      return {};
    }
    if (refs.includes(ref)) {
      this.report("recursiveRef", `${at}/$ref`, `"${ref}" refers to itself; a form can't nest forever.`);
      return {};
    }
    const target = this.defs[ref.slice("#/$defs/".length)];
    if (!isObject(target)) {
      this.report("unknownRef", `${at}/$ref`, `"${ref}" names nothing in $defs.`);
      return {};
    }
    return this.node(target, at, [...refs, ref]);
  }

  private checkLeaf(schema: JsonSchema, at: string): void {
    const type = schema.type;
    if (type !== undefined && (typeof type !== "string" || !TYPES.has(type))) {
      this.report("unsupportedType", `${at}/type`, `Type ${JSON.stringify(type)} isn't one of ${[...TYPES].join(", ")}.`);
    }
    this.checkFormat(schema, at);
    this.checkChoices(schema, at);
    const widget = schema["x-ui-widget"];
    if (widget !== undefined && (typeof widget !== "string" || !WIDGETS.has(widget))) {
      this.report("unknownWidget", `${at}/x-ui-widget`, `Widget ${JSON.stringify(widget)} isn't one of ${[...WIDGETS].join(", ")}.`);
    }
    if (schema.additionalProperties !== undefined && schema.additionalProperties !== false) {
      this.report("unsupportedKeyword", `${at}/additionalProperties`, "A form has a fixed set of fields: additionalProperties may only be false.");
    }
  }

  private checkFormat(schema: JsonSchema, at: string): void {
    const format = schema.format;
    if (schema.writeOnly === true || format === "password") {
      this.report(
        "credentialInForm",
        at,
        "A credential can't be asked for in a form (MCP 2026-07-28); collect it with URL mode elicitation instead.",
      );
    } else if (format !== undefined && (typeof format !== "string" || !FORMATS.has(format))) {
      this.report("unsupportedFormat", `${at}/format`, `Format ${JSON.stringify(format)} isn't one of ${[...FORMATS].join(", ")}.`);
    }
  }

  private checkChoices(schema: JsonSchema, at: string): void {
    if (schema.enum !== undefined && !isStrings(schema.enum)) {
      this.report("unsupportedChoice", `${at}/enum`, "An enum's values must be strings.");
    }
    const labelled = isStrings(schema.enumNames) && Array.isArray(schema.enum) && schema.enumNames.length === schema.enum.length;
    if (schema.enumNames !== undefined && !labelled) {
      this.report("unsupportedChoice", `${at}/enumNames`, "enumNames must be strings, one label for each enum value.");
    }
    if (schema.oneOf !== undefined && !isTitledConsts(schema.oneOf)) {
      this.report("unsupportedChoice", `${at}/oneOf`, "oneOf is only a list of labelled options: { const, title }.");
    }
    if (schema.anyOf !== undefined && !isTitledConsts(schema.anyOf)) {
      this.report("unsupportedChoice", `${at}/anyOf`, "anyOf is only a list of labelled options: { const, title }.");
    }
  }

  private checkArray(schema: JsonSchema, at: string): void {
    const items = isObject(schema.items) ? schema.items : {};
    const choices = Array.isArray(items.enum) || Array.isArray(items.anyOf);
    if (!choices) {
      this.report(
        "unsupportedType",
        `${at}/items`,
        "Only arrays of choices (items with enum or anyOf) are rendered yet; arrays of objects are planned.",
      );
    }
  }

  private checkOrder(schema: JsonSchema, at: string): void {
    const order = schema["x-ui-order"];
    if (order === undefined) return;
    if (!isStrings(order)) {
      this.report("orderNotAList", `${at}/x-ui-order`, `x-ui-order must be a list of property names, not ${JSON.stringify(order)}.`);
      return;
    }
    const properties = schema.properties as Record<string, unknown>;
    for (const name of order) {
      if (!Object.hasOwn(properties, name)) {
        this.report("orderUnknownProperty", `${at}/x-ui-order`, `x-ui-order names "${name}", which isn't a property.`);
      }
    }
  }
}

function isTitledConsts(value: unknown): boolean {
  return Array.isArray(value) && value.every((option) => isObject(option) && typeof option.const === "string");
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asSchema(value: unknown): JsonSchema {
  return isObject(value) ? value : {};
}

function escape(name: string): string {
  return name.replaceAll("~", "~0").replaceAll("/", "~1");
}

function isStrings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}
