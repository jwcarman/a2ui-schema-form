// The /mcp adapters: an elicitation request in, an ElicitResult out, with the same re-validation as acceptSubmission.
import { describe, expect, it } from "vitest";
import { basicBinding, renderForm, type JsonSchema } from "../src";
import { elicitationForm, elicitationResult } from "../src/mcp";

// The Everything server's form, including its legacy enumNames field.
const requestedSchema: JsonSchema = {
  type: "object",
  required: ["name"],
  properties: {
    name: { type: "string", title: "Name" },
    pet: { type: "string", enum: ["pet-1", "pet-2"], enumNames: ["Cats", "Dogs"], default: "pet-1" },
    count: { type: "integer", minimum: 1, maximum: 100, default: 42 },
  },
};
const params = { message: "Please provide inputs for the following fields:", requestedSchema };

describe("elicitationForm", () => {
  it("renders the server's message as the summary, with a Submit button and defaults prefilled", () => {
    const form = elicitationForm(params);
    const { tree, dataModel } = renderForm(form, basicBinding);
    expect(tree.summary).toBe(params.message);
    expect(tree.approveLabel).toBe("Submit");
    expect(dataModel.payload).toEqual({ name: "", pet: ["pet-1"], count: 42 });
  });

  it("names the server that is asking in the heading", () => {
    expect(renderForm(elicitationForm(params), basicBinding).tree.title).toBe("Input requested");
    expect(renderForm(elicitationForm(params, { serverName: "Claims Desk" }), basicBinding).tree.title).toBe(
      "Claims Desk needs your input",
    );
  });

  it("labels legacy enumNames options", () => {
    const { tree } = renderForm(elicitationForm(params), basicBinding);
    const pet = tree.fields.find((node) => node.kind === "choice");
    expect(pet?.kind === "choice" && pet.options).toEqual([
      { value: "pet-1", label: "Cats" },
      { value: "pet-2", label: "Dogs" },
    ]);
  });

  it("refuses a URL-mode request, naming what to do instead", () => {
    expect(() => elicitationForm({ ...params, mode: "url" } as never)).toThrow(/Open its url/);
  });
});

describe("elicitationResult", () => {
  const form = elicitationForm(params);

  it("accepts a valid payload as decoded content", () => {
    const event = { name: "accept", context: { payload: { name: "Ada", pet: ["pet-2"], count: 7 } } };
    expect(elicitationResult(event, form, basicBinding)).toEqual({
      action: "accept",
      content: { name: "Ada", pet: "pet-2", count: 7 },
    });
  });

  it("returns invalid instead of answering the server when the payload breaks the schema", () => {
    const event = { name: "accept", context: { payload: { pet: ["pet-1"], count: 500 } } };
    const result = elicitationResult(event, form, basicBinding);
    expect(result.action).toBe("invalid");
  });

  it("maps decline and cancel", () => {
    expect(elicitationResult({ name: "decline" }, form, basicBinding)).toEqual({ action: "decline" });
    expect(elicitationResult({ name: "cancel" }, form, basicBinding)).toEqual({ action: "cancel" });
  });

  it("refuses an event the form doesn't send", () => {
    expect(() => elicitationResult({ name: "submit" }, form, basicBinding)).toThrow(/isn't one of the form's events/);
  });
});

describe("enumNames", () => {
  it("must give one string label per enum value", async () => {
    const { checkElicitationSchema } = await import("../src");
    const bad = { type: "object", properties: { pet: { type: "string", enum: ["a", "b"], enumNames: ["A"] } } };
    expect(checkElicitationSchema(bad, { problems: "collect" }).problems.map((p) => p.code)).toEqual([
      "unsupportedChoice",
    ]);
  });
});

describe("an optional field's checks", () => {
  it("let it stay empty: empty, or valid", async () => {
    const { constraintChecks } = await import("../src/bindings/checks");
    const schema = { type: "object", properties: { email: { type: "string", format: "email" } } };
    const { tree } = renderForm({ schema, values: {}, summary: "s" }, basicBinding);
    const node = tree.fields[0];
    if (node === undefined || node.kind === "section") throw new Error("expected a field");
    const value = { "@path": "/payload/email" };
    expect(constraintChecks(node, "/payload/email", { numeric: false })).toEqual([
      {
        condition: {
          "@call": "or",
          args: {
            values: [
              { "@call": "not", args: { value: { "@call": "required", args: { value } } } },
              { "@call": "email", args: { value } },
            ],
          },
        },
        message: "Email must be an email address.",
      },
    ]);
  });
});
