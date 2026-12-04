import { describe, expect, it } from "vitest";
import { acceptSubmission, basicBinding, canonicalJson, confirmationToken, renderForm, verifyConfirmation } from "../src";
import { claimMeta, claimSchema, claimValues } from "./fixtures/claim";

const form = { schema: claimSchema, values: claimValues, meta: claimMeta, summary: "Files a claim." };
const secret = "test-secret";
const actionId = "claims.create_fnol";

function submitted(changes: Record<string, unknown>) {
  const rendered = renderForm(form, basicBinding);
  return { ...rendered.dataModel.payload, ...changes };
}

describe("acceptSubmission", () => {
  it("decodes, keeps locked values, lists the changes and mints a token for exactly that payload", () => {
    const result = acceptSubmission({
      form,
      binding: basicBinding,
      actionId,
      secret,
      submitted: { ...submitted({ lossDate: "2026-11-30", vehicles: "2" }), location: { city: "Columbus" }, policyNumber: "AU-99999999" },
    });
    expect(result).toMatchObject({
      action: "accept",
      content: { ...claimValues, lossDate: "2026-11-30", vehicles: 2, location: { city: "Columbus" } },
      changed: ["/lossDate", "/location/city", "/vehicles"],
    });
    if (result.action !== "accept") throw new Error("expected accept");
    expect(result.content.policyNumber).toBe("AU-12345678");
    expect(verifyConfirmation(secret, result.token, actionId, result.content)).toBe(true);
  });

  it("refuses what the client let through but the schema doesn't allow", () => {
    const result = acceptSubmission({
      form,
      binding: basicBinding,
      actionId,
      secret,
      submitted: submitted({ lossDate: "Tuesday", vehicles: "0", description: "" }),
    });
    expect(result).toEqual({
      action: "invalid",
      errors: [
        { pointer: "/description", message: "must have required property 'description'" },
        { pointer: "/lossDate", message: 'must match format "date"' },
        { pointer: "/vehicles", message: "must be >= 1" },
      ],
    });
  });
});

describe("the confirmation token", () => {
  const payload = { b: 1, a: [1, { d: 2, c: 3 }] };

  it("binds to the action and the payload, whatever the key order", () => {
    const token = confirmationToken(secret, actionId, payload);
    expect(verifyConfirmation(secret, token, actionId, { a: [1, { c: 3, d: 2 }], b: 1 })).toBe(true);
    expect(verifyConfirmation(secret, token, actionId, { ...payload, b: 2 })).toBe(false);
    expect(verifyConfirmation(secret, token, "refunds.issue", payload)).toBe(false);
    expect(verifyConfirmation("other-secret", token, actionId, payload)).toBe(false);
    expect(verifyConfirmation(secret, "short", actionId, payload)).toBe(false);
  });

  it("hashes canonical JSON", () => {
    expect(canonicalJson({ b: 1, a: undefined, c: [true, null, "x"] })).toBe('{"b":1,"c":[true,null,"x"]}');
  });
});
