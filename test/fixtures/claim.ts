// The doc's first-notice-of-loss example, without the array of objects (not rendered yet).
import type { JsonSchema, Meta } from "../../src";

export const claimSchema: JsonSchema = {
  title: "Report a vehicle claim",
  type: "object",
  required: ["policyNumber", "lossDate", "lossType", "description"],
  "x-ui-order": ["policyNumber", "lossDate", "lossType", "location", "description", "injuries", "vehicles"],
  properties: {
    policyNumber: { type: "string", title: "Policy number", pattern: "^AU-[0-9]{8}$" },
    lossDate: { type: "string", format: "date", title: "Date of loss" },
    lossType: {
      type: "string",
      title: "What happened",
      oneOf: [
        { const: "collision", title: "Collision" },
        { const: "theft", title: "Theft" },
        { const: "weather", title: "Weather damage" },
      ],
    },
    location: {
      type: "object",
      title: "Where",
      "x-ui-group": "Incident",
      properties: { street: { type: "string" }, city: { type: "string" }, state: { type: "string", maxLength: 2 } },
    },
    description: { type: "string", title: "Describe what happened", minLength: 20, "x-ui-widget": "textarea" },
    injuries: { type: "boolean", title: "Anyone injured?" },
    vehicles: { type: "integer", title: "Vehicles involved", minimum: 1 },
  },
};

export const claimValues = {
  policyNumber: "AU-12345678",
  lossDate: "2026-12-01",
  lossType: "collision",
  description: "Someone backed into me at the grocery store lot; my bumper is wrecked.",
  injuries: false,
};

export const claimMeta: Meta = {
  "/policyNumber": { source: "lookup", locked: true, note: "From the policy on file" },
  "/lossDate": { source: "inferred", confidence: 0.7, note: "From \"Tuesday\"" },
  "/lossType": { source: "inferred", confidence: 0.5 },
  "/description": { source: "user" },
  "/injuries": { source: "user" },
};
