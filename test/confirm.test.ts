import { describe, expect, it } from "vitest";
import {
  acceptSubmission,
  basicBinding,
  canonicalJson,
  confirmationToken,
  renderForm,
  verifyConfirmation,
} from "../src";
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
      submitted: {
        ...submitted({ lossDate: "2026-11-30", vehicles: "2" }),
        location: { city: "Columbus" },
        policyNumber: "AU-99999999",
      },
    });
    expect(result).toMatchObject({
      action: "accept",
      content: { ...claimValues, lossDate: "2026-11-30", vehicles: 2, location: { city: "Columbus" } },
      changed: ["/lossDate", "/location/city", "/vehicles"],
      unreviewed: ["/lossType"],
    });
    if (result.action !== "accept") throw new Error("expected accept");
    expect(result.content.policyNumber).toBe("AU-12345678");
    expect(verifyConfirmation(secret, result.token, actionId, result.content)).toBe(true);
  });

  it("lists the values to check that came back unchanged: approved without being edited", () => {
    const result = acceptSubmission({ form, binding: basicBinding, actionId, secret, submitted: submitted({}) });
    expect(result).toMatchObject({ action: "accept", changed: [], unreviewed: ["/lossDate", "/lossType"] });
  });

  it("counts a schema default as to check, and never a locked value, which the user can't change", () => {
    const schema = {
      ...claimSchema,
      properties: {
        ...(claimSchema.properties as object),
        vehicles: { type: "integer", title: "Vehicles involved", minimum: 1, default: 2 },
      },
    };
    const meta = { ...claimMeta, "/policyNumber": { source: "inferred" as const, confidence: 0.3, locked: true } };
    const defaulted = { schema, values: claimValues, meta, summary: "Files a claim." };
    const held = renderForm(defaulted, basicBinding).dataModel.payload;
    const result = acceptSubmission({
      form: defaulted,
      binding: basicBinding,
      actionId,
      secret,
      submitted: { ...held, lossDate: "2026-11-30" },
    });
    expect(result).toMatchObject({ action: "accept", changed: ["/lossDate"], unreviewed: ["/lossType", "/vehicles"] });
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
