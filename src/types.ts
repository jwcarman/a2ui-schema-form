// The shapes this library reads and writes. Everything here is plain JSON.

/** A JSON Schema (2020-12) fragment. */
export type JsonSchema = { [keyword: string]: unknown };

/** Where a prefilled value came from. */
export type Source = "user" | "inferred" | "lookup" | "missing";

/** What the agent knows about one value. Sent with the values, never in the schema, so one schema serves every call. */
export interface ValueMeta {
  source?: Source;
  /** 0 to 1. Below the form's threshold the field asks the user to check it. */
  confidence?: number;
  /** Shown read-only. The host keeps the prefilled value whatever comes back. */
  locked?: boolean;
  /** One short line on why: "From the policy on file". */
  note?: string;
}

/** Per-value metadata keyed by JSON Pointer into the payload (`/location/city`). */
export type Meta = Record<string, ValueMeta>;

/** A problem found in an elicitation schema. */
export type SchemaProblemCode =
  | "notAnObject"
  | "notASchema"
  | "invalidValue"
  | "reservedName"
  | "unsupportedKeyword"
  | "unsupportedType"
  | "unsupportedFormat"
  | "unsupportedChoice"
  | "externalRef"
  | "unknownRef"
  | "recursiveRef"
  | "refConflict"
  | "credentialInForm"
  | "unknownWidget"
  | "orderNotAList"
  | "orderUnknownProperty"
  | "requiredUnknownProperty";

export interface SchemaProblem {
  code: SchemaProblemCode;
  /** JSON Pointer into the schema. */
  at: string;
  message: string;
}

/** Thrown when an elicitation schema is outside the subset this library renders. Lists every problem found. */
export class ElicitationSchemaError extends Error {
  readonly problems: SchemaProblem[];

  constructor(problems: SchemaProblem[]) {
    super(
      `The schema can't be rendered as a confirmation form:\n${problems
        .map((problem) => `- ${problem.code} at ${problem.at || "/"}: ${problem.message}`)
        .join("\n")}`,
    );
    this.name = "ElicitationSchemaError";
    this.problems = problems;
  }
}

/** One labelled option of a choice. */
export interface ChoiceOption {
  value: string;
  label: string;
}

interface FieldBase {
  /** JSON Pointer into the payload. */
  pointer: string;
  label: string;
  description?: string;
  help?: string;
  required: boolean;
  /** Never echo the value back into the agent's context. */
  sensitive: boolean;
  meta: ValueMeta;
  /** The field's own (dereferenced) schema, for constraints. */
  schema: JsonSchema;
  /** What the form starts with: the agent's value, else the schema's `default`. */
  value: unknown;
  /** The value came from the schema's `default`, not from the agent. */
  defaulted: boolean;
  /** What the form's status strip counts this field as. */
  status: FieldStatus;
  /** Its confidence is below the request's `lowConfidence`: the bindings ask the user to check it. */
  lowConfidence: boolean;
}

/**
 * `confirmed`: the user's own value, or one looked up. `toCheck`: an agent's guess, a value below the form's confidence
 * threshold, or a schema default: nobody's answer yet. `missing`: no value.
 */
export type FieldStatus = "confirmed" | "toCheck" | "missing";

/** The neutral form tree: schema concepts, no catalog. A binding turns each node into components. */
export type FieldNode =
  | (FieldBase & { kind: "text"; variant: "short" | "long" | "email" | "uri" })
  | (FieldBase & { kind: "date"; withTime: boolean })
  | (FieldBase & { kind: "number"; integer: boolean })
  | (FieldBase & { kind: "toggle" })
  | (FieldBase & { kind: "choice"; options: ChoiceOption[]; multiple: boolean })
  | (FieldBase & { kind: "locked" });

export interface SectionNode {
  kind: "section";
  pointer: string;
  label: string;
  /** An object its parent requires: submitted as `{}` even when every field in it is left empty. False for an x-ui-group. */
  required: boolean;
  /** An x-ui-group: no object of its own, only fields of the object around it shown together. */
  group: boolean;
  children: FormNode[];
}

export type FormNode = FieldNode | SectionNode;

export interface FormStatus {
  confirmed: number;
  toCheck: number;
  missing: number;
}

export interface FormTree {
  title: string;
  summary: string;
  approveLabel: string;
  status: FormStatus;
  fields: FormNode[];
}
