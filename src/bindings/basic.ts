// The reference binding, for the A2UI v1.0 basic catalog. The basic catalog has no number input that holds a number
// (TextField's "number" variant holds a string) and its ChoicePicker always holds a list, so those two fields are
// encoded in the data model; decodePayload undoes it.
import { bold, literal, plainText } from "./plainText.js";
import {
  ACCEPT_EVENT,
  CANCEL_EVENT,
  DECLINE_EVENT,
  PAYLOAD_PATH,
  type Binding,
  type BindingContext,
  type Encoding,
} from "../binding.js";
import type { FieldNode, FormTree } from "../types.js";
import { NUMBER_PATTERN, constraintChecks, type Check } from "./checks.js";

export const BASIC_CATALOG_ID = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";

export const basicBinding: Binding = {
  catalogId: BASIC_CATALOG_ID,
  nodes: {
    text: (node, ctx) =>
      field(node, ctx, {
        component: "TextField",
        label: node.label,
        value: bound(ctx, node),
        variant: textFieldVariant(node),
      }),
    date: (node, ctx) =>
      field(node, ctx, {
        component: "DateTimeInput",
        label: node.label,
        value: bound(ctx, node),
        enableDate: true,
        enableTime: node.withTime,
      }),
    number: (node, ctx) =>
      slider(node)
        ? field(node, ctx, {
            component: "Slider",
            label: node.label,
            min: node.schema.minimum,
            max: node.schema.maximum,
            ...sliderSteps(node),
            value: bound(ctx, node),
          })
        : field(node, ctx, { component: "TextField", label: node.label, value: bound(ctx, node), variant: "number" }),
    toggle: (node, ctx) => field(node, ctx, { component: "CheckBox", label: node.label, value: bound(ctx, node) }),
    choice: (node, ctx) =>
      field(node, ctx, {
        component: "ChoicePicker",
        label: node.label,
        variant: node.multiple ? "multipleSelection" : "mutuallyExclusive",
        options: node.options.map((option) => ({ label: option.label, value: option.value })),
        value: bound(ctx, node),
      }),
    locked: (node, ctx) => {
      const icon = ctx.add({ id: ctx.id(node.pointer, "lock"), component: "Icon", name: "lock" });
      const text = ctx.add({
        id: ctx.id(node.pointer, "value"),
        component: "Text",
        text: plainText(`${node.label}: ${literal(node.value, "—", node.sensitive)}`),
      });
      const row = ctx.add({ id: ctx.id(node.pointer), component: "Row", align: "center", children: [icon, text] });
      return withCaption(node, ctx, row);
    },
    section: (node, ctx) => {
      const heading = ctx.add({ id: ctx.id(node.pointer, "heading"), component: "Text", text: bold(node.label) });
      const children = node.children.map((child) => ctx.render(child));
      const column = ctx.add({
        id: ctx.id(node.pointer, "fields"),
        component: "Column",
        children: [heading, ...children],
      });
      return ctx.add({ id: ctx.id(node.pointer), component: "Card", child: column });
    },
  },
  frame: (tree, fieldIds, ctx) => {
    const title = ctx.add({ id: "form__title", component: "Text", text: `## ${plainText(tree.title)}` });
    const summary = ctx.add({ id: "form__summary", component: "Text", text: plainText(tree.summary) });
    const status = ctx.add({ id: "form__status", component: "Text", variant: "caption", text: statusLine(tree) });
    const actions = ctx.add({
      id: "form__actions",
      component: "Row",
      justify: "end",
      children: [
        button(ctx, "form__cancel", "Cancel", "default", CANCEL_EVENT),
        button(ctx, "form__decline", "Reject", "default", DECLINE_EVENT),
        button(ctx, "form__accept", tree.approveLabel, "primary", ACCEPT_EVENT, {
          context: { payload: { "@path": PAYLOAD_PATH } },
          checks: approveChecks(tree, ctx),
        }),
      ],
    });
    return ctx.add({ id: "root", component: "Column", children: [title, summary, status, ...fieldIds, actions] });
  },
  encoding: (node) => {
    if (node.kind === "number" && !slider(node)) return NUMBER_AS_STRING;
    if (node.kind === "choice" && !node.multiple) return ONE_AS_LIST;
    if (node.kind === "text" || node.kind === "date") return EMPTY_AS_MISSING;
    if (node.kind === "toggle") return UNSET_AS_FALSE;
    if (node.kind === "choice") return node.required ? LIST : EMPTY_LIST_AS_MISSING;
    return undefined;
  },
};

const NUMBER_AS_STRING: Encoding = {
  encode: (value) => (typeof value === "number" ? String(value) : ""),
  // Some renderers (a2ui-chakra's NumberInput) write a number even though the basic catalog declares a string.
  decode: (value) => {
    if (typeof value !== "string") return value === null ? undefined : value;
    if (value === "") return undefined;
    // Only a number as JSON writes it, and only a finite one: anything else ("abc", "0x10", "1e999") stays text, so
    // re-validation reports "must be number" instead of the tool getting NaN, Infinity or a number nobody typed.
    const number = new RegExp(NUMBER_PATTERN).test(value) ? Number(value) : Number.NaN;
    return isFaithful(value, number) ? number : value;
  },
  schema: { type: "string" },
};

/**
 * Whether `number` is what `text` says, as near as a double can: finite, a whole number only while it is exact
 * (`9007199254740993` would run as …992), and zero only when the text is (`1e-400` would run as 0).
 */
function isFaithful(text: string, number: number): boolean {
  if (!Number.isFinite(number)) return false;
  if (/^-?\d+$/.test(text) && !Number.isSafeInteger(number)) return false;
  return number !== 0 || !/[1-9]/.test(text.replace(/[eE].*/, ""));
}

// Text inputs start as "" (the basic catalog asks DateTimeInput for that), so an empty optional field passes its
// length and regex checks; "" comes back as "not given".
const EMPTY_AS_MISSING: Encoding = {
  encode: (value) => (typeof value === "string" ? value : ""),
  decode: (value) => (typeof value === "string" && value !== "" ? value : undefined),
  schema: { type: "string" },
};

/** A checkbox can't show "not answered": unticked is false, and that is what it sends. */
export const UNSET_AS_FALSE: Encoding = {
  encode: (value) => value === true,
  decode: (value) => value === true,
  schema: { type: "boolean" },
};

/** A required multi-select always sends its list: an empty one is an answer (minItems decides if it's enough). */
export const LIST: Encoding = {
  encode: (value) => (isList(value) ? value : []),
  decode: (value) => (isList(value) ? value : []),
  schema: { type: "array", items: { type: "string" } },
};

/** An optional multi-select left empty is "not given", so its minItems doesn't apply. */
export const EMPTY_LIST_AS_MISSING: Encoding = {
  encode: (value) => (isList(value) ? value : []),
  decode: (value) => (isList(value) && value.length > 0 ? value : undefined),
  schema: { type: "array", items: { type: "string" } },
};

/** Array.isArray, but typed unknown[]: what's in the list is the schema's to check, not the encoding's. */
function isList(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

const ONE_AS_LIST: Encoding = {
  encode: (value) => (typeof value === "string" ? [value] : []),
  decode: (value) => (Array.isArray(value) && typeof value[0] === "string" ? value[0] : undefined),
  schema: { type: "array", items: { type: "string" } },
};

/**
 * The Slider's `steps` (how many divisions it snaps to), so an integer moves by whole numbers and a `multipleOf` by
 * its multiple. Without it the slider is continuous.
 */
function sliderSteps(node: FieldNode): { steps?: number } {
  const { minimum, maximum } = node.schema as { minimum: number; maximum: number };
  const unit = sliderUnit(node);
  return unit === undefined ? {} : { steps: Math.round((maximum - minimum) / unit) };
}

/** What a slider's value must be a multiple of: `multipleOf`, or 1 for an integer; undefined when any number goes. */
function sliderUnit(node: FieldNode): number | undefined {
  const { multipleOf } = node.schema;
  if (typeof multipleOf === "number" && multipleOf > 0) return multipleOf;
  return node.kind === "number" && node.integer ? 1 : undefined;
}

/**
 * A number with both bounds is a slider, when the slider can land only on allowed values: the range isn't empty, and
 * for an integer or a `multipleOf` both ends are multiples of the unit, so every step is too. Otherwise a text box.
 */
function slider(node: FieldNode): boolean {
  const { minimum, maximum } = node.schema;
  if (typeof minimum !== "number" || typeof maximum !== "number" || maximum <= minimum) return false;
  const unit = sliderUnit(node);
  return unit === undefined || (Number.isInteger(minimum / unit) && Number.isInteger(maximum / unit));
}

function bound(ctx: BindingContext, node: FieldNode): { "@path": string } {
  return { "@path": ctx.path(node.pointer) };
}

function field(node: FieldNode, ctx: BindingContext, props: Record<string, unknown> & { component: string }): string {
  const checks = fieldChecks(node, ctx);
  const id = ctx.add({ id: ctx.id(node.pointer), ...props, ...(checks.length > 0 ? { "@checks": checks } : {}) });
  return withCaption(node, ctx, id);
}

function fieldChecks(node: FieldNode, ctx: BindingContext): Check[] {
  const path = ctx.path(node.pointer);
  // The basic catalog's number input holds a string, and `numeric` takes a number, so a text box's range is left to
  // the host; its shape is checked.
  return constraintChecks(node, path, { numeric: slider(node), numberText: node.kind === "number" && !slider(node) });
}

function approveChecks(tree: FormTree, ctx: BindingContext): Check[] {
  const all: Check[] = [];
  const visit = (nodes: FormTree["fields"]) => {
    for (const node of nodes) {
      if (node.kind === "section") visit(node.children);
      else if (node.kind !== "locked") all.push(...fieldChecks(node, ctx));
    }
  };
  visit(tree.fields);
  return all;
}

/** Provenance under a field: where the value came from, and a nudge when the agent guessed. */
function withCaption(node: FieldNode, ctx: BindingContext, id: string): string {
  const parts: string[] = [];
  if (node.meta.source === "inferred") parts.push("Agent's guess");
  if (node.defaulted) parts.push("Default");
  if (node.lowConfidence) parts.push("please check");
  if (node.meta.note !== undefined) parts.push(node.meta.note);
  if (parts.length === 0) return id;
  const caption = ctx.add({
    id: ctx.id(node.pointer, "caption"),
    component: "Text",
    variant: "caption",
    text: plainText(parts.join(" · ")),
  });
  return ctx.add({ id: ctx.id(node.pointer, "with_caption"), component: "Column", children: [id, caption] });
}

function button(
  ctx: BindingContext,
  id: string,
  label: string,
  variant: string,
  event: string,
  options: { context?: Record<string, unknown>; checks?: Check[] } = {},
): string {
  const text = ctx.add({ id: `${id}__label`, component: "Text", text: plainText(label) });
  return ctx.add({
    id,
    component: "Button",
    variant,
    child: text,
    action: { event: { name: event, ...(options.context ? { context: options.context } : {}) } },
    ...(options.checks && options.checks.length > 0 ? { "@checks": options.checks } : {}),
  });
}

function statusLine(tree: FormTree): string {
  const { confirmed, toCheck, missing } = tree.status;
  return `${confirmed} confirmed · ${toCheck} to check · ${missing} missing`;
}

/** The TextField variant for a text field: obscured when sensitive, else long or short. */
function textFieldVariant(node: Extract<FieldNode, { kind: "text" }>): string {
  if (node.sensitive) return "obscured";
  return node.variant === "long" ? "longText" : "shortText";
}
