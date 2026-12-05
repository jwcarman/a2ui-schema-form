// MCP form-mode elicitation (protocol 2026-07-28) on top of the form renderer: an elicitation request becomes a
// FormRequest, and the form's event becomes the ElicitResult the client sends back. Plain types, no MCP SDK: the
// shapes here are the spec's wire shapes, so they fit any SDK's.
import { ACCEPT_EVENT, CANCEL_EVENT, DECLINE_EVENT, type Binding } from "./binding.js";
import { checkSubmission, type SubmissionErrors } from "./confirm.js";
import type { FormRequest } from "./formTree.js";
import type { JsonSchema } from "./types.js";

/** The params of a form-mode elicitation request (`elicitation/create`, or an `inputRequests` entry). */
export interface ElicitationFormParams {
  /** Absent means form mode. URL mode isn't a form: open the URL instead. */
  mode?: "form";
  message: string;
  requestedSchema: JsonSchema;
}

/** What the client answers. `content` only with accept. */
export type ElicitationResult =
  | { action: "accept"; content: Record<string, string | number | boolean | string[]> }
  | { action: "decline" }
  | { action: "cancel" };

/** The action event the renderer sent: its name and its resolved context. */
export interface FormEvent {
  name: string;
  context?: Record<string, unknown>;
}

export interface ElicitationFormOptions {
  /**
   * Who is asking: the server's title or name, from its serverInfo. MCP asks clients to make clear which server wants
   * the input, so it goes in the heading: "Everything Reference Server needs your input".
   */
  serverName?: string;
  /** Defaults to "Submit": the user is answering a server, not approving an action. */
  approveLabel?: string;
}

/** The form for an elicitation request: the server's message is the summary, the schema's defaults prefill it. */
export function elicitationForm(params: ElicitationFormParams, options: ElicitationFormOptions = {}): FormRequest {
  const mode = (params as { mode?: string }).mode;
  if (mode !== undefined && mode !== "form") {
    throw new Error(
      `elicitationForm takes form-mode requests; this one is mode "${mode}". Open its url instead of rendering a form.`,
    );
  }
  const schemaTitle = typeof params.requestedSchema.title === "string" ? params.requestedSchema.title : undefined;
  return {
    schema: params.requestedSchema,
    values: {},
    title:
      options.serverName !== undefined ? `${options.serverName} needs your input` : (schemaTitle ?? "Input requested"),
    summary: params.message,
    approveLabel: options.approveLabel ?? "Submit",
  };
}

/**
 * The ElicitResult for a form event. Accept is re-validated against the requested schema first; when that fails the
 * result is `invalid` and nothing should be sent to the server yet: show the errors and let the user fix them.
 */
export function elicitationResult(
  event: FormEvent,
  form: FormRequest,
  binding: Binding,
): ElicitationResult | SubmissionErrors {
  if (event.name === DECLINE_EVENT) return { action: "decline" };
  if (event.name === CANCEL_EVENT) return { action: "cancel" };
  if (event.name !== ACCEPT_EVENT) {
    throw new Error(
      `"${event.name}" isn't one of the form's events (${ACCEPT_EVENT}, ${DECLINE_EVENT}, ${CANCEL_EVENT}).`,
    );
  }
  const checked = checkSubmission({ form, binding, submitted: event.context?.payload });
  if (checked.action === "invalid") return checked;
  return { action: "accept", content: checked.content as Record<string, string | number | boolean | string[]> };
}
