// render(): schema + values + meta -> an A2UI surface (components plus a data model), through a binding.
import { checkElicitationSchema } from "./checkSchema.js";
import { buildFormTree, type FormRequest } from "./formTree.js";
import { PAYLOAD_PATH, type Binding, type BindingContext, type SurfaceComponent } from "./binding.js";
import type { FieldNode, FormNode, FormTree } from "./types.js";

export interface RenderedForm {
  tree: FormTree;
  /** The components of an updateComponents message; the first is the root. */
  components: SurfaceComponent[];
  /** The initial data model of an updateDataModel message. */
  dataModel: { payload: Record<string, unknown> };
}

/**
 * Renders a confirmation form. Throws ElicitationSchemaError when the schema is outside the subset. Locked values
 * are shown as literals and left out of the data model: the host keeps the prefilled value, whatever comes back.
 */
export function renderForm(request: FormRequest, binding: Binding): RenderedForm {
  const { schema } = checkElicitationSchema(request.schema);
  const tree = buildFormTree({ ...request, schema });
  const components: SurfaceComponent[] = [];
  const used = new Set<string>();
  const payload: Record<string, unknown> = {};
  const ids = componentIds();
  const ctx: BindingContext = {
    path: (pointer) => `${PAYLOAD_PATH}${pointer}`,
    id: (pointer, suffix) => (suffix === undefined ? ids(pointer) : `${ids(pointer)}__${suffix}`),
    add: (component) => {
      if (used.has(component.id))
        throw new Error(`Binding ${binding.catalogId} added component "${component.id}" twice.`);
      used.add(component.id);
      components.push(component);
      return component.id;
    },
    render: (node) => renderNode(node),
  };
  const renderNode = (node: FormNode): string => {
    if (node.kind !== "section" && node.kind !== "locked") {
      const encoding = binding.encoding?.(node);
      const held = encoding ? encoding.encode(node.value) : node.value;
      if (held !== undefined) writePointer(payload, node.pointer, held);
    }
    const render = binding.nodes[node.kind] as (node: FormNode, ctx: BindingContext) => string;
    return render(node, ctx);
  };
  const fieldIds = tree.fields.map(renderNode);
  const root = binding.frame(tree, fieldIds, ctx);
  // updateComponents wants the root first.
  components.sort((a, b) => Number(b.id === root) - Number(a.id === root));
  return { tree, components, dataModel: { payload } };
}

/** Reads the payload back out of the data model the accept event carried, undoing the binding's encodings. */
export function decodePayload(tree: FormTree, binding: Binding, held: unknown): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const field of fields(tree.fields)) {
    if (field.kind === "locked") continue;
    const raw = readPointer(held, field.pointer);
    const encoding = binding.encoding?.(field);
    const value = encoding ? encoding.decode(raw) : raw;
    if (value !== undefined) writePointer(payload, field.pointer, value);
  }
  addRequiredObjects(tree.fields, payload);
  return payload;
}

/**
 * Writes `{}` for a required object whose fields were all left empty, so the form can be submitted: no field
 * writes it, and re-validation would refuse its absence with nothing the user could fix. Only inside an object
 * that is there, so an optional object left empty stays absent.
 */
function addRequiredObjects(nodes: FormNode[], payload: Record<string, unknown>): void {
  for (const node of nodes) {
    if (node.kind !== "section") continue;
    if (readPointer(payload, node.pointer) === undefined) {
      if (node.required) writePointer(payload, node.pointer, {});
      // An x-ui-group is no object of its own: its fields belong to the object around it.
      else if (!node.group) continue;
    }
    addRequiredObjects(node.children, payload);
  }
}

/** Every field of a tree, sections flattened, in form order. */
export function fields(nodes: FormNode[]): FieldNode[] {
  return nodes.flatMap((node) => (node.kind === "section" ? fields(node.children) : [node]));
}

export function readPointer(document: unknown, pointer: string): unknown {
  let current: unknown = document;
  for (const token of tokens(pointer)) {
    // Own keys only: "constructor" or "toString" mustn't read what every object inherits.
    if (typeof current !== "object" || current === null || !Object.hasOwn(current, token)) return undefined;
    current = (current as Record<string, unknown>)[token];
  }
  return current;
}

export function writePointer(document: Record<string, unknown>, pointer: string, value: unknown): void {
  const parts = tokens(pointer);
  // checkElicitationSchema refuses the name; this keeps a tree built without it from reaching Object.prototype.
  if (parts.includes("__proto__")) throw new Error(`Refusing to write "${pointer}": __proto__ isn't a field.`);
  const last = parts.pop();
  if (last === undefined) throw new Error("Refusing to write the whole document: a field's pointer names a property.");
  let current = document;
  for (const token of parts) {
    const next = Object.hasOwn(current, token) ? current[token] : undefined;
    if (typeof next !== "object" || next === null) current[token] = {};
    current = current[token] as Record<string, unknown>;
  }
  current[last] = value;
}

function tokens(pointer: string): string[] {
  return pointer === ""
    ? []
    : pointer
        .slice(1)
        .split("/")
        .map((t) => t.replaceAll("~1", "/").replaceAll("~0", "~"));
}

/**
 * Gives each pointer a readable id of its own: `/location/city` is `location_city`. Pointers that read the same
 * (`/a-b` and `/a_b`, two non-Latin names, a property and an x-ui-group of one name) or a frame's `root` and `form`
 * get `_2`, `_3` in form order. A base never holds `__`, so `city__caption` can't be another field's id.
 */
function componentIds(): (pointer: string) => string {
  const byPointer = new Map<string, string>([["", "form"]]);
  const taken = new Set(["form", "root"]);
  return (pointer) => {
    const known = byPointer.get(pointer);
    if (known !== undefined) return known;
    // Trimmed, so "_" + "_2" can't make a "__"; a name with no Latin letters or digits at all is "field".
    const base =
      pointer
        .slice(1)
        .replaceAll(/[^A-Za-z0-9]+/g, "_")
        .replace(/^_/, "")
        .replace(/_$/, "") || "field";
    let id = base;
    let n = 1;
    while (taken.has(id)) {
      n++;
      id = `${base}_${n}`;
    }
    taken.add(id);
    byPointer.set(pointer, id);
    return id;
  };
}

export type { JsonSchema } from "./types.js";
