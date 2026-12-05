// The host's side: check what the user approved, then mint a token that binds execution to exactly that payload.
// Approval is enforced, not cosmetic: the target action runs only with a payload whose token verifies.
import { createHmac, timingSafeEqual } from "node:crypto";
import { Ajv2020, type ErrorObject, type ValidateFunction } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import type { Binding } from "./binding.js";
import { checkElicitationSchema } from "./checkSchema.js";
import { re2 } from "./pattern.js";
import { buildFormTree, type FormRequest } from "./formTree.js";
import { decodePayload, fields, readPointer, writePointer } from "./render.js";
import type { FieldNode } from "./types.js";

export interface SubmissionRequest {
  /** What the form was rendered from. The host keeps it; it is never taken back from the client. */
  form: FormRequest;
  binding: Binding;
  /** The accept event's `payload` context value, as the renderer sent it. */
  submitted: unknown;
}

export interface AcceptRequest extends SubmissionRequest {
  /** The tool or API the payload is for: `claims.create_fnol`. Part of what the token binds. */
  actionId: string;
  /** The host's signing secret. */
  secret: string | Buffer;
}

export interface SubmissionErrors {
  action: "invalid";
  errors: Array<{ pointer: string; message: string }>;
}

export type SubmissionResult =
  | {
      action: "accept";
      /** The validated payload: locked values from the original, everything else as the user left it. */
      content: Record<string, unknown>;
      /** Pointers to the values the user changed. */
      changed: string[];
      /** Pointers to the values to check that came back unchanged (see `unreviewed` on AcceptResult). */
      unreviewed: string[];
    }
  | SubmissionErrors;

export type AcceptResult =
  | {
      action: "accept";
      content: Record<string, unknown>;
      changed: string[];
      /**
       * Pointers to the values the form asked the user to check (an agent's guess, a low-confidence value, a schema
       * default) that came back unchanged. Unchanged can mean "checked and agreed" or "never looked": the host decides
       * whether to accept it, warn, or ask again. Locked values are never listed: the user couldn't change them.
       */
      unreviewed: string[];
      /** Binds execution to `content`; check it with verifyConfirmation. */
      token: string;
    }
  | SubmissionErrors;

// strict is off for the x-ui- keywords; strictNumbers stays on, so NaN and Infinity are never numbers.
// multipleOfPrecision: 0.3 is a multiple of 0.1, and so is the 0.30000000000000004 a slider sends.
// code.regExp: every pattern runs in RE2's linear time, so a hostile one can't hang the host (ReDoS).
const ajv = new Ajv2020({ strict: false, strictNumbers: true, allErrors: true, multipleOfPrecision: 9, code: { regExp: re2 } });
(addFormats as unknown as (ajv: Ajv2020) => void)(ajv);

/** Decodes and re-validates an accept event against the registered schema, and mints the confirmation token. */
export function acceptSubmission(request: AcceptRequest): AcceptResult {
  const result = checkSubmission(request);
  if (result.action === "invalid") return result;
  return { ...result, token: confirmationToken(request.secret, request.actionId, result.content) };
}

/**
 * Decodes and re-validates an accept event against the registered schema, without a token: for a flow where the
 * agent never holds the values between approval and use, such as MCP elicitation.
 */
export function checkSubmission(request: SubmissionRequest): SubmissionResult {
  const { schema } = checkElicitationSchema(request.form.schema);
  const tree = buildFormTree({ ...request.form, schema });
  const content = decodePayload(tree, request.binding, request.submitted);
  for (const field of fields(tree.fields)) {
    if (field.kind === "locked" && field.value !== undefined) writePointer(content, field.pointer, field.value);
  }
  const validate = compiled(schema);
  if (!validate(content)) {
    return { action: "invalid", errors: (validate.errors ?? []).map(toError) };
  }
  const unchanged = (field: FieldNode) => sameValue(field.value, readPointer(content, field.pointer));
  const all = fields(tree.fields);
  const changed = all.filter((field) => !unchanged(field)).map((field) => field.pointer);
  const unreviewed = all
    .filter((field) => field.status === "toCheck" && field.kind !== "locked" && unchanged(field))
    .map((field) => field.pointer);
  return { action: "accept", content, changed, unreviewed };
}

/** Compiling a schema costs far more than validating with it, so the last few are kept, keyed by their JSON. */
const COMPILED_LIMIT = 64;
const compiledSchemas = new Map<string, ValidateFunction>();

function compiled(schema: object): ValidateFunction {
  const key = canonicalJson(schema);
  let validate = compiledSchemas.get(key);
  if (validate === undefined) {
    validate = ajv.compile(schema);
    if (compiledSchemas.size >= COMPILED_LIMIT) compiledSchemas.delete(compiledSchemas.keys().next().value as string);
  }
  compiledSchemas.delete(key);
  compiledSchemas.set(key, validate);
  return validate;
}

/** HMAC-SHA256 over the action id and the canonical JSON of the payload, base64url. */
export function confirmationToken(secret: string | Buffer, actionId: string, payload: unknown): string {
  return createHmac("sha256", secret).update(canonicalJson({ actionId, payload })).digest("base64url");
}

/** True only when the token was minted for exactly this action and payload. */
export function verifyConfirmation(secret: string | Buffer, token: string, actionId: string, payload: unknown): boolean {
  // Bytes from TextEncoder, not Buffer: only node:crypto is needed, so a host can supply it outside Node.
  let signed: string;
  try {
    signed = confirmationToken(secret, actionId, payload);
  } catch {
    return false; // NaN or Infinity: nothing with no JSON form was ever approved.
  }
  const expected = new TextEncoder().encode(signed);
  const given = new TextEncoder().encode(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** JSON with object keys sorted, so equal payloads hash equally whatever order their keys arrived in. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => byCodeUnits(a, b));
    const members = entries.map(([k, v]) => JSON.stringify(k) + ":" + canonicalJson(v));
    return `{${members.join(",")}}`;
  }
  // JSON.stringify writes NaN and Infinity as null: a token over them would verify for a null nobody approved.
  if (typeof value === "number" && !Number.isFinite(value)) throw new TypeError(`${value} has no JSON form to sign.`);
  return JSON.stringify(value);
}

function sameValue(a: unknown, b: unknown): boolean {
  return canonicalJson(a ?? null) === canonicalJson(b ?? null);
}

function toError(error: ErrorObject): { pointer: string; message: string } {
  const missing = error.keyword === "required" ? `/${String((error.params as { missingProperty: string }).missingProperty)}` : "";
  return { pointer: `${error.instancePath}${missing}`, message: error.message ?? error.keyword };
}

/**
 * Orders an object's keys by UTF-16 code units, like the default sort: not localeCompare, which would change every
 * token. Keys are unique, so two are never equal.
 */
function byCodeUnits(a: string, b: string): number {
  return a < b ? -1 : 1;
}
