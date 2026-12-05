// The renderer's proof: the claim form, run back through a2ui-surface-schema.
import type { JsonSchema } from "../src";
import { describe, expect, it } from "vitest";
import { readPointer } from "../src/render";
import { claimMeta, claimSchema, claimValues } from "./fixtures/claim";
import { defined, roundTrip } from "./roundTrip";

describe("the basic binding round-trips through a2ui-surface-schema", () => {
  const result = roundTrip(claimSchema, claimValues, claimMeta);

  it("finds nothing wrong with the surface", () => {
    expect(result.derived.problems).toEqual([]);
    expect(result.derived.unresolved).toEqual([]);
  });

  it("holds every editable field in the type the binding declares", () => {
    expect(result.mismatches).toEqual([]);
    expect(result.invented).toEqual([]);
  });

  it("names the constraints only the host can enforce", () => {
    // DateTimeInput's value is a plain DynamicString, and the basic catalog's number input holds a string.
    expect(result.clientCannotCheck).toEqual(["/lossDate format", "/vehicles minimum"]);
  });

  it("requires on submit exactly the schema's required, editable fields", () => {
    const payload = defined(
      (result.derived.submit.properties as Record<string, JsonSchema>).payload,
      "submit's payload",
    );
    expect(payload.required).toEqual(["lossDate", "lossType", "description"]);
  });

  it("renders a data model the derived populate schema accepts", async () => {
    const { Ajv2020 } = await import("ajv/dist/2020.js");
    const ajv = new Ajv2020({ strict: false });
    const populate = ajv.compile(result.derived.populate);
    // The empty number field is held as "", which fails its own pattern until the user fills it: that's the check.
    const rest = Object.fromEntries(
      Object.entries(result.form.dataModel.payload).filter(([name]) => name !== "vehicles"),
    );
    expect(populate({ payload: rest })).toBe(true);
    expect(readPointer(result.form.dataModel, "/payload/lossType")).toEqual(["collision"]);
  });
});
