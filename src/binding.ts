// A binding maps the neutral form tree onto one A2UI catalog, the way a markdown renderer maps an AST onto HTML.
// The core knows nothing about any catalog; a binding knows nothing about JSON Schema.
import type { FieldNode, FormNode, FormTree, JsonSchema } from "./types.js";

/** One A2UI component as it appears in an updateComponents message. */
export type SurfaceComponent = { id: string; component: string } & Record<string, unknown>;

/** What a binding renderer gets: where the data lives and how to render children. */
export interface BindingContext {
  /** The data-model path holding a payload pointer's value: `/payload/location/city`. */
  path(pointer: string): string;
  /** A component id derived from a payload pointer plus a suffix; stable for the same inputs. */
  id(pointer: string, suffix?: string): string;
  /** Renders a child node and returns its root component id. */
  render(node: FormNode): string;
  /** Adds a component to the surface and returns its id. */
  add(component: SurfaceComponent): string;
}

/** How a field's value is held in the data model, when the catalog's component holds another type than the payload. */
export interface Encoding {
  /** Payload value to data-model value. */
  encode(value: unknown): unknown;
  /** Data-model value back to the payload value; undefined means "not given". */
  decode(value: unknown): unknown;
  /** The data-model type, for checking a surface round-trip. */
  schema: JsonSchema;
}

type Renderer<K extends FormNode["kind"]> = (node: Extract<FormNode, { kind: K }>, ctx: BindingContext) => string;

export interface Binding {
  /** The catalog this binding renders for. */
  catalogId: string;
  nodes: { [K in FormNode["kind"]]: Renderer<K> };
  /** Wraps the rendered fields in the fixed frame (header, status strip, actions) and returns the root id. */
  frame(tree: FormTree, fieldIds: string[], ctx: BindingContext): string;
  /** The encoding of a field whose data-model value isn't the payload value itself. Absent means identity. */
  encoding?(node: FieldNode): Encoding | undefined;
}

/** Event names the frame's buttons send. They match MCP elicitation's response actions. */
export const ACCEPT_EVENT = "accept";
export const DECLINE_EVENT = "decline";
export const CANCEL_EVENT = "cancel";

/** Where the payload lives in the data model. The accept event's context carries it back as `payload`. */
export const PAYLOAD_PATH = "/payload";
