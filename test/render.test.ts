import { describe, expect, it } from "vitest";
import { ElicitationSchemaError, basicBinding, buildFormTree, renderForm } from "../src";
import { claimMeta, claimSchema, claimValues } from "./fixtures/claim";

const request = {
  schema: claimSchema,
  values: claimValues,
  meta: claimMeta,
  summary: "Files a claim with your insurer.",
};

describe("buildFormTree", () => {
  const tree = buildFormTree(request);

  it("counts what is confirmed, what the agent guessed, and what is missing", () => {
    // street, city, state and vehicles have no value; the date and loss type are the agent's guesses.
    expect(tree.status).toEqual({ confirmed: 3, toCheck: 2, missing: 4 });
  });

  it("gives each field the status it is counted under", () => {
    const status = (nodes: typeof tree.fields): string[] =>
      nodes.flatMap((node) => (node.kind === "section" ? status(node.children) : [`${node.pointer} ${node.status}`]));
    expect(status(tree.fields)).toEqual([
      "/policyNumber confirmed",
      "/lossDate toCheck",
      "/lossType toCheck",
      "/location/street missing",
      "/location/city missing",
      "/location/state missing",
      "/description confirmed",
      "/injuries confirmed",
      "/vehicles missing",
    ]);
  });

  it("follows x-ui-order and collects x-ui-group siblings into a section", () => {
    expect(tree.fields.map((node) => [node.kind, node.pointer])).toEqual([
      ["locked", "/policyNumber"],
      ["date", "/lossDate"],
      ["choice", "/lossType"],
      ["section", "#Incident"],
      ["text", "/description"],
      ["toggle", "/injuries"],
      ["number", "/vehicles"],
    ]);
  });

  it("labels choices with their oneOf titles and humanizes untitled names", () => {
    const choice = tree.fields[2];
    expect(choice).toMatchObject({
      options: [
        { value: "collision", label: "Collision" },
        { value: "theft", label: "Theft" },
        { value: "weather", label: "Weather damage" },
      ],
    });
    const group = tree.fields[3];
    expect(
      group?.kind === "section" &&
        group.children[0]?.kind === "section" &&
        group.children[0].children.map((child) => child.label),
    ).toEqual(["Street", "City", "State"]);
  });
});

describe("renderForm with the basic catalog", () => {
  const form = renderForm(request, basicBinding);

  it("is deterministic", () => {
    expect(renderForm(request, basicBinding)).toEqual(form);
  });

  it("puts the root first and leaves locked values out of the data model", () => {
    expect(form.components[0]?.id).toBe("root");
    expect(form.dataModel.payload).not.toHaveProperty("policyNumber");
    expect(form.components.find((component) => component.id === "policyNumber__value")).toMatchObject({
      text: "Policy number: AU-12345678",
    });
  });

  it("holds values in the shapes the basic catalog's components take", () => {
    expect(form.dataModel.payload).toEqual({
      lossDate: "2026-12-01",
      lossType: ["collision"],
      location: { street: "", city: "", state: "" },
      description: claimValues.description,
      injuries: false,
      vehicles: "",
    });
  });

  it("turns the schema's constraints into A2UI checks, and gates Approve on all of them", () => {
    const description = form.components.find((component) => component.id === "description");
    expect(description?.["@checks"]).toEqual([
      {
        condition: { "@call": "required", args: { value: { "@path": "/payload/description" } } },
        message: "Describe what happened is required.",
      },
      {
        condition: { "@call": "length", args: { value: { "@path": "/payload/description" }, min: 20 } },
        message: "Describe what happened must be at least 20 characters.",
      },
    ]);
    const accept = form.components.find((component) => component.id === "form__accept");
    expect(accept?.["@checks"] as unknown[]).toHaveLength(6);
    expect(accept?.action).toEqual({ event: { name: "accept", context: { payload: { "@path": "/payload" } } } });
  });

  it("shows provenance under guessed and sourced values", () => {
    const captions = form.components
      .filter((component) => component.id.endsWith("__caption"))
      .map((component) => component.text);
    expect(captions).toEqual([
      "From the policy on file",
      'Agent\'s guess · From "Tuesday"',
      "Agent's guess · please check",
    ]);
  });

  it("refuses a schema outside the subset", () => {
    expect(() =>
      renderForm(
        {
          ...request,
          schema: { type: "object", properties: { x: { anyOf: [{ type: "string" }, { type: "number" }] } } },
        },
        basicBinding,
      ),
    ).toThrow(ElicitationSchemaError);
  });
});

describe("the basic binding's Slider", () => {
  const slider = (property: Record<string, unknown>) =>
    renderForm(
      { schema: { type: "object", properties: { n: property } }, values: {}, summary: "s" },
      basicBinding,
    ).components.find((component) => component.id === "n");

  it("snaps an integer to whole numbers, and a multipleOf to its multiple", () => {
    expect(slider({ type: "integer", minimum: 1, maximum: 6 })).toMatchObject({
      component: "Slider",
      min: 1,
      max: 6,
      steps: 5,
    });
    expect(slider({ type: "number", minimum: 0, maximum: 100, multipleOf: 25 })).toMatchObject({ steps: 4 });
  });

  it("stays continuous for a plain number", () => {
    expect(slider({ type: "number", minimum: 0, maximum: 1 })).not.toHaveProperty("steps");
  });
});
