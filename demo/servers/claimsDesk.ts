// Claims Desk: a small MCP server (protocol 2026-07-28) whose one tool, file_claim, takes whatever the agent knows
// and asks the user, through form-mode elicitation, for the rest. The form shows the agent's values as defaults, so
// the user checks them as well as filling the gaps. Stateless: the retry carries the original arguments again, plus
// the user's answer in inputResponses. Transport-free, so it runs over stdio (claims-desk.ts) and in the browser
// (the docs site's live demo).
import { McpServer, acceptedContent, fromJsonSchema, inputRequired, inputResponse } from "@modelcontextprotocol/server";

/** Every field the claim has; elicitation allows only flat primitives, so the tool's input is flat too. */
const FIELDS = {
  policyNumber: { type: "string", title: "Policy number", pattern: "^POL-[0-9]{6}$", description: "Like POL-123456" },
  lossDate: { type: "string", format: "date", title: "Date of loss" },
  lossType: {
    type: "string",
    title: "What happened",
    oneOf: [
      { const: "collision", title: "Collision" },
      { const: "theft", title: "Theft" },
      { const: "glass", title: "Glass damage" },
      { const: "weather", title: "Weather" },
    ],
  },
  description: { type: "string", title: "Description", maxLength: 500 },
  vehicles: { type: "integer", title: "Vehicles involved", minimum: 1, maximum: 6 },
  injuries: { type: "boolean", title: "Anyone injured?" },
  contactEmail: { type: "string", format: "email", title: "Email for updates" },
} as const;
type Field = keyof typeof FIELDS;
const REQUIRED: Field[] = ["policyNumber", "lossDate", "lossType", "description"];

const claimSchema = { type: "object", properties: FIELDS, required: REQUIRED, additionalProperties: false };
type Claim = Partial<Record<Field, string | number | boolean>>;

/** The form: every field, the agent's values as defaults, the claim's required fields required. */
function askForClaim(known: Claim, missing: Field[]) {
  const properties = Object.fromEntries(
    Object.entries(FIELDS).map(([name, schema]) => [
      name,
      known[name as Field] === undefined ? schema : { ...schema, default: known[name as Field] },
    ]),
  );
  const labels = missing.map((name) => FIELDS[name].title.toLowerCase()).join(", ");
  return inputRequired({
    inputRequests: {
      claim: inputRequired.elicit({
        message:
          missing.length > 0
            ? `To file this claim I still need: ${labels}. Please also check what the assistant filled in.`
            : "Please check the claim before it's filed.",
        requestedSchema: { type: "object", properties, required: REQUIRED } as never,
      }),
    },
  });
}

export function createClaimsDesk() {
  const server = new McpServer({ name: "claims-desk", title: "Claims Desk", version: "0.0.0" });
  server.registerTool(
    "file_claim",
    {
      title: "File an insurance claim",
      description:
        "Files a first notice of loss. Pass what you know; the user is asked for the rest and confirms all of it.",
      inputSchema: fromJsonSchema({ ...claimSchema, required: [] } as never),
    },
    async (args, ctx) => {
      const known = args as Claim;
      const answer = inputResponse(ctx.mcpReq.inputResponses, "claim");
      if (answer.kind === "missing") {
        // Always ask: the user confirms a claim even when the agent knew everything.
        return askForClaim(
          known,
          REQUIRED.filter((name) => known[name] === undefined || known[name] === ""),
        );
      }
      if (answer.kind === "elicit" && answer.action !== "accept") {
        return { content: [{ type: "text", text: `Not filed: the user chose ${answer.action}.` }], isError: true };
      }
      // The answer comes from the client: validate it against the schema before using it.
      const claim = acceptedContent(ctx.mcpReq.inputResponses, "claim", fromJsonSchema(claimSchema as never)) as
        Claim | undefined;
      if (claim === undefined) {
        // Ask again, keeping what the user typed.
        const typed = { ...known, ...(answer.kind === "elicit" ? (answer.content as Claim) : {}) };
        return askForClaim(
          typed,
          REQUIRED.filter((name) => typed[name] === undefined || typed[name] === ""),
        );
      }
      const claimNumber = `CLM-2026-${String(Math.floor(Math.random() * 1e6)).padStart(6, "0")}`;
      return {
        content: [{ type: "text", text: `Filed ${claimNumber} for policy ${String(claim.policyNumber)}.` }],
        structuredContent: { claimNumber, claim },
      };
    },
  );
  return server;
}
