// Evaluates a form's A2UI checks the way a renderer does, with @a2ui/web_core's own v1.0 validators, so a test can
// ask "would the client let the user submit this?" without a browser.
import {
  validateEmail,
  validateLength,
  validateNumeric,
  validateRegex,
  validateRequired,
} from "../../node_modules/@a2ui/web_core/src/common/basic_functions.js";

type Call = { "@call": string; args?: Record<string, unknown> };
const isCall = (v: unknown): v is Call => typeof v === "object" && v !== null && "@call" in v;
const isPath = (v: unknown): v is { "@path": string } => typeof v === "object" && v !== null && "@path" in v;

function read(model: unknown, path: string): unknown {
  return path
    .split("/")
    .filter(Boolean)
    .reduce<unknown>((at, key) => (at as Record<string, unknown> | undefined)?.[key], model);
}

function truthy(result: unknown): boolean {
  return typeof result === "object" && result !== null && "valid" in result
    ? Boolean((result as { valid: unknown }).valid)
    : Boolean(result);
}

export function evaluate(condition: unknown, model: unknown): unknown {
  if (isPath(condition)) return read(model, condition["@path"]);
  if (!isCall(condition)) return condition;
  const args = Object.fromEntries(
    Object.entries(condition.args ?? {}).map(([k, v]) => [
      k,
      Array.isArray(v) ? v.map((x) => evaluate(x, model)) : evaluate(v, model),
    ]),
  );
  switch (condition["@call"]) {
    case "required":
      return validateRequired(args.value);
    case "regex":
      return validateRegex(args.value, String(args.pattern));
    case "length":
      return validateLength(args.value, args.min as number | undefined, args.max as number | undefined);
    case "numeric":
      return validateNumeric(args.value, args.min as number | undefined, args.max as number | undefined);
    case "email":
      return validateEmail(args.value);
    case "and":
      return (args.values as unknown[]).every(truthy);
    case "or":
      return (args.values as unknown[]).some(truthy);
    case "not":
      return !truthy(args.value);
    default:
      throw new Error(`No evaluator for ${condition["@call"]}`);
  }
}

/** The checks that fail on this data model, by message. */
export function failingChecks(checks: Array<{ condition: unknown; message: string }>, model: unknown): string[] {
  return checks.filter((check) => !truthy(evaluate(check.condition, model))).map((check) => check.message);
}
