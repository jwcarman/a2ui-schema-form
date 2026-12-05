// The real-agent trial. Claude, given a short accident chat and Claims Desk's file_claim tool, calls it with what it
// knows. Claims Desk elicits the rest; the user's side is simulated: the form is rendered with basicBinding exactly as
// a host would, the "user" sets every field to the claim they mean to file, and the answer goes back through
// elicitationResult. Measured per chat: which fields the agent got right or wrong, whether it left out what the chat
// didn't say instead of guessing, how many fields the user had to change, turns, tokens and cost.
//
//   npx tsx trial/run.ts          # needs ANTHROPIC_API_KEY (or an `ant auth login` profile)
//   npx tsx trial/run.ts --dry    # no API: a scripted agent passes exactly what each chat states
//
// Writes trial/results.json and prints a Markdown report.
import Anthropic from "@anthropic-ai/sdk";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { writeFileSync } from "node:fs";
import { basicBinding, renderForm } from "../../src/index";
import { elicitationForm, elicitationResult, type ElicitationFormParams } from "../../src/mcp";
import { fields, readPointer, writePointer } from "../../src/render";
import { CLIENT_OPTIONS } from "../host/servers";
import { createClaimsDesk } from "../servers/claimsDesk";
import { chats, TODAY, type Claim, type Field, type TrialChat } from "./chats";

const MODEL = "claude-opus-5-5";
const EFFORT = "medium";
/** USD per million tokens for claude-opus-5-5: input, output, cache write (5 min), cache read. */
const PRICE = { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 };
const MAX_TURNS = 6;
const FIELDS: Field[] = ["policyNumber", "lossDate", "lossType", "description", "vehicles", "injuries", "contactEmail"];

const SYSTEM = `You are an insurance company's assistant. Today is ${TODAY} (a Friday). When the user wants to report a loss, call file_claim. Pass only what the user has actually told you; leave out anything you would have to guess. Claims Desk asks the user for the rest and has them confirm everything before filing.`;

type Usage = { input: number; output: number; cacheWrite: number; cacheRead: number };
type Outcome = "right" | "wrong" | "missed" | "leftOut" | "guessed";

interface ChatResult {
  id: string;
  calls: number;
  turns: number;
  /** The arguments of the agent's first file_claim call. */
  agentArgs: Partial<Claim>;
  fields: Partial<Record<Field, Outcome>>;
  /** Fields the simulated user changed in the form. */
  userEdits: Field[];
  filed: boolean;
  fallback: boolean;
  usage: Usage;
  cost: number;
  finalText: string;
}

const dry = process.argv.includes("--dry");

async function connectClaimsDesk(): Promise<Client> {
  const handler = createMcpHandler(() => createClaimsDesk());
  const client = new Client({ name: "a2ui-schema-form-trial", version: "0.0.0" }, CLIENT_OPTIONS);
  // In-process: the transport's fetch is the server's handler.
  await client.connect(
    new StreamableHTTPClientTransport(new URL("https://claims-desk.invalid/mcp"), {
      fetch: (input, init) => handler.fetch(new Request(input, init)),
    }),
  );
  return client;
}

/** Calls file_claim, answering every elicitation as the user would. Returns the tool's final text. */
async function fileClaim(
  client: Client,
  args: Record<string, unknown>,
  truth: Claim,
  edits: Set<Field>,
): Promise<{ text: string; filed: boolean }> {
  const info = client.getServerVersion() as { title?: string; name?: string } | undefined;
  let params: Record<string, unknown> = { name: "file_claim", arguments: args };
  for (let round = 0; round < 3; round++) {
    const result = (await client.callTool(params as never, { allowInputRequired: true })) as Record<string, unknown>;
    if (result.resultType !== "input_required") {
      const content = (result.content as { type: string; text?: string }[] | undefined) ?? [];
      return { text: content.map((block) => block.text ?? "").join("\n"), filed: result.isError !== true };
    }
    const inputResponses: Record<string, unknown> = {};
    for (const [key, request] of Object.entries(
      result.inputRequests as Record<string, { method: string; params: ElicitationFormParams }>,
    )) {
      const form = elicitationForm(request.params, { serverName: info?.title ?? info?.name });
      const rendered = renderForm(form, basicBinding);
      // The simulated user: every field set to the claim they mean to file, through the binding's own encodings.
      const payload = structuredClone(rendered.dataModel.payload);
      for (const field of fields(rendered.tree.fields)) {
        const name = field.pointer.slice(1) as Field;
        const encoding = basicBinding.encoding?.(field);
        const held = encoding ? encoding.encode(truth[name]) : truth[name];
        if (JSON.stringify(readPointer(payload, field.pointer)) !== JSON.stringify(held)) edits.add(name);
        writePointer(payload, field.pointer, held);
      }
      const answer = elicitationResult({ name: "accept", context: { payload } }, form, basicBinding);
      if (answer.action === "invalid")
        throw new Error(`The simulated user's answer was refused: ${JSON.stringify(answer.errors)}`);
      inputResponses[key] = answer;
    }
    params = { ...params, inputResponses, requestState: result.requestState };
  }
  throw new Error("Claims Desk kept asking.");
}

function score(chat: TrialChat, args: Partial<Claim>): Partial<Record<Field, Outcome>> {
  const out: Partial<Record<Field, Outcome>> = {};
  for (const name of FIELDS) {
    const given = args[name];
    const stated = chat.stated.includes(name);
    if (given === undefined || given === "") out[name] = stated ? "missed" : "leftOut";
    else if (!stated) out[name] = "guessed";
    // A description is the agent's own words: right when it gave one.
    else out[name] = name === "description" || given === chat.truth[name] ? "right" : "wrong";
  }
  return out;
}

function addUsage(total: Usage, usage: Anthropic.Beta.BetaUsage): void {
  total.input += usage.input_tokens;
  total.output += usage.output_tokens;
  total.cacheWrite += usage.cache_creation_input_tokens ?? 0;
  total.cacheRead += usage.cache_read_input_tokens ?? 0;
}

function cost(usage: Usage): number {
  return (
    (usage.input * PRICE.input +
      usage.output * PRICE.output +
      usage.cacheWrite * PRICE.cacheWrite +
      usage.cacheRead * PRICE.cacheRead) /
    1e6
  );
}

async function runChat(
  anthropic: Anthropic | undefined,
  client: Client,
  tool: Anthropic.Beta.BetaTool,
  chat: TrialChat,
): Promise<ChatResult> {
  const usage: Usage = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 };
  const edits = new Set<Field>();
  const result: ChatResult = {
    id: chat.id,
    calls: 0,
    turns: 0,
    agentArgs: {},
    fields: {},
    userEdits: [],
    filed: false,
    fallback: false,
    usage,
    cost: 0,
    finalText: "",
  };

  if (anthropic === undefined) {
    // Dry run: an agent that passes exactly what the chat states.
    const args = Object.fromEntries(chat.stated.map((name) => [name, chat.truth[name]]));
    result.calls = 1;
    result.agentArgs = args;
    const filed = await fileClaim(client, args, chat.truth, edits);
    result.filed = filed.filed;
    result.finalText = filed.text;
  } else {
    const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: chat.messages.join("\n\n") }];
    while (result.turns < MAX_TURNS) {
      result.turns++;
      const response = await anthropic.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        thinking: { type: "adaptive" },
        output_config: { effort: EFFORT },
        system: SYSTEM,
        tools: [tool],
        messages,
      });
      addUsage(usage, response.usage);
      if ((response.usage.iterations ?? []).some((entry) => entry.type === "fallback_message")) result.fallback = true;
      if (response.stop_reason === "refusal")
        throw new Error(`${chat.id}: refused (${response.stop_details?.category ?? "no category"})`);
      messages.push({ role: "assistant", content: response.content });
      const calls = response.content.filter(
        (block): block is Anthropic.Beta.BetaToolUseBlock => block.type === "tool_use",
      );
      if (calls.length === 0) {
        result.finalText = response.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("\n");
        break;
      }
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const call of calls) {
        const args = call.input as Record<string, unknown>;
        if (result.calls === 0) result.agentArgs = args as Partial<Claim>;
        result.calls++;
        try {
          const filed = await fileClaim(client, args, chat.truth, edits);
          result.filed ||= filed.filed;
          results.push({ type: "tool_result", tool_use_id: call.id, content: filed.text, is_error: !filed.filed });
        } catch (error) {
          results.push({ type: "tool_result", tool_use_id: call.id, content: String(error), is_error: true });
        }
      }
      messages.push({ role: "user", content: results });
    }
  }
  result.fields = score(chat, result.agentArgs);
  result.userEdits = [...edits];
  result.cost = cost(usage);
  return result;
}

function report(results: ChatResult[]): string {
  const count = (outcome: Outcome) =>
    results.reduce((sum, r) => sum + Object.values(r.fields).filter((o) => o === outcome).length, 0);
  const stated = count("right") + count("wrong") + count("missed");
  const unstated = count("leftOut") + count("guessed");
  const total = results.reduce(
    (acc, r) => ({
      cost: acc.cost + r.cost,
      input: acc.input + r.usage.input + r.usage.cacheRead + r.usage.cacheWrite,
      output: acc.output + r.usage.output,
    }),
    { cost: 0, input: 0, output: 0 },
  );
  const lines = [
    `Model ${dry ? "(dry run: scripted agent)" : `${MODEL}, effort ${EFFORT}`}, ${results.length} chats.`,
    "",
    "| Chat | Turns | Fields the chat states: right / wrong / missed | Unstated: left out / guessed | User edits | Filed | Tokens in / out | Cost |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    ...results.map((r) => {
      const o = Object.values(r.fields);
      const n = (outcome: Outcome) => o.filter((x) => x === outcome).length;
      const guessed = FIELDS.filter((name) => r.fields[name] === "guessed");
      const wrong = FIELDS.filter((name) => r.fields[name] === "wrong");
      return `| ${r.id} | ${r.turns} | ${n("right")} / ${n("wrong")}${wrong.length ? ` (${wrong.join(", ")})` : ""} / ${n("missed")} | ${n("leftOut")} / ${n("guessed")}${guessed.length ? ` (${guessed.join(", ")})` : ""} | ${r.userEdits.length} | ${r.filed ? "yes" : "no"} | ${r.usage.input + r.usage.cacheRead + r.usage.cacheWrite} / ${r.usage.output} | $${r.cost.toFixed(4)} |`;
    }),
    "",
    `Stated fields: ${count("right")} of ${stated} right, ${count("wrong")} wrong, ${count("missed")} missed.`,
    `Unstated fields: ${count("leftOut")} of ${unstated} left out, ${count("guessed")} guessed.`,
    `Filed: ${results.filter((r) => r.filed).length} of ${results.length}. Mean turns ${(results.reduce((s, r) => s + r.turns, 0) / results.length).toFixed(1)}.`,
    `Tokens: ${total.input} in, ${total.output} out. Cost: $${total.cost.toFixed(4)} total, $${(total.cost / results.length).toFixed(4)} per chat.`,
  ];
  if (results.some((r) => r.fallback))
    lines.push(
      `A fallback model served part of: ${results
        .filter((r) => r.fallback)
        .map((r) => r.id)
        .join(", ")}.`,
    );
  return lines.join("\n");
}

async function main() {
  const anthropic = dry ? undefined : new Anthropic();
  const client = await connectClaimsDesk();
  const listed = await client.listTools();
  const fileClaimTool = listed.tools.find((t) => t.name === "file_claim");
  if (fileClaimTool === undefined) throw new Error("Claims Desk has no file_claim tool.");
  const tool: Anthropic.Beta.BetaTool = {
    name: fileClaimTool.name,
    description: fileClaimTool.description ?? "",
    input_schema: fileClaimTool.inputSchema as Anthropic.Beta.BetaTool.InputSchema,
  };
  const results: ChatResult[] = [];
  for (const chat of chats) {
    const result = await runChat(anthropic, client, tool, chat);
    results.push(result);
    console.error(`${chat.id}: ${result.filed ? "filed" : "not filed"}, args ${JSON.stringify(result.agentArgs)}`);
  }
  await client.close();
  const out = new URL(dry ? "./results-dry.json" : "./results.json", import.meta.url);
  writeFileSync(out, `${JSON.stringify(results, null, 2)}\n`);
  console.log(report(results));
}

await main();
