// A binding for the a2ui-chakra catalog (github.com/jwcarman/a2ui-chakra). Its inputs hold the payload's own types
// (NumberInput a number, RadioGroup and Select one string), so the only encodings left are for "not given": "" for
// text and single choices, null for a number box. Provenance goes in each input's description, under the field.
import { literal, plainText } from "./plainText.js";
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
import { EMPTY_LIST_AS_MISSING, LIST, UNSET_AS_FALSE } from "./basic.js";
import { constraintChecks } from "./checks.js";

/** Up to this many options show as a RadioGroup, more as a Select (the catalog's own guidance). */
const RADIO_LIMIT = 6;

/** Field descriptions start with this when the agent's guess is below the form's threshold. */
const PLEASE_CHECK = "please check";

/**
 * The binding for an a2ui-chakra catalog. Chakra catalogs are named by the app (`defineChakraCatalog({ id })`), so
 * pass the id the surface's createSurface message names.
 */
export function chakraBinding(catalogId: string): Binding {
  return {
    catalogId,
    nodes: {
      text: (node, ctx) =>
        input(node, ctx, {
          component: "TextField",
          type: textFieldType(node),
        }),
      date: (node, ctx) => input(node, ctx, { component: "DateTimeInput", type: node.withTime ? "datetime" : "date" }),
      number: (node, ctx) =>
        input(node, ctx, {
          component: "NumberInput",
          format: node.integer ? "integer" : "decimal",
          ...(typeof node.schema.minimum === "number" ? { min: node.schema.minimum } : {}),
          ...(typeof node.schema.maximum === "number" ? { max: node.schema.maximum } : {}),
          ...(node.integer ? { step: 1 } : {}),
        }),
      toggle: (node, ctx) => input(node, ctx, { component: "Checkbox" }),
      choice: (node, ctx) => {
        const options = node.options.map((option) => ({ label: option.label, value: option.value }));
        if (node.multiple) return input(node, ctx, { component: "CheckboxGroup", options });
        const widget = node.schema["x-ui-widget"];
        const radio = widget === "radio" || (widget !== "select" && options.length <= RADIO_LIMIT);
        return input(node, ctx, { component: radio ? "RadioGroup" : "Select", options });
      },
      // A locked value is a disabled input holding a literal: it reads like the rest of the form, and nothing the
      // client sends can change it, because it isn't in the data model.
      locked: (node, ctx) =>
        ctx.add({
          id: ctx.id(node.pointer),
          component: "TextField",
          label: node.label,
          value: literal(node.value, "", node.sensitive),
          disabled: true,
          ...describe(node),
        }),
      section: (node, ctx) =>
        ctx.add({
          id: ctx.id(node.pointer),
          component: "Fieldset",
          title: node.label,
          children: node.children.map((child) => ctx.render(child)),
        }),
    },
    frame: (tree, fieldIds, ctx) => {
      const title = ctx.add({ id: "form__title", component: "Heading", level: 2, text: tree.title });
      const summary = ctx.add({ id: "form__summary", component: "Text", text: plainText(tree.summary) });
      const status = ctx.add({ id: "form__status", component: "Row", gap: "sm", children: statusBadges(tree, ctx) });
      const actions = ctx.add({
        id: "form__actions",
        component: "Row",
        gap: "sm",
        justify: "end",
        children: [
          button(ctx, "form__cancel", "Cancel", "ghost", CANCEL_EVENT),
          button(ctx, "form__decline", "Reject", "outline", DECLINE_EVENT),
          // The catalog's Button takes no checks, so Approve isn't disabled while invalid: each input shows its own
          // errors, and the host refuses an invalid payload.
          button(ctx, "form__accept", tree.approveLabel, "solid", ACCEPT_EVENT, { payload: { "@path": PAYLOAD_PATH } }),
        ],
      });
      return ctx.add({
        id: "root",
        component: "Column",
        gap: "lg",
        children: [title, summary, status, ...fieldIds, actions],
      });
    },
    encoding: (node) => {
      if (node.kind === "number") return NULL_AS_MISSING;
      if (node.kind === "toggle") return UNSET_AS_FALSE;
      if (node.kind === "choice" && node.multiple) return node.required ? LIST : EMPTY_LIST_AS_MISSING;
      if (node.kind === "text" || node.kind === "date" || (node.kind === "choice" && !node.multiple))
        return EMPTY_AS_MISSING;
      return undefined;
    },
  };
}

const EMPTY_AS_MISSING: Encoding = {
  encode: (value) => (typeof value === "string" ? value : ""),
  decode: (value) => (typeof value === "string" && value !== "" ? value : undefined),
  schema: { type: "string" },
};

// NumberInput writes null when the box is emptied.
const NULL_AS_MISSING: Encoding = {
  encode: (value) => (typeof value === "number" ? value : null),
  // A non-number (a string, say) goes on to re-validation, which refuses it: not dropped as if never given.
  decode: (value) => (value === null ? undefined : value),
  schema: { type: "number" },
};

function input(node: FieldNode, ctx: BindingContext, props: Record<string, unknown> & { component: string }): string {
  const checks = constraintChecks(node, ctx.path(node.pointer), { numeric: true });
  return ctx.add({
    id: ctx.id(node.pointer),
    label: node.label,
    value: { "@path": ctx.path(node.pointer) },
    ...props,
    ...describe(node),
    ...(checks.length > 0 ? { "@checks": checks } : {}),
  });
}

/** The field's description, then where its value came from: "Agent's guess · please check · From 'Tuesday'". */
function describe(node: FieldNode): { description?: string } {
  const parts: string[] = [];
  if (node.description !== undefined) parts.push(node.description);
  if (node.meta.source === "inferred") parts.push("Agent's guess");
  if (node.lowConfidence) parts.push(PLEASE_CHECK);
  if (node.defaulted) parts.push("Default");
  if (node.meta.note !== undefined) parts.push(node.meta.note);
  return parts.length > 0 ? { description: parts.join(" · ") } : {};
}

function statusBadges(tree: FormTree, ctx: BindingContext): string[] {
  const { confirmed, toCheck, missing } = tree.status;
  return [
    ctx.add({
      id: "form__confirmed",
      component: "Badge",
      tone: "success",
      icon: "check",
      text: `${confirmed} confirmed`,
    }),
    ctx.add({
      id: "form__to_check",
      component: "Badge",
      tone: "warning",
      icon: "visibility",
      text: `${toCheck} to check`,
    }),
    ctx.add({ id: "form__missing", component: "Badge", tone: "error", icon: "warning", text: `${missing} missing` }),
  ];
}

function button(
  ctx: BindingContext,
  id: string,
  label: string,
  variant: string,
  event: string,
  context?: Record<string, unknown>,
): string {
  return ctx.add({
    id,
    component: "Button",
    label,
    variant,
    action: { event: { name: event, ...(context ? { context } : {}) } },
  });
}

/** The TextField type for a text field: obscured when sensitive, else by its variant. */
function textFieldType(node: Extract<FieldNode, { kind: "text" }>): string {
  if (node.sensitive) return "password";
  if (node.variant === "long") return "multiline";
  if (node.variant === "email") return "email";
  return "text";
}
