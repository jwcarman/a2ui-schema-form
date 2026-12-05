// The registered schema for claims.create_fnol and what the agent gathered from "Someone backed into me at the
// grocery store lot on Tuesday, my bumper's wrecked, nobody got hurt."
export const form = {
  summary:
    "Files a first notice of loss with your insurer. Check the agent's guesses, fill in what's missing, then submit.",
  approveLabel: "Submit claim",
  schema: {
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
        properties: {
          street: { type: "string", title: "Street" },
          city: { type: "string", title: "City" },
          state: { type: "string", title: "State", maxLength: 2 },
        },
      },
      description: { type: "string", title: "Describe what happened", minLength: 20, "x-ui-widget": "textarea" },
      injuries: { type: "boolean", title: "Anyone injured?" },
      vehicles: { type: "integer", title: "Vehicles involved", minimum: 1, maximum: 6, default: 2 },
    },
  },
  values: {
    policyNumber: "AU-12345678",
    lossDate: "2026-12-01",
    lossType: "collision",
    description: "Someone backed into me at the grocery store lot; my bumper is wrecked.",
    injuries: false,
  },
  meta: {
    "/policyNumber": { source: "lookup", locked: true, note: "From the policy on file" },
    "/lossDate": { source: "inferred", confidence: 0.7, note: 'From "Tuesday"' },
    "/lossType": { source: "inferred", confidence: 0.5, note: 'From "backed into me"' },
    "/description": { source: "user", note: "In your words" },
    "/injuries": { source: "user" },
  },
} as const;
