// Turns a checked elicitation schema plus the agent's values into the neutral form tree: schema concepts only, no
// catalog. The same inputs always give the same tree, so a binding's output can be snapshot-tested per schema.
import type {
  ChoiceOption,
  FieldNode,
  FieldStatus,
  FormNode,
  FormStatus,
  FormTree,
  JsonSchema,
  Meta,
  SectionNode,
  ValueMeta,
} from "./types.js";

export interface FormRequest {
  /** A schema that passed checkElicitationSchema (use the schema it returns: refs inlined). */
  schema: JsonSchema;
  /** The payload so far; partial is fine. */
  values: Record<string, unknown>;
  meta?: Meta;
  /** The form's heading. Defaults to the schema's title, then "Please confirm". */
  title?: string;
  /** One or two sentences shown above the form: what happens on approve. */
  summary: string;
  /** Defaults to "Approve". */
  approveLabel?: string;
  /** Inferred values below this confidence count as "to check". Defaults to 0.6. */
  lowConfidence?: number;
}

/** Long text is chosen for x-ui-widget textarea, or for a string that may run past this many characters. */
const LONG_TEXT_LENGTH = 200;

export function buildFormTree(request: FormRequest): FormTree {
  const status: FormStatus = { confirmed: 0, toCheck: 0, missing: 0 };
  const meta = request.meta ?? {};
  const walker = new Walker(meta, request.lowConfidence ?? 0.6, status);
  const fields = walker.object(request.schema, request.values, "", false);
  // A lock that names nothing would leave the value it meant to pin editable: fail instead of rendering.
  const stray = Object.keys(meta).filter((pointer) => meta[pointer]?.locked === true && !walker.seen.has(pointer));
  if (stray.length > 0) {
    throw new Error(
      `meta locks ${stray.map((pointer) => JSON.stringify(pointer)).join(", ")}, which the schema has no field or section at.`,
    );
  }
  return {
    title: request.title ?? (typeof request.schema.title === "string" ? request.schema.title : "Please confirm"),
    summary: request.summary,
    approveLabel: request.approveLabel ?? "Approve",
    status,
    fields,
  };
}

class Walker {
  /** Every field's and section's pointer. */
  readonly seen = new Set<string>();

  constructor(
    private readonly meta: Meta,
    private readonly lowConfidence: number,
    private readonly status: FormStatus,
  ) {}

  /** `locked`: a section above is locked (by meta or readOnly), so every field in this one is too. */
  object(schema: JsonSchema, values: unknown, pointer: string, locked: boolean): FormNode[] {
    const properties = (schema.properties ?? {}) as Record<string, JsonSchema>;
    const required = new Set(Array.isArray(schema.required) ? (schema.required as string[]) : []);
    const record = isRecord(values) ? values : {};
    const nodes: FormNode[] = [];
    const groups = new Map<string, SectionNode>();
    for (const [name, property] of fieldOrder(schema, properties)) {
      const value = Object.hasOwn(record, name) ? record[name] : undefined;
      const node = this.property(name, property, value, `${pointer}/${escape(name)}`, required.has(name), locked);
      const group = property["x-ui-group"];
      if (typeof group !== "string") {
        nodes.push(node);
        continue;
      }
      let section = groups.get(group);
      if (section === undefined) {
        section = {
          kind: "section",
          pointer: `${pointer}#${group}`,
          label: group,
          required: false,
          group: true,
          children: [],
        };
        groups.set(group, section);
        nodes.push(section);
      }
      section.children.push(node);
    }
    return nodes;
  }

  private property(
    name: string,
    schema: JsonSchema,
    value: unknown,
    pointer: string,
    required: boolean,
    lockedAbove: boolean,
  ): FormNode {
    this.seen.add(pointer);
    const label = typeof schema.title === "string" ? schema.title : humanize(name);
    const meta = (Object.hasOwn(this.meta, pointer) ? this.meta[pointer] : undefined) ?? {};
    const locked = lockedAbove || meta.locked === true || schema.readOnly === true;
    if (schema.type === "object") {
      return {
        kind: "section",
        pointer,
        label,
        required,
        group: false,
        children: this.object(schema, value, pointer, locked),
      };
    }
    const defaulted = value === undefined && schema.default !== undefined;
    const initial = defaulted ? schema.default : value;
    const status = this.classify(initial, meta, defaulted);
    this.status[status]++;
    const base = {
      value: initial,
      defaulted,
      status,
      lowConfidence: (meta.confidence ?? 1) < this.lowConfidence,
      pointer,
      label,
      required,
      sensitive: schema["x-ui-sensitive"] === true,
      meta,
      schema,
      ...(typeof schema.description === "string" ? { description: schema.description } : {}),
      ...(typeof schema["x-ui-help"] === "string" ? { help: schema["x-ui-help"] } : {}),
    };
    if (locked) return { ...base, kind: "locked" };
    return { ...base, ...leaf(schema) } as FieldNode;
  }

  private classify(value: unknown, meta: ValueMeta, defaulted: boolean): FieldStatus {
    if (isEmpty(value) || meta.source === "missing") return "missing";
    // A default is nobody's answer yet, so the user should look at it.
    if (defaulted || meta.source === "inferred" || (meta.confidence ?? 1) < this.lowConfidence) return "toCheck";
    return "confirmed";
  }
}

function leaf(schema: JsonSchema): { kind: FieldNode["kind"] } & Record<string, unknown> {
  if (schema.type === "boolean") return { kind: "toggle" };
  if (schema.type === "number" || schema.type === "integer")
    return { kind: "number", integer: schema.type === "integer" };
  if (schema.type === "array") {
    return { kind: "choice", multiple: true, options: options((schema.items ?? {}) as JsonSchema) };
  }
  if (Array.isArray(schema.enum) || Array.isArray(schema.oneOf) || Array.isArray(schema.anyOf)) {
    return { kind: "choice", multiple: false, options: options(schema) };
  }
  if (schema.format === "date" || schema.format === "date-time")
    return { kind: "date", withTime: schema.format === "date-time" };
  if (schema.format === "email") return { kind: "text", variant: "email" };
  if (schema.format === "uri") return { kind: "text", variant: "uri" };
  const long =
    schema["x-ui-widget"] === "textarea" ||
    (typeof schema.maxLength === "number" && schema.maxLength > LONG_TEXT_LENGTH);
  return { kind: "text", variant: long ? "long" : "short" };
}

function options(schema: JsonSchema): ChoiceOption[] {
  const titled = (schema.oneOf ?? schema.anyOf) as { const: string; title?: string }[] | undefined;
  if (titled !== undefined)
    return titled.map((option) => ({ value: option.const, label: option.title ?? option.const }));
  // enumNames: the legacy (pre-2025-11-25) way to label enum values, still sent by servers.
  const names = Array.isArray(schema.enumNames) ? (schema.enumNames as string[]) : [];
  return ((schema.enum ?? []) as string[]).map((value, index) => ({ value, label: names[index] ?? value }));
}

function fieldOrder(schema: JsonSchema, properties: Record<string, JsonSchema>): [string, JsonSchema][] {
  const order = Array.isArray(schema["x-ui-order"]) ? (schema["x-ui-order"] as string[]) : [];
  const named = [...new Set(order)].filter((name) => Object.hasOwn(properties, name));
  // x-ui-order's names first, in its order; the rest after, in the schema's. The sort is stable.
  const rank = (name: string) => (named.includes(name) ? named.indexOf(name) : named.length);
  return Object.entries(properties).sort(([a], [b]) => rank(a) - rank(b));
}

function humanize(name: string): string {
  const words = name.replaceAll(/([a-z0-9])([A-Z])/g, "$1 $2").replaceAll(/[_-]+/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1).toLowerCase();
}

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === "" || (Array.isArray(value) && value.length === 0);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function escape(name: string): string {
  return name.replaceAll("~", "~0").replaceAll("/", "~1");
}
