// The reference binding, for the A2UI v1.0 basic catalog. The basic catalog has no number input that holds a number
// (TextField's "number" variant holds a string) and its ChoicePicker always holds a list, so those two fields are
// encoded in the data model; decodePayload undoes it.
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
import { constraintChecks, type Check } from "./checks.js";

export const BASIC_CATALOG_ID = "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json";

const INTEGER_PATTERN = "^-?[0-9]+$";
const NUMBER_PATTERN = "^-?[0-9]+(\\.[0-9]+)?$";

export const basicBinding: Binding = {
  catalogId: BASIC_CATALOG_ID,
  nodes: {
    text: (node, ctx) =>
      field(node, ctx, {
        component: "TextField",
        label: node.label,
        value: bound(ctx, node),
        variant: node.sensitive ? "obscured" : node.variant === "long" ? "longText" : "shortText",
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
        text: `${node.label}: ${display(node.value)}`,
      });
      const row = ctx.add({ id: ctx.id(node.pointer), component: "Row", align: "center", children: [icon, text] });
      return withCaption(node, ctx, row);
    },
    section: (node, ctx) => {
      const heading = ctx.add({ id: ctx.id(node.pointer, "heading"), component: "Text", text: `**${node.label}**` });
      const children = node.children.map((child) => ctx.render(child));
      const column = ctx.add({ id: ctx.id(node.pointer, "fields"), component: "Column", children: [heading, ...children] });
      return ctx.add({ id: ctx.id(node.pointer), component: "Card", child: column });
    },
  },
  frame: (tree, fieldIds, ctx) => {
    const title = ctx.add({ id: "form__title", component: "Text", text: `## ${tree.title}` });
    const summary = ctx.add({ id: "form__summary", component: "Text", text: tree.summary });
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
    return undefined;
  },
};

const NUMBER_AS_STRING: Encoding = {
  encode: (value) => (typeof value === "number" ? String(value) : ""),
  // Some renderers (a2ui-chakra's NumberInput) write a number even though the basic catalog declares a string.
  decode: (value) => (typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : undefined),
  schema: { type: "string" },
};

// Text inputs start as "" (the basic catalog asks DateTimeInput for that), so an empty optional field passes its
// length and regex checks; "" comes back as "not given".
const EMPTY_AS_MISSING: Encoding = {
  encode: (value) => (typeof value === "string" ? value : ""),
  decode: (value) => (typeof value === "string" && value !== "" ? value : undefined),
  schema: { type: "string" },
};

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
  const { minimum, maximum, multipleOf } = node.schema as { minimum: number; maximum: number; multipleOf?: unknown };
  const unit = typeof multipleOf === "number" && multipleOf > 0 ? multipleOf : node.kind === "number" && node.integer ? 1 : undefined;
  if (unit === undefined) return {};
  const steps = Math.round((maximum - minimum) / unit);
  return steps >= 1 ? { steps } : {};
}

function slider(node: FieldNode): boolean {
  return typeof node.schema.minimum === "number" && typeof node.schema.maximum === "number";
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
  const checks = constraintChecks(node, path, { numeric: slider(node) });
  if (node.kind === "number" && !slider(node)) {
    // The basic catalog's number input holds a string, so the range can't be checked; its shape can.
    const pattern = node.integer ? INTEGER_PATTERN : NUMBER_PATTERN;
    checks.push({
      condition: { "@call": "regex", args: { value: { "@path": path }, pattern } },
      message: `${node.label} must be ${node.integer ? "a whole number" : "a number"}.`,
    });
  }
  return checks;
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
  if (node.meta.source === "inferred" && (node.meta.confidence ?? 1) < 0.6) parts.push("please check");
  if (node.meta.note !== undefined) parts.push(node.meta.note);
  if (parts.length === 0) return id;
  const caption = ctx.add({ id: ctx.id(node.pointer, "caption"), component: "Text", variant: "caption", text: parts.join(" · ") });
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
  const text = ctx.add({ id: `${id}__label`, component: "Text", text: label });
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

function display(value: unknown): string {
  if (value === undefined || value === null) return "—";
  return typeof value === "string" ? value : JSON.stringify(value);
}
