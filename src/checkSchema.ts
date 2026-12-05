// Checks that a JSON Schema (an MCP tool's inputSchema, say) is inside the subset this library renders, and inlines
// its local `$ref`s. MCP 2026-07-28 lets a tool's inputSchema use any 2020-12 keyword, so many real schemas fall
// outside the subset: every such keyword is reported, never guessed at.
import { isHostPattern } from "./pattern.js";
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
/** Keywords that are dropped without a word: they don't change the form ($defs are inlined where referenced). */
const IGNORED = new Set(["$defs", "$schema", "$id", "$comment"]);
/** Keywords that describe a value without constraining it: beside a `$ref`, they replace the target's. */
const ANNOTATIONS = new Set(["title", "description", "default", "examples", "readOnly", "writeOnly", "$comment"]);

/**
 * What each keyword's value must be, so a schema that renders also compiles and validates on the host: Ajv throws
 * on `pattern: "("` or `required: "a"` when the user submits, long after the form was shown.
 */
const VALUES: Record<string, [test: (value: unknown) => boolean, expected: string]> = {
  required: [
    (value) => isStrings(value) && new Set(value).size === value.length,
    "a list of property names, each once",
  ],
  minLength: [isCount, "a whole number, 0 or more"],
  maxLength: [isCount, "a whole number, 0 or more"],
  minItems: [isCount, "a whole number, 0 or more"],
  maxItems: [isCount, "a whole number, 0 or more"],
  minimum: [Number.isFinite, "a number"],
  maximum: [Number.isFinite, "a number"],
  multipleOf: [(value) => Number.isFinite(value) && (value as number) > 0, "a number above 0"],
  pattern: [
    isHostPattern,
    "a regular expression both RE2 and JavaScript run, of modest size: no lookaround or backreferences",
  ],
  title: [isString, "a string"],
  description: [isString, "a string"],
  "x-ui-help": [isString, "a string"],
  "x-ui-group": [isString, "a string"],
  readOnly: [isBoolean, "true or false"],
  writeOnly: [isBoolean, "true or false"],
  "x-ui-sensitive": [isBoolean, "true or false"],
  enum: [(value) => Array.isArray(value) && value.length > 0, "a list of at least one value"],
  oneOf: [(value) => Array.isArray(value) && value.length > 0, "a list of at least one option"],
  anyOf: [(value) => Array.isArray(value) && value.length > 0, "a list of at least one option"],
  properties: [isObject, "an object of property schemas"],
  items: [isObject, "a schema"],
  examples: [Array.isArray, "a list"],
};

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
  // Not an object (null, say) is reported as notAnObject, not a TypeError.
  const checker = new Checker(asSchema(schema));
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
    if (typeof schema.$ref === "string") {
      const { $ref: ref, ...siblings } = schema;
      const target = this.target(ref as string, at, refs);
      return target === undefined
        ? {}
        : this.node(this.merge(target, siblings, ref as string, at), at, [...refs, ref as string]);
    }
    const out = this.keywords(schema, at);
    this.checkLeaf(out, at);
    if (isObject(out.properties)) {
      out.properties = this.properties(out.properties, at, refs);
      this.checkOrder(out, at);
    }
    this.checkRequired(out, at);
    if (isObject(out.items)) out.items = this.node(out.items, `${at}/items`, refs);
    if (out.type === "array") this.checkArray(out, at);
    return out;
  }

  /** The keywords of the subset whose values are of the right kind; every other one is reported and left out. */
  private keywords(schema: JsonSchema, at: string): JsonSchema {
    const out: JsonSchema = {};
    for (const [keyword, value] of Object.entries(schema)) {
      if (IGNORED.has(keyword)) continue;
      if (!KEYWORDS.has(keyword)) {
        // Other vendors' x- keywords (MCP's x-mcp-header) don't change the form. Unknown x-ui- ones are typos.
        if (!keyword.startsWith("x-") || keyword.startsWith("x-ui-")) {
          this.report("unsupportedKeyword", `${at}/${keyword}`, `"${keyword}" isn't in the elicitation subset.`);
        }
        continue;
      }
      const rule = VALUES[keyword];
      if (rule !== undefined && !rule[0](value)) {
        this.report(
          "invalidValue",
          `${at}/${keyword}`,
          `"${keyword}" must be ${rule[1]}, not ${JSON.stringify(value)}.`,
        );
        continue;
      }
      out[keyword] = value;
    }
    return out;
  }

  /** Each property's schema, checked; a `__proto__` property is reported and left out. */
  private properties(properties: Record<string, unknown>, at: string, refs: string[]): Record<string, JsonSchema> {
    const out: Record<string, JsonSchema> = {};
    for (const [name, property] of Object.entries(properties)) {
      const where = `${at}/properties/${escape(name)}`;
      if (name === "__proto__") {
        // Assigning it would set an object's prototype, not add a key: the form, the payload and Ajv would disagree.
        this.report(
          "reservedName",
          where,
          `"__proto__" can't be a property name: JavaScript objects treat it specially.`,
        );
        continue;
      }
      if (!isObject(property)) {
        // `true` allows any value and `false` none: neither says what field to draw.
        this.report(
          "notASchema",
          where,
          `Property "${name}" is ${JSON.stringify(property)}, not a schema: give it a type.`,
        );
      }
      out[name] = this.node(asSchema(property), where, refs);
    }
    return out;
  }

  /** The schema a `$ref` names, or undefined (reported) when it can't be inlined. */
  private target(ref: string, at: string, refs: string[]): JsonSchema | undefined {
    if (!ref.startsWith("#/$defs/")) {
      this.report("externalRef", `${at}/$ref`, `Only local refs into $defs are inlined, not "${ref}".`);
      return undefined;
    }
    if (refs.includes(ref)) {
      this.report("recursiveRef", `${at}/$ref`, `"${ref}" refers to itself; a form can't nest forever.`);
      return undefined;
    }
    const target = this.defs[ref.slice("#/$defs/".length)];
    if (!isObject(target)) {
      this.report("unknownRef", `${at}/$ref`, `"${ref}" names nothing in $defs.`);
      return undefined;
    }
    return target;
  }

  /**
   * The `$ref`'s target with the keywords beside it, which apply too (2020-12): dropping them would validate on the
   * host against a laxer schema than the tool's. A sibling annotation (a title, readOnly) wins; a constraint the
   * target lacks is added; one it has with another value is reported, because both can't be one field's.
   */
  private merge(target: JsonSchema, siblings: JsonSchema, ref: string, at: string): JsonSchema {
    const merged: JsonSchema = { ...target };
    for (const [keyword, value] of Object.entries(siblings)) {
      if (keyword === "readOnly" || keyword === "writeOnly") {
        // Both apply, so true on either side wins: readOnly: false beside a $ref can't unlock its target.
        merged[keyword] = target[keyword] === true || value === true;
      } else if (ANNOTATIONS.has(keyword) || keyword.startsWith("x-") || !Object.hasOwn(target, keyword)) {
        merged[keyword] = value;
      } else if (JSON.stringify(target[keyword]) !== JSON.stringify(value)) {
        this.report(
          "refConflict",
          `${at}/${keyword}`,
          `"${keyword}" beside $ref differs from the one in "${ref}"; both would apply.`,
        );
      }
    }
    return merged;
  }

  private checkLeaf(schema: JsonSchema, at: string): void {
    const type = schema.type;
    if (type !== undefined && (typeof type !== "string" || !TYPES.has(type))) {
      this.report(
        "unsupportedType",
        `${at}/type`,
        `Type ${JSON.stringify(type)} isn't one of ${[...TYPES].join(", ")}.`,
      );
    }
    this.checkFormat(schema, at);
    this.checkChoices(schema, at);
    const widget = schema["x-ui-widget"];
    if (widget !== undefined && (typeof widget !== "string" || !WIDGETS.has(widget))) {
      this.report(
        "unknownWidget",
        `${at}/x-ui-widget`,
        `Widget ${JSON.stringify(widget)} isn't one of ${[...WIDGETS].join(", ")}.`,
      );
    }
    if (schema.additionalProperties !== undefined && schema.additionalProperties !== false) {
      this.report(
        "unsupportedKeyword",
        `${at}/additionalProperties`,
        "A form has a fixed set of fields: additionalProperties may only be false.",
      );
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
      this.report(
        "unsupportedFormat",
        `${at}/format`,
        `Format ${JSON.stringify(format)} isn't one of ${[...FORMATS].join(", ")}.`,
      );
    }
  }

  private checkChoices(schema: JsonSchema, at: string): void {
    if (schema.enum !== undefined && !isStrings(schema.enum)) {
      this.report("unsupportedChoice", `${at}/enum`, "An enum's values must be strings.");
    }
    const labelled =
      isStrings(schema.enumNames) && Array.isArray(schema.enum) && schema.enumNames.length === schema.enum.length;
    if (schema.enumNames !== undefined && !labelled) {
      this.report("unsupportedChoice", `${at}/enumNames`, "enumNames must be strings, one label for each enum value.");
    }
    if (schema.oneOf !== undefined && !isTitledConsts(schema.oneOf)) {
      this.report(
        "unsupportedChoice",
        `${at}/oneOf`,
        "oneOf is only a list of labelled options: { const, title }, both strings.",
      );
    }
    if (schema.anyOf !== undefined && !isTitledConsts(schema.anyOf)) {
      this.report(
        "unsupportedChoice",
        `${at}/anyOf`,
        "anyOf is only a list of labelled options: { const, title }, both strings.",
      );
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

  /** A required name with no property can never be given: the form could never be submitted. */
  private checkRequired(schema: JsonSchema, at: string): void {
    const properties = isObject(schema.properties) ? schema.properties : {};
    for (const name of (schema.required ?? []) as string[]) {
      if (!Object.hasOwn(properties, name)) {
        this.report("requiredUnknownProperty", `${at}/required`, `required names "${name}", which isn't a property.`);
      }
    }
  }

  private checkOrder(schema: JsonSchema, at: string): void {
    const order = schema["x-ui-order"];
    if (order === undefined) return;
    if (!isStrings(order)) {
      this.report(
        "orderNotAList",
        `${at}/x-ui-order`,
        `x-ui-order must be a list of property names, not ${JSON.stringify(order)}.`,
      );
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

/**
 * Options are `{ const, title? }` and nothing else: they never pass through the checks a schema does, so a
 * `pattern` or `$ref` in one would reach Ajv unchecked and throw when the user submits.
 */
function isTitledConsts(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.every(
      (option) =>
        isObject(option) &&
        typeof option.const === "string" &&
        (option.title === undefined || typeof option.title === "string") &&
        Object.keys(option).every((key) => key === "const" || key === "title"),
    )
  );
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

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isBoolean(value: unknown): value is boolean {
  return typeof value === "boolean";
}

function isCount(value: unknown): boolean {
  return Number.isInteger(value) && (value as number) >= 0;
}

function isStrings(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}
