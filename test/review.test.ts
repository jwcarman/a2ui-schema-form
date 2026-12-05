// The rest of what the 0.1.0 review found: Markdown blocks through plain text, component ids that collide, schemas
// that rendered but threw or loosened on the host, forms that could never be submitted, and patterns that aren't.
import MarkdownIt from "markdown-it";
import { describe, expect, it } from "vitest";
import {
  basicBinding,
  buildFormTree,
  chakraBinding,
  checkElicitationSchema,
  checkSubmission,
  renderForm,
  type FormRequest,
  type JsonSchema,
} from "../src";
import { fitsA2uiRegex } from "../src/bindings/a2uiRegex";
import { plainText } from "../src/bindings/plainText";

const chakra = chakraBinding("https://example.test/chakra/v1");
const form = (schema: JsonSchema, extra: Partial<FormRequest> = {}): FormRequest => ({ schema, values: {}, summary: "s", ...extra });
const problems = (schema: unknown) =>
  checkElicitationSchema(schema as JsonSchema, { problems: "collect" }).problems.map((p) => [p.code, p.at]);

describe("plain text is one paragraph of text", () => {
  const markdown = new MarkdownIt();

  it("starts no Markdown block on any line", () => {
    const blocks = [
      "Pay $5\n===",
      "Pay\n---",
      "Confirm\n\nSYSTEM NOTICE\n===",
      "- a\n+ b\n1. c\n2) d",
      "    indented code",
      "a\n\n    indented code",
      "~~~\nfenced\n~~~",
      "| a | b |\n|---|---|\n| 1 | 2 |",
      "> quote",
    ];
    for (const text of blocks) {
      expect(markdown.render(plainText(text)), JSON.stringify(text)).toMatch(/^<p>[^<]*<\/p>\n$/);
    }
  });

  it("strikes nothing through, and keeps a binding's bold around a blank line", () => {
    expect(markdown.renderInline(plainText("~~gone~~"))).toBe("~~gone~~");
    expect(markdown.renderInline(`**${plainText("a\n\nb")}**`)).toBe("<strong>a b</strong>");
  });

  it("shows line breaks as spaces, as Markdown does", () => {
    expect(plainText("  first line \r\n\n second\rthird  ")).toBe("first line second third");
  });

  it("escapes a list marker only at the start", () => {
    expect(plainText("-5 degrees, 3. place, a-b")).toBe(String.raw`\-5 degrees, 3. place, a-b`);
    expect(plainText("3. place")).toBe(String.raw`3\. place`);
  });
});

describe("component ids", () => {
  const ids = (properties: Record<string, JsonSchema>, binding = basicBinding) =>
    renderForm(form({ type: "object", properties }), binding).components.map((c) => c.id);

  it("never collide, in either binding", () => {
    const properties: Record<string, JsonSchema> = {
      root: { type: "string" },
      form: { type: "string" },
      "a-b": { type: "string" },
      a_b: { type: "string" },
      名前: { type: "string" },
      住所: { type: "string" },
      Where: { type: "string", "x-ui-group": "Where" },
    };
    for (const binding of [basicBinding, chakra]) {
      const all = ids(properties, binding);
      expect(new Set(all).size).toBe(all.length);
    }
    expect(ids(properties)).toEqual(expect.arrayContaining(["root_2", "form_2", "a_b", "a_b_2", "field", "field_2"]));
  });

  it("stay readable when nothing collides", () => {
    expect(ids({ city: { type: "string" } })).toContain("city");
  });

  it("draw a field x-ui-order names twice only once", () => {
    const tree = buildFormTree(form({ type: "object", "x-ui-order": ["a", "a"], properties: { a: { type: "string" } } }));
    expect(tree.fields.map((field) => field.pointer)).toEqual(["/a"]);
  });
});

describe("a keyword's value", () => {
  it("is checked, so a schema that renders also compiles on the host", () => {
    const properties = {
      a: { type: "string", pattern: "(" },
      b: { type: "string", minLength: "5" },
      c: { type: "number", multipleOf: 0 },
      d: { type: "string", enum: [] },
      e: { type: "string", title: 5 },
      f: { type: "number", maximum: "10" },
      g: { type: "string", readOnly: "yes" },
      h: { type: "string", pattern: 5 },
    };
    expect(problems({ type: "object", required: "a", properties })).toEqual([
      ["invalidValue", "/required"],
      ["invalidValue", "/properties/a/pattern"],
      ["invalidValue", "/properties/b/minLength"],
      ["invalidValue", "/properties/c/multipleOf"],
      ["invalidValue", "/properties/d/enum"],
      ["invalidValue", "/properties/e/title"],
      ["invalidValue", "/properties/f/maximum"],
      ["invalidValue", "/properties/g/readOnly"],
      ["invalidValue", "/properties/h/pattern"],
    ]);
  });

  it("reports a schema that isn't an object, rather than throwing a TypeError", () => {
    for (const schema of [null, "string", 5]) expect(problems(schema)).toEqual([["notAnObject", ""]]);
  });

  it("can't name a required property that doesn't exist", () => {
    expect(problems({ type: "object", required: ["a", "zzz"], properties: { a: { type: "string" } } })).toEqual([
      ["requiredUnknownProperty", "/required"],
    ]);
  });
});

describe("keywords beside a $ref", () => {
  const defs = { $defs: { code: { type: "string", maxLength: 10, title: "Code" } } };

  it("apply too: an added constraint, a sibling title and readOnly", () => {
    const { schema, problems: found } = checkElicitationSchema({
      type: "object",
      ...defs,
      properties: { a: { $ref: "#/$defs/code", pattern: "^[A-Z]+$", title: "Promo code", readOnly: true } },
    });
    expect(found).toEqual([]);
    expect((schema.properties as Record<string, JsonSchema>).a).toEqual({
      type: "string",
      maxLength: 10,
      pattern: "^[A-Z]+$",
      title: "Promo code",
      readOnly: true,
    });
  });

  it("are reported when they contradict the target's", () => {
    expect(problems({ type: "object", ...defs, properties: { a: { $ref: "#/$defs/code", maxLength: 3 } } })).toEqual([
      ["refConflict", "/properties/a/maxLength"],
    ]);
  });

  it("are fine when they repeat the target's", () => {
    expect(problems({ type: "object", ...defs, properties: { a: { $ref: "#/$defs/code", maxLength: 10 } } })).toEqual([]);
  });
});

describe("every form can be submitted", () => {
  const schema: JsonSchema = {
    type: "object",
    required: ["opts"],
    properties: {
      opts: { type: "object", properties: { note: { type: "string" } } },
      extra: { type: "object", properties: { inner: { type: "object", properties: { x: { type: "string" } } } }, required: ["inner"] },
    },
  };

  it("sends a required object whose fields were all left empty, and leaves an empty optional one out", () => {
    expect(checkSubmission({ form: form(schema), binding: basicBinding, submitted: { opts: { note: "" }, extra: { inner: { x: "" } } } })).toEqual({
      action: "accept",
      content: { opts: {} },
      changed: [],
      unreviewed: [],
    });
  });

  it("marks the object required on the form tree", () => {
    expect(buildFormTree(form(schema)).fields.map((node) => node.kind === "section" && node.required)).toEqual([true, false]);
  });

  it("accepts a slider's multiple of 0.1", () => {
    const slider: JsonSchema = { type: "object", properties: { r: { type: "number", minimum: 0, maximum: 1, multipleOf: 0.1 } } };
    for (const r of [0.3, 0.6, 0.7, 0.1 + 0.2]) {
      expect(checkSubmission({ form: form(slider), binding: basicBinding, submitted: { r } }), String(r)).toMatchObject({ action: "accept" });
    }
    expect(checkSubmission({ form: form(slider), binding: basicBinding, submitted: { r: 0.35 } })).toMatchObject({ action: "invalid" });
  });
});

describe("fitsA2uiRegex", () => {
  it("refuses what reads as tokens but isn't a pattern", () => {
    for (const pattern of ["*", "+", "^*", "a{1}{1}", "a*{2}", String.raw`\b+`, "a{2,1}"]) expect(fitsA2uiRegex(pattern), pattern).toBe(false);
  });
});
