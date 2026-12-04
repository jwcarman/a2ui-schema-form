// The schema's constraints as A2UI checks (the basic catalog's functions, which every A2UI v1.0 catalog keeps), so
// the client validates as the user types. Shared by the bindings; each decides what its number inputs can check.
import type { FieldNode } from "../types.js";

export type Check = { condition: Record<string, unknown>; message: string };

/** Checks for a field whose value is at `path`. `numeric` adds a range check for a number input that holds numbers. */
export function constraintChecks(node: FieldNode, path: string, options: { numeric: boolean }): Check[] {
  const value = { "@path": path };
  const checks: Check[] = [];
  const call = (name: string, args: Record<string, unknown>, message: string) =>
    checks.push({ condition: { "@call": name, args: { value, ...args } }, message });
  const { schema } = node;
  // A checkbox always holds true or false, so "required" would only ever demand true.
  if (node.required && node.kind !== "toggle") call("required", {}, `${node.label} is required.`);
  if (node.kind === "text" || node.kind === "date") {
    const length = bounds(schema.minLength, schema.maxLength);
    if (length) call("length", length, rangeMessage(node.label, length, "characters"));
    if (typeof schema.pattern === "string") call("regex", { pattern: schema.pattern }, `${node.label} isn't in the expected format.`);
    if (node.kind === "text" && node.variant === "email") call("email", {}, `${node.label} must be an email address.`);
  }
  if (node.kind === "number" && options.numeric) {
    const range = bounds(schema.minimum, schema.maximum);
    if (range) call("numeric", range, rangeMessage(node.label, range, ""));
  }
  return checks;
}

function bounds(min: unknown, max: unknown): { min?: number; max?: number } | undefined {
  const out = { ...(typeof min === "number" ? { min } : {}), ...(typeof max === "number" ? { max } : {}) };
  return Object.keys(out).length > 0 ? out : undefined;
}

function rangeMessage(label: string, range: { min?: number; max?: number }, unit: string): string {
  const suffix = unit === "" ? "" : ` ${unit}`;
  if (range.min !== undefined && range.max !== undefined) return `${label} must be ${range.min} to ${range.max}${suffix}.`;
  if (range.min !== undefined) return `${label} must be at least ${range.min}${suffix}.`;
  return `${label} must be at most ${range.max}${suffix}.`;
}
