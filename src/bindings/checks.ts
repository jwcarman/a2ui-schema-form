// The schema's constraints as A2UI checks (the basic catalog's functions, which every A2UI v1.0 catalog keeps), so
// the client validates as the user types. Shared by the bindings; each decides what its number inputs can check.
import type { FieldNode } from "../types.js";
import { fitsA2uiRegex } from "./a2uiRegex.js";

export interface Check {
  condition: Record<string, unknown>;
  message: string;
}

/** Matches what a number box may hold as text: digits, an optional fraction and an exponent, as JSON writes them. */
export const INTEGER_PATTERN = String.raw`^-?[0-9]+([eE]\+?[0-9]+)?$`;
export const NUMBER_PATTERN = String.raw`^-?[0-9]+(\.[0-9]+)?([eE][-+]?[0-9]+)?$`;

export interface CheckOptions {
  /** Add a range check (`numeric`): for inputs that hold a number, or a number's text. */
  numeric: boolean;
  /** Check the text of a number input that holds a string: a whole number, or any number. */
  numberText?: boolean;
}

/** Adds one check, calling the named basic-catalog function on the field's value. */
type AddCheck = (name: string, args: Record<string, unknown>, message: string) => void;

/** Checks for a field whose value is at `path`. */
export function constraintChecks(node: FieldNode, path: string, options: CheckOptions): Check[] {
  const checks: Check[] = [];
  const call = checkAdder(node, { "@path": path }, checks);
  if (node.required && needsValue(node)) call("required", {}, `${node.label} is required.`);
  if (node.kind === "text" || node.kind === "date") textChecks(node, call);
  if (node.kind === "number") numberChecks(node, options, call);
  return checks;
}

function checkAdder(node: FieldNode, value: { "@path": string }, checks: Check[]): AddCheck {
  return (name, args, message) => {
    const condition = { "@call": name, args: { value, ...args } };
    // An optional field may be left empty, and an empty value is sent as missing. A check an empty value would fail
    // becomes "empty, or valid". Only those: a plain check is what a2ui-surface-schema reads back as a constraint.
    const optional = !node.required && name !== "required" && !passesWhenEmpty(name, args);
    if (!optional) {
      checks.push({ condition, message });
      return;
    }
    const empty = { "@call": "not", args: { value: { "@call": "required", args: { value } } } };
    checks.push({ condition: { "@call": "or", args: { values: [empty, condition] } }, message });
  };
}

/**
 * A checkbox always holds true or false, so "required" would only ever demand true. A required list is there even
 * when empty, so it needs an item only when minItems says so (the client's "required" refuses an empty list).
 */
function needsValue(node: FieldNode): boolean {
  if (node.kind === "choice" && node.multiple) return Number(node.schema.minItems ?? 0) >= 1;
  return node.kind !== "toggle";
}

function textChecks(node: Extract<FieldNode, { kind: "text" | "date" }>, call: AddCheck): void {
  const { schema } = node;
  const length = bounds(schema.minLength, schema.maxLength);
  if (length) call("length", length, rangeMessage(node.label, length, "characters"));
  if (typeof schema.pattern === "string" && fitsA2uiRegex(schema.pattern))
    call("regex", { pattern: schema.pattern }, `${node.label} isn't in the expected format.`);
  if (node.kind === "text" && node.variant === "email") call("email", {}, `${node.label} must be an email address.`);
}

function numberChecks(node: Extract<FieldNode, { kind: "number" }>, options: CheckOptions, call: AddCheck): void {
  if (options.numberText === true) {
    const pattern = node.integer ? INTEGER_PATTERN : NUMBER_PATTERN;
    const what = node.integer ? "a whole number" : "a number";
    call("regex", { pattern }, `${node.label} must be ${what}.`);
  }
  if (options.numeric) {
    const range = bounds(node.schema.minimum, node.schema.maximum);
    if (range) call("numeric", range, rangeMessage(node.label, range, ""));
  }
}

function passesWhenEmpty(name: string, args: Record<string, unknown>): boolean {
  return name === "length" && args.min === undefined;
}

function bounds(min: unknown, max: unknown): { min?: number; max?: number } | undefined {
  const out = { ...(typeof min === "number" ? { min } : {}), ...(typeof max === "number" ? { max } : {}) };
  return Object.keys(out).length > 0 ? out : undefined;
}

function rangeMessage(label: string, range: { min?: number; max?: number }, unit: string): string {
  const suffix = unit === "" ? "" : ` ${unit}`;
  if (range.min !== undefined && range.max !== undefined)
    return `${label} must be ${range.min} to ${range.max}${suffix}.`;
  if (range.min !== undefined) return `${label} must be at least ${range.min}${suffix}.`;
  return `${label} must be at most ${range.max}${suffix}.`;
}
