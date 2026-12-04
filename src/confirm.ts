// The host's side: check what the user approved, then mint a token that binds execution to exactly that payload.
// Approval is enforced, not cosmetic: the target action runs only with a payload whose token verifies.
import { createHmac, timingSafeEqual } from "node:crypto";
import { Ajv2020, type ErrorObject } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import type { Binding } from "./binding.js";
import { checkElicitationSchema } from "./checkSchema.js";
import { buildFormTree, type FormRequest } from "./formTree.js";
import { decodePayload, fields, readPointer, writePointer } from "./render.js";

export interface AcceptRequest {
  /** What the form was rendered from. The host keeps it; it is never taken back from the client. */
  form: FormRequest;
  binding: Binding;
  /** The tool or API the payload is for: `claims.create_fnol`. Part of what the token binds. */
  actionId: string;
  /** The accept event's `payload` context value, as the renderer sent it. */
  submitted: unknown;
  /** The host's signing secret. */
  secret: string | Buffer;
}

export type AcceptResult =
  | {
      action: "accept";
      /** The validated payload: locked values from the original, everything else as the user left it. */
      content: Record<string, unknown>;
      /** Pointers to the values the user changed. */
      changed: string[];
      /** Binds execution to `content`; check it with verifyConfirmation. */
      token: string;
    }
  | { action: "invalid"; errors: Array<{ pointer: string; message: string }> };

const ajv = new Ajv2020({ strict: false, allErrors: true });
(addFormats as unknown as (ajv: Ajv2020) => void)(ajv);

/** Decodes and re-validates an accept event against the registered schema, and mints the confirmation token. */
export function acceptSubmission(request: AcceptRequest): AcceptResult {
  const { schema } = checkElicitationSchema(request.form.schema);
  const tree = buildFormTree({ ...request.form, schema });
  const content = decodePayload(tree, request.binding, request.submitted);
  const original = request.form.values;
  for (const field of fields(tree.fields)) {
    if (field.kind !== "locked") continue;
    const value = readPointer(original, field.pointer);
    if (value !== undefined) writePointer(content, field.pointer, value);
  }
  const validate = ajv.compile(schema);
  if (!validate(content)) {
    return { action: "invalid", errors: (validate.errors ?? []).map(toError) };
  }
  const changed = fields(tree.fields)
    .filter((field) => !sameValue(readPointer(original, field.pointer), readPointer(content, field.pointer)))
    .map((field) => field.pointer);
  return { action: "accept", content, changed, token: confirmationToken(request.secret, request.actionId, content) };
}

/** HMAC-SHA256 over the action id and the canonical JSON of the payload, base64url. */
export function confirmationToken(secret: string | Buffer, actionId: string, payload: unknown): string {
  return createHmac("sha256", secret).update(canonicalJson({ actionId, payload })).digest("base64url");
}

/** True only when the token was minted for exactly this action and payload. */
export function verifyConfirmation(secret: string | Buffer, token: string, actionId: string, payload: unknown): boolean {
  const expected = Buffer.from(confirmationToken(secret, actionId, payload));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** JSON with object keys sorted, so equal payloads hash equally whatever order their keys arrived in. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (typeof value === "object" && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function sameValue(a: unknown, b: unknown): boolean {
  return canonicalJson(a ?? null) === canonicalJson(b ?? null);
}

function toError(error: ErrorObject): { pointer: string; message: string } {
  const missing = error.keyword === "required" ? `/${String((error.params as { missingProperty: string }).missingProperty)}` : "";
  return { pointer: `${error.instancePath}${missing}`, message: error.message ?? error.keyword };
}
