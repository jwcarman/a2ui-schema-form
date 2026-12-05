// The corners the main tests don't reach: sensitive and locked fields in both bindings, values a renderer may send in
// another shape, schema hints, and the guards that catch a broken binding or schema.
import { describe, expect, it } from "vitest";
import {
  basicBinding,
  buildFormTree,
  checkElicitationSchema,
  checkSubmission,
  chakraBinding,
  renderForm,
  type Binding,
  type FormRequest,
  type JsonSchema,
  type SurfaceComponent,
} from "../src";
import { fitsA2uiRegex } from "../src/bindings/a2uiRegex";
import { readPointer } from "../src/render";

const chakra = chakraBinding("https://example.test/chakra/v1");
const request = (properties: Record<string, JsonSchema>, extra: Partial<FormRequest> = {}): FormRequest => ({
  schema: { type: "object", properties },
  values: {},
  summary: "s",
  ...extra,
});
const component = (binding: Binding, form: FormRequest, id: string): SurfaceComponent | undefined =>
  renderForm(form, binding).components.find((c) => c.id === id);

describe("a sensitive field", () => {
  const form = request({ secret: { type: "string", title: "Account PIN", "x-ui-sensitive": true } });

  it("is an obscured TextField in both bindings", () => {
    expect(component(basicBinding, form, "secret")).toMatchObject({ component: "TextField", variant: "obscured" });
    expect(component(chakra, form, "secret")).toMatchObject({ component: "TextField", type: "password" });
  });

  it("is marked sensitive on the form tree", () => {
    expect(buildFormTree(form).fields[0]).toMatchObject({ kind: "text", sensitive: true });
  });
});

describe("a locked field", () => {
  const form = request(
    { code: { type: "string", title: "Code" }, count: { type: "integer", title: "Count", readOnly: true } },
    { values: { count: 5 }, meta: { "/code": { source: "lookup", locked: true } } },
  );

  it("shows no value as a dash in the basic binding, and as an empty input in Chakra", () => {
    expect(component(basicBinding, form, "code__value")).toMatchObject({ text: "Code: —" });
    expect(component(chakra, form, "code")).toMatchObject({ value: "", disabled: true });
  });

  it("shows a number as its JSON", () => {
    expect(component(basicBinding, form, "count__value")).toMatchObject({ text: "Count: 5" });
    expect(component(chakra, form, "count")).toMatchObject({ value: "5", disabled: true });
  });

  it("has no encoding: it isn't in the data model", () => {
    const locked = buildFormTree(form).fields[0];
    if (locked?.kind !== "locked") throw new Error("expected a locked field");
    expect(chakra.encoding?.(locked)).toBeUndefined();
  });
});

describe("what a renderer may send back", () => {
  it("decodes a number written into the basic binding's text box (a2ui-chakra's NumberInput does)", () => {
    const form = request({ vehicles: { type: "integer", title: "Vehicles" } });
    expect(checkSubmission({ form, binding: basicBinding, submitted: { vehicles: 3 } })).toMatchObject({
      action: "accept",
      content: { vehicles: 3 },
    });
  });

  it("sends a required multi-select's empty list, and asks for an item only when minItems does", () => {
    const tags = { type: "array", title: "Tags", items: { enum: ["a", "b"] } };
    const form = request({ tags }, { schema: { type: "object", properties: { tags }, required: ["tags"] } });
    const checks = (component(basicBinding, form, "tags")?.["@checks"] ?? []) as Array<{
      condition: { "@call": string };
    }>;
    expect(checks.map((check) => check.condition["@call"])).not.toContain("required");
    expect(checkSubmission({ form, binding: basicBinding, submitted: {} })).toMatchObject({
      action: "accept",
      content: { tags: [] },
    });
  });
});

describe("provenance", () => {
  it("doesn't ask to check a guess that came with no confidence", () => {
    const form = request(
      { city: { type: "string", title: "City" } },
      { values: { city: "Columbus" }, meta: { "/city": { source: "inferred" } } },
    );
    expect(component(basicBinding, form, "city__caption")).toMatchObject({ text: "Agent's guess" });
    expect(component(chakra, form, "city")).toMatchObject({ description: "Agent's guess" });
  });

  it("puts the schema's description first in Chakra, then marks a default", () => {
    const form = request({
      vehicles: { type: "integer", title: "Vehicles", description: "Yours included", default: 2 },
    });
    expect(component(chakra, form, "vehicles")).toMatchObject({ description: "Yours included · Default" });
  });
});

describe("the form tree", () => {
  it("collects every field of one x-ui-group into one section", () => {
    const tree = buildFormTree(
      request({ a: { type: "string", "x-ui-group": "Where" }, b: { type: "string", "x-ui-group": "Where" } }),
    );
    expect(tree.fields).toHaveLength(1);
    expect(tree.fields[0]).toMatchObject({
      kind: "section",
      label: "Where",
      children: [{ pointer: "/a" }, { pointer: "/b" }],
    });
  });

  it("keeps x-ui-help as the field's help", () => {
    expect(buildFormTree(request({ a: { type: "string", "x-ui-help": "As on your card" } })).fields[0]).toMatchObject({
      help: "As on your card",
    });
  });

  it("labels an untitled oneOf option with its value, and an enum value enumNames doesn't name", () => {
    const tree = buildFormTree(
      request({
        a: { type: "string", oneOf: [{ const: "x" }] },
        b: { type: "string", enum: ["p", "q"], enumNames: ["Pea"] },
      }),
    );
    expect(tree.fields[0]).toMatchObject({ options: [{ value: "x", label: "x" }] });
    expect(tree.fields[1]).toMatchObject({
      options: [
        { value: "p", label: "Pea" },
        { value: "q", label: "q" },
      ],
    });
  });

  it("gives an object with no properties an empty section, and an array with no items no options", () => {
    const tree = buildFormTree(request({ empty: { type: "object", title: "Empty" }, tags: { type: "array" } }));
    expect(tree.fields).toMatchObject([
      { kind: "section", label: "Empty", children: [] },
      { kind: "choice", multiple: true, options: [] },
    ]);
  });
});

describe("checkElicitationSchema", () => {
  const codes = (properties: Record<string, JsonSchema>) =>
    checkElicitationSchema({ type: "object", properties }, { problems: "collect" }).problems.map((p) => [p.code, p.at]);

  it("refuses an enum that isn't strings, and an array with no items", () => {
    expect(codes({ a: { type: "string", enum: [1, 2] }, b: { type: "array" } })).toEqual([
      ["unsupportedChoice", "/properties/a/enum"],
      ["unsupportedType", "/properties/b/items"],
    ]);
  });

  it("refuses a property that is true or false instead of a schema", () => {
    expect(codes({ a: true, b: false } as unknown as Record<string, JsonSchema>)).toEqual([
      ["notASchema", "/properties/a"],
      ["notASchema", "/properties/b"],
    ]);
  });

  it("refuses an x-ui-order that isn't a list of names", () => {
    for (const order of ["b,a", ["b", 1]]) {
      const { problems } = checkElicitationSchema(
        { type: "object", "x-ui-order": order, properties: { a: { type: "string" }, b: { type: "string" } } },
        { problems: "collect" },
      );
      expect(problems.map((p) => [p.code, p.at])).toEqual([["orderNotAList", "/x-ui-order"]]);
    }
  });
});

describe("renderForm", () => {
  it("refuses a binding that adds the same component twice", () => {
    const broken: Binding = {
      ...basicBinding,
      nodes: { ...basicBinding.nodes, text: (_node, ctx) => ctx.add({ id: "same", component: "Text" }) },
    };
    expect(() => renderForm(request({ a: { type: "string" }, b: { type: "string" } }), broken)).toThrow(
      `Binding ${basicBinding.catalogId} added component "same" twice.`,
    );
  });

  it("names the form's own id form, and reads the whole document at the empty pointer", () => {
    const framed: Binding = {
      ...basicBinding,
      frame: (_tree, ids, ctx) => ctx.add({ id: ctx.id(""), component: "Column", children: ids }),
    };
    expect(renderForm(request({ a: { type: "string" } }), framed).components[0]?.id).toBe("form");
    expect(readPointer({ a: 1 }, "")).toEqual({ a: 1 });
  });
});

describe("fitsA2uiRegex", () => {
  it("refuses a pattern that stops mid-escape or mid-range", () => {
    for (const pattern of ["abc\\", "[a\\", "[a-"]) expect(fitsA2uiRegex(pattern)).toBe(false);
  });
});
