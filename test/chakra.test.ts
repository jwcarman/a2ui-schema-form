// The Chakra binding: rendered for an a2ui-chakra catalog, round-tripped through a2ui-surface-schema, and accepted.
// The fixture is the catalog a2ui-chakra 0.2.0 serializes (defineChakraCatalog(...).catalog.toJson()), Apache-2.0.
import type { CatalogDocument } from "@jwcarman/a2ui-surface-schema";
import { describe, expect, it } from "vitest";
import { acceptSubmission, chakraBinding, renderForm, type JsonSchema, type SurfaceComponent } from "../src";
import chakra from "./fixtures/chakra-catalog.json";
import { claimMeta, claimSchema, claimValues } from "./fixtures/claim";
import { roundTrip } from "./roundTrip";

const binding = chakraBinding("https://example.test/chakra/v1");
const catalog = chakra as unknown as CatalogDocument;
const form = { schema: claimSchema, values: claimValues, meta: claimMeta, summary: "Files a claim." };
const byId = (components: SurfaceComponent[], id: string) => components.find((component) => component.id === id);

describe("chakraBinding", () => {
  const rendered = renderForm(form, binding);

  it("uses the catalog's typed inputs, so numbers and single choices are held as themselves", () => {
    expect(rendered.components.map((component) => [component.id, component.component])).toEqual(
      expect.arrayContaining([
        ["root", "Column"],
        ["policyNumber", "TextField"],
        ["lossDate", "DateTimeInput"],
        ["lossType", "RadioGroup"],
        ["Incident", "Fieldset"],
        ["location", "Fieldset"],
        ["description", "TextField"],
        ["injuries", "Checkbox"],
        ["vehicles", "NumberInput"],
        ["form__accept", "Button"],
      ]),
    );
    expect(rendered.dataModel.payload).toEqual({
      lossDate: "2026-12-01",
      lossType: "collision",
      location: { street: "", city: "", state: "" },
      description: claimValues.description,
      injuries: false,
      vehicles: null,
    });
  });

  it("shows a locked value as a disabled literal, and provenance as each input's description", () => {
    expect(byId(rendered.components, "policyNumber")).toEqual({
      id: "policyNumber",
      component: "TextField",
      label: "Policy number",
      value: "AU-12345678",
      disabled: true,
      description: "From the policy on file",
    });
    expect(byId(rendered.components, "lossType")).toMatchObject({ description: "Agent's guess · please check" });
    expect(byId(rendered.components, "vehicles")).toMatchObject({ format: "integer", min: 1, step: 1 });
  });

  it("picks a Select past six options, or when x-ui-widget asks", () => {
    const options = Array.from({ length: 7 }, (_, index) => `o${index}`);
    const schema: JsonSchema = {
      type: "object",
      properties: {
        many: { type: "string", enum: options },
        few: { type: "string", enum: ["a", "b"], "x-ui-widget": "select" },
      },
    };
    const { components } = renderForm({ schema, values: {}, summary: "s" }, binding);
    expect([byId(components, "many"), byId(components, "few")].map((component) => component?.component)).toEqual([
      "Select",
      "Select",
    ]);
  });

  it("round-trips through a2ui-surface-schema with only the date's format left to the host", () => {
    const result = roundTrip(claimSchema, claimValues, claimMeta, binding, catalog);
    expect(result.derived.problems).toEqual([]);
    expect(result.derived.unresolved).toEqual([]);
    expect(result.mismatches).toEqual([]);
    expect(result.invented).toEqual([]);
    expect(result.clientCannotCheck).toEqual(["/lossDate format"]);
  });

  it("accepts what the renderer sends back, emptied number box included", () => {
    const submitted = {
      ...rendered.dataModel.payload,
      lossType: "theft",
      vehicles: 3,
      location: { street: "", city: "Columbus", state: "OH" },
    };
    expect(acceptSubmission({ form, binding, actionId: "a", secret: "k", submitted })).toMatchObject({
      action: "accept",
      content: { ...claimValues, lossType: "theft", vehicles: 3, location: { city: "Columbus", state: "OH" } },
      changed: ["/lossType", "/location/city", "/location/state", "/vehicles"],
    });
    expect(
      acceptSubmission({ form, binding, actionId: "a", secret: "k", submitted: { ...submitted, vehicles: null } }),
    ).toMatchObject({
      action: "accept",
      changed: ["/lossType", "/location/city", "/location/state"],
    });
  });
});
