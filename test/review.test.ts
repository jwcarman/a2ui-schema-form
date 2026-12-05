// The rest of what the 0.1.0 review found: Markdown blocks through plain text, component ids that collide, schemas
// that rendered but threw or loosened on the host, forms that could never be submitted, and patterns that aren't.
import MarkdownIt from "markdown-it";
import { describe, expect, it } from "vitest";
import {
  basicBinding,
  buildFormTree,
  canonicalJson,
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
const form = (schema: JsonSchema, extra: Partial<FormRequest> = {}): FormRequest => ({
  schema,
  values: {},
  summary: "s",
  ...extra,
});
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
    const tree = buildFormTree(
      form({ type: "object", "x-ui-order": ["a", "a"], properties: { a: { type: "string" } } }),
    );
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
    expect(problems({ type: "object", ...defs, properties: { a: { $ref: "#/$defs/code", maxLength: 10 } } })).toEqual(
      [],
    );
  });
});

describe("every form can be submitted", () => {
  const schema: JsonSchema = {
    type: "object",
    required: ["opts"],
    properties: {
      opts: { type: "object", properties: { note: { type: "string" } } },
      extra: {
        type: "object",
        properties: { inner: { type: "object", properties: { x: { type: "string" } } } },
        required: ["inner"],
      },
    },
  };

  it("sends a required object whose fields were all left empty, and leaves an empty optional one out", () => {
    expect(
      checkSubmission({
        form: form(schema),
        binding: basicBinding,
        submitted: { opts: { note: "" }, extra: { inner: { x: "" } } },
      }),
    ).toEqual({
      action: "accept",
      content: { opts: {} },
      changed: [],
      unreviewed: [],
    });
  });

  it("marks the object required on the form tree", () => {
    expect(buildFormTree(form(schema)).fields.map((node) => node.kind === "section" && node.required)).toEqual([
      true,
      false,
    ]);
  });

  it("accepts a slider's multiple of 0.1", () => {
    const slider: JsonSchema = {
      type: "object",
      properties: { r: { type: "number", minimum: 0, maximum: 1, multipleOf: 0.1 } },
    };
    for (const r of [0.3, 0.6, 0.7, 0.1 + 0.2]) {
      expect(checkSubmission({ form: form(slider), binding: basicBinding, submitted: { r } }), String(r)).toMatchObject(
        { action: "accept" },
      );
    }
    expect(checkSubmission({ form: form(slider), binding: basicBinding, submitted: { r: 0.35 } })).toMatchObject({
      action: "invalid",
    });
  });
});

describe("fitsA2uiRegex", () => {
  it("refuses what reads as tokens but isn't a pattern", () => {
    for (const pattern of ["*", "+", "^*", "a{1}{1}", "a*{2}", String.raw`\b+`, "a{2,1}"])
      expect(fitsA2uiRegex(pattern), pattern).toBe(false);
  });
});

describe("the re-review's follow-ups", () => {
  const submit = (schema: JsonSchema, submitted: unknown, binding = basicBinding) =>
    checkSubmission({ form: form(schema), binding, submitted });
  const text = (pattern: string): JsonSchema => ({ type: "object", properties: { a: { type: "string", pattern } } });

  it("refuses a pattern too long or too big to match quickly", () => {
    expect(problems(text("a".repeat(1001)))).toEqual([["invalidValue", "/properties/a/pattern"]]);
    expect(problems(text(`^${"(\\p{L}{0,1000})".repeat(2)}$`))).toEqual([["invalidValue", "/properties/a/pattern"]]);
    expect(problems(text("^[\\p{L} '-]{1,100}$"))).toEqual([]);
  });

  it("fails a pattern on text longer than the host matches", () => {
    expect(submit(text("^a+$"), { a: "a".repeat(100_000) })).toMatchObject({ action: "accept" });
    expect(submit(text("^a+$"), { a: "a".repeat(100_001) })).toMatchObject({ action: "invalid" });
  });

  it("checks each pattern of a schema with its own, not the first one compiled", () => {
    const schema: JsonSchema = {
      type: "object",
      properties: { a: { type: "string", pattern: "^a$" }, b: { type: "string", pattern: "^b$" } },
    };
    expect(submit(schema, { a: "a", b: "b" })).toMatchObject({ action: "accept" });
    expect(submit(schema, { a: "a", b: "a" })).toMatchObject({ action: "invalid", errors: [{ pointer: "/b" }] });
  });

  it("allows only { const, title } in an option, both strings", () => {
    for (const option of [
      { const: "a", title: 5 },
      { const: "a", pattern: "(" },
      { const: "a", $ref: "http://x/y" },
      { const: "a", not: {} },
    ]) {
      expect(
        problems({ type: "object", properties: { a: { type: "string", oneOf: [option] } } }),
        JSON.stringify(option),
      ).toEqual([["unsupportedChoice", "/properties/a/oneOf"]]);
    }
  });

  it("refuses a required name listed twice, or one an object without properties can't have", () => {
    expect(problems({ type: "object", required: ["a", "a"], properties: { a: { type: "string" } } })).toEqual([
      ["invalidValue", "/required"],
    ]);
    expect(problems({ type: "object", properties: { o: { type: "object", required: ["x"] } } })).toEqual([
      ["requiredUnknownProperty", "/properties/o/required"],
    ]);
  });

  it("allows floating-point noise in multipleOf, not values that aren't multiples", () => {
    const multiple = (multipleOf: number, n: unknown) =>
      submit({ type: "object", properties: { n: { type: "number", multipleOf } } }, { n }).action;
    for (const [m, n] of [
      [0.1, "0.3"],
      [0.1, 0.1 + 0.2],
      [0.1, "1000.3"],
      [0.01, "123456.78"],
      [0.25, "7.75"],
      [1e-9, "0.000000003"],
    ] as const) {
      expect(multiple(m, n), `${n} of ${m}`).toBe("accept");
    }
    for (const [m, n] of [
      [1, "5.0000000001"],
      [1e6, "1000000.0005"],
      [0.01, "1e-12"],
      [0.1, "0.35"],
      [3, "1e20"],
      [1e-10, "1e308"],
    ] as const) {
      expect(multiple(m, n), `${n} of ${m}`).toBe("invalid");
    }
    expect(
      submit({ type: "object", properties: { n: { type: "number", multipleOf: 0.1 } } }, { n: "0.35" }),
    ).toMatchObject({
      errors: [{ pointer: "/n", message: "must be multiple of 0.1" }],
    });
  });

  it("shows a locked value exactly, quoting one whose spaces plain text would hide", () => {
    const shown = (value: unknown, binding = basicBinding) => {
      const rendered = renderForm(
        form(
          { type: "object", properties: { a: { type: "string", title: "A" } } },
          { values: { a: value }, meta: { "/a": { locked: true } } },
        ),
        binding,
      );
      const component = rendered.components.find((c) => c.id === (binding === basicBinding ? "a__value" : "a"));
      return binding === basicBinding ? component?.text : component?.value;
    };
    expect(shown("line1\n\n   line2   \n")).toBe(String.raw`A: "line1\\n\\n   line2   \\n"`);
    expect(shown("two  spaces", chakra)).toBe('"two  spaces"');
    expect(shown("AU-12345678")).toBe("A: AU-12345678");
  });

  it("draws no horizontal rule for an untitled section", () => {
    const rendered = renderForm(
      form({ type: "object", properties: { o: { type: "object", title: "", properties: { a: { type: "string" } } } } }),
      basicBinding,
    );
    expect(rendered.components.find((c) => c.id === "o__heading")?.text).toBe("");
  });

  it("leaves an optional object named with a # out when it is left empty", () => {
    const schema: JsonSchema = {
      type: "object",
      properties: {
        "a#b": {
          type: "object",
          required: ["inner", "must"],
          properties: { inner: { type: "object", properties: { z: { type: "string" } } }, must: { type: "string" } },
        },
      },
    };
    expect(submit(schema, {})).toMatchObject({ action: "accept", content: {} });
  });

  it("keeps a readOnly target locked whatever is beside its $ref", () => {
    const { schema } = checkElicitationSchema({
      type: "object",
      $defs: { s: { type: "string", readOnly: true } },
      properties: { a: { $ref: "#/$defs/s", readOnly: false }, b: { $ref: "#/$defs/s" } },
    });
    expect(schema.properties).toMatchObject({ a: { readOnly: true }, b: { readOnly: true } });
  });

  it("refuses number text a double can't hold as written", () => {
    const integer: JsonSchema = { type: "object", properties: { n: { type: "integer" } } };
    expect(submit(integer, { n: "9007199254740993" })).toMatchObject({ action: "invalid" });
    expect(submit(integer, { n: "9007199254740991" })).toMatchObject({
      action: "accept",
      content: { n: 9007199254740991 },
    });
    const number: JsonSchema = { type: "object", properties: { n: { type: "number" } } };
    expect(submit(number, { n: "1e-400" })).toMatchObject({ action: "invalid" });
    expect(submit(number, { n: "0.0e5" })).toMatchObject({ action: "accept", content: { n: 0 } });
  });
});

describe("the review's minor findings", () => {
  it("keeps a sensitive locked value out of the components, behind a mask of fixed length", () => {
    const request = form(
      { type: "object", properties: { ssn: { type: "string", title: "SSN", "x-ui-sensitive": true } } },
      { values: { ssn: "123-45-6789" }, meta: { "/ssn": { locked: true } } },
    );
    for (const binding of [basicBinding, chakra]) {
      expect(JSON.stringify(renderForm(request, binding).components)).not.toContain("123-45-6789");
    }
    expect(renderForm(request, basicBinding).components.find((c) => c.id === "ssn__value")?.text).toBe("SSN: ••••••••");
    expect(renderForm(request, chakra).components.find((c) => c.id === "ssn")?.value).toBe("••••••••");
    expect(checkSubmission({ form: request, binding: basicBinding, submitted: {} })).toMatchObject({
      content: { ssn: "123-45-6789" },
    });
  });

  it("doesn't call a field changed that came back as the form showed it", () => {
    const schema: JsonSchema = {
      type: "object",
      required: ["tags"],
      properties: {
        agree: { type: "boolean" },
        tags: { type: "array", items: { enum: ["a", "b"] } },
        note: { type: "string" },
      },
    };
    for (const binding of [basicBinding, chakra]) {
      expect(
        checkSubmission({ form: form(schema), binding, submitted: { agree: false, tags: [], note: "" } }),
      ).toMatchObject({
        action: "accept",
        content: { agree: false, tags: [] },
        changed: [],
      });
      expect(
        checkSubmission({ form: form(schema), binding, submitted: { agree: true, tags: ["a"], note: "hi" } }),
      ).toMatchObject({
        changed: ["/agree", "/tags", "/note"],
      });
    }
  });

  it("asks to check a value below the request's lowConfidence, whatever its source", () => {
    const request = (lowConfidence: number) =>
      form(
        { type: "object", properties: { city: { type: "string" } } },
        { values: { city: "Columbus" }, meta: { "/city": { source: "lookup", confidence: 0.8 } }, lowConfidence },
      );
    expect(renderForm(request(0.9), basicBinding).components.find((c) => c.id === "city__caption")?.text).toBe(
      "please check",
    );
    expect(renderForm(request(0.9), chakra).components.find((c) => c.id === "city")?.description).toBe("please check");
    expect(renderForm(request(0.5), basicBinding).components.find((c) => c.id === "city__caption")).toBeUndefined();
    expect(buildFormTree(request(0.9)).fields[0]).toMatchObject({ status: "toCheck", lowConfidence: true });
  });

  it("draws a string with anyOf options as a choice", () => {
    const tree = buildFormTree(
      form({
        type: "object",
        properties: {
          size: {
            type: "string",
            anyOf: [
              { const: "s", title: "Small" },
              { const: "l", title: "Large" },
            ],
          },
        },
      }),
    );
    expect(tree.fields[0]).toMatchObject({
      kind: "choice",
      multiple: false,
      options: [
        { value: "s", label: "Small" },
        { value: "l", label: "Large" },
      ],
    });
  });

  it("signs [undefined] as [null], as JSON writes it, not as []", () => {
    expect(canonicalJson([undefined])).toBe("[null]");
    expect(canonicalJson([undefined])).not.toBe(canonicalJson([]));
  });
});
