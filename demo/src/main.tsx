import { StrictMode, Suspense, lazy, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { MarkdownContext } from "@a2ui/react";
import { renderMarkdown } from "@a2ui/markdown-it";
import { A2uiChakraProvider } from "@jwcarman/a2ui-chakra";
import { Box, Button, Code, Container, Flex, Grid, Heading, Link, Stack, Text } from "@chakra-ui/react";
import { McpDemo } from "./McpDemo";
import { Bubble, Panel, SectionTitle, Steps, WireLog, type LogEntry, type Step } from "./ui";
import { api } from "./api";

type Accepted = {
  action: "accept";
  content: Record<string, unknown>;
  changed: string[];
  unreviewed: string[];
  token: string;
};

/** The renderer kits the demo can switch between. Each loads on its own, so their stylesheets don't meet. */
const KITS = {
  chakra: { label: "a2ui-chakra", catalog: "chakra", note: "Chakra catalog", load: () => import("./kits/chakra") },
  "chakra-basic": {
    label: "a2ui-chakra",
    catalog: "basic",
    note: "basic catalog",
    load: () => import("./kits/chakra"),
  },
  a2ui: { label: "A2UI reference", catalog: "basic", note: "basic catalog", load: () => import("./kits/a2ui") },
  material3: {
    label: "Material 3 Expressive",
    catalog: "basic",
    note: "basic catalog",
    load: () => import("./kits/material3"),
  },
} as const;
type KitName = keyof typeof KITS;
const requested = new URLSearchParams(window.location.search).get("kit");
const KIT: KitName = requested !== null && requested in KITS ? (requested as KitName) : "chakra";
const CATALOG = KITS[KIT].catalog;
const KIT_LABEL = `${KITS[KIT].label} · ${KITS[KIT].note}`;
const Kit = lazy(KITS[KIT].load);

/** The two showcases: the agent asking the user to confirm a tool call, and an MCP server eliciting input. */
const DEMOS = {
  confirm: {
    title: "Tool confirmation",
    blurb:
      "An agent filled in a tool call from a chat. The user checks it; the host binds the call to what they approved.",
  },
  mcp: {
    title: "MCP elicitation",
    blurb:
      "An MCP server asks the user for input mid-call. The client renders its schema as a form and answers on the retry.",
  },
} as const;
type DemoName = keyof typeof DEMOS;
const requestedDemo = new URLSearchParams(window.location.search).get("demo");
const DEMO: DemoName = requestedDemo !== null && requestedDemo in DEMOS ? (requestedDemo as DemoName) : "confirm";

function go(change: { kit?: KitName; demo?: DemoName }) {
  const params = new URLSearchParams({ kit: change.kit ?? KIT, demo: change.demo ?? DEMO });
  window.location.search = `?${params}`;
}

/** The agent filled in a tool call; the user confirms it, and the host binds execution to what they approved. */
function ConfirmDemo() {
  const [messages, setMessages] = useState<unknown[] | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [accepted, setAccepted] = useState<Accepted | null>(null);
  const [outcome, setOutcome] = useState<"approved" | "declined" | "ran" | "refused" | null>(null);
  const add = (entry: LogEntry) => setLog((current) => [entry, ...current]);

  useEffect(() => {
    api(`api/form?catalog=${CATALOG}`).then((body) => setMessages(body.messages));
  }, []);

  const onAction = useCallback(async (action: { name: string; context: Record<string, unknown> }) => {
    if (action.name !== "accept") {
      add({ title: `User chose ${action.name}`, body: action.context ?? {}, tone: "gray", direction: "in" });
      setOutcome("declined");
      return;
    }
    add({ title: "accept event from the renderer", body: action.context, tone: "blue", direction: "in" });
    const result = await api(`api/accept?catalog=${CATALOG}`, { payload: action.context.payload });
    if (result.action === "accept") {
      setAccepted(result);
      setOutcome("approved");
    }
    add({
      title: result.action === "accept" ? "Host validated, token minted" : "Host refused: invalid",
      body: result,
      tone: result.action === "accept" ? "green" : "red",
      direction: "local",
    });
    // This host accepts guesses approved unchanged, and says so; another host could refuse them or ask again.
    if (result.action === "accept" && result.unreviewed.length > 0) {
      add({
        title: `Approved ${result.unreviewed.length} value(s) to check without changing them`,
        body: { unreviewed: result.unreviewed },
        tone: "orange",
        direction: "local",
      });
    }
  }, []);

  const execute = async (payload: Record<string, unknown>, title: string) => {
    if (accepted === null) return;
    add({
      title,
      body: { tool: "claims.create_fnol", payload, token: accepted.token },
      tone: "blue",
      direction: "out",
    });
    const result = await api("api/execute", { payload, token: accepted.token });
    setOutcome(result.ok ? "ran" : "refused");
    add({
      title: result.ok ? "Tool ran" : "Host refused the call",
      body: result,
      tone: result.ok ? "green" : "red",
      direction: "in",
    });
  };

  const steps: Step[] = [
    { label: "Agent proposes the call", detail: "claims.create_fnol, with what it gathered", state: "done" },
    {
      label: "User reviews the form",
      detail: outcome === "declined" ? "Declined: nothing runs" : "Generated from the tool's JSON Schema",
      state: outcome === null ? "current" : outcome === "declined" ? "failed" : "done",
    },
    {
      label: "Host re-validates and mints a token",
      detail:
        accepted && accepted.unreviewed.length > 0
          ? `Token minted; ${accepted.unreviewed.length} value(s) to check came back unchanged`
          : "HMAC over the action and the exact payload",
      state: accepted ? "done" : "waiting",
    },
    {
      label: "Tool runs with that payload only",
      detail:
        outcome === "refused"
          ? "Refused: the payload changed after approval"
          : outcome === "ran"
            ? "Ran with the approved payload"
            : "Any other payload is refused",
      state: outcome === "ran" ? "done" : outcome === "refused" ? "failed" : accepted ? "current" : "waiting",
    },
  ];

  return (
    <Grid templateColumns={{ base: "1fr", lg: "minmax(0,3fr) minmax(0,5fr) minmax(0,4fr)" }} gap="5" alignItems="start">
      <Stack gap="5">
        <Panel label="Conversation">
          <Stack gap="2.5">
            <Bubble from="user">
              Someone backed into me at the grocery store lot on Tuesday. My bumper's wrecked, nobody got hurt.
            </Bubble>
            <Bubble from="assistant">
              Sorry to hear it. I've filled in a claim from what you told me. Please check it before I file it.
            </Bubble>
          </Stack>
        </Panel>
        <Panel label="Agent's tool call">
          <Code display="block" whiteSpace="pre-wrap" fontSize="xs" p="3" rounded="md">
            {`claims.create_fnol({
  policyNumber: "AU-12345678",  // on file
  lossDate: "2026-12-01",       // "Tuesday"
  lossType: "collision",        // "backed into me"
  description: "Someone backed into me…",
  injuries: false
})`}
          </Code>
        </Panel>
      </Stack>
      <Panel
        label="The form"
        aside={
          <Text textStyle="xs" color="fg.muted">
            {KIT_LABEL}
          </Text>
        }
      >
        {messages ? (
          <Suspense fallback={<Text color="fg.muted">Loading {KIT_LABEL}…</Text>}>
            <Kit messages={messages} onAction={onAction} />
          </Suspense>
        ) : (
          <Text color="fg.muted">Rendering…</Text>
        )}
      </Panel>
      <Stack gap="5">
        <Panel label="Host">
          <Steps steps={steps} />
          <Flex gap="2" wrap="wrap" mt="5">
            <Button
              size="sm"
              disabled={!accepted}
              onClick={() => accepted && execute(accepted.content, "Agent calls the tool, approved payload")}
            >
              Run approved call
            </Button>
            <Button
              size="sm"
              variant="outline"
              colorPalette="red"
              disabled={!accepted}
              onClick={() =>
                accepted &&
                execute({ ...accepted.content, lossDate: "2026-11-15" }, "Agent calls the tool, date changed")
              }
            >
              Agent changes the date
            </Button>
          </Flex>
        </Panel>
        <Panel label="Wire">
          <WireLog entries={log} empty="Submit the form to see what the renderer sends and what the host answers." />
        </Panel>
      </Stack>
    </Grid>
  );
}

function App() {
  return (
    <A2uiChakraProvider accent="teal">
      <MarkdownContext.Provider value={renderMarkdown}>
        <Box minH="100vh" bg="bg.subtle">
          <Box bg="bg.panel" borderBottomWidth="1px">
            <Container maxW="7xl" py="4">
              <Flex justify="space-between" align="center" gap="4" wrap="wrap">
                <Box>
                  <Heading size="lg" letterSpacing="tight">
                    a2ui-schema-form
                  </Heading>
                  <Text color="fg.muted" textStyle="sm">
                    JSON Schema in, an A2UI form out, and every answer checked on the way back.
                  </Text>
                </Box>
                <Link
                  href="https://github.com/jwcarman/a2ui-schema-form"
                  target="_blank"
                  rel="noreferrer"
                  textStyle="sm"
                  colorPalette="teal"
                >
                  GitHub
                </Link>
              </Flex>
            </Container>
          </Box>
          <Container maxW="7xl" py="6">
            <Grid templateColumns={{ base: "1fr", md: "1fr 1fr" }} gap="4" mb="4">
              {(Object.keys(DEMOS) as DemoName[]).map((name) => (
                <Box
                  key={name}
                  as="button"
                  textAlign="left"
                  p="4"
                  rounded="xl"
                  borderWidth={name === DEMO ? "2px" : "1px"}
                  borderColor={name === DEMO ? "teal.solid" : "border"}
                  bg="bg.panel"
                  shadow={name === DEMO ? "sm" : "xs"}
                  onClick={() => go({ demo: name })}
                >
                  <Text fontWeight="semibold">{DEMOS[name].title}</Text>
                  <Text color="fg.muted" textStyle="sm">
                    {DEMOS[name].blurb}
                  </Text>
                </Box>
              ))}
            </Grid>
            <Flex gap="2" align="center" wrap="wrap" mb="6">
              <Text textStyle="sm" color="fg.muted" mr="1">
                Rendered by
              </Text>
              {(Object.keys(KITS) as KitName[]).map((name) => (
                <Button
                  key={name}
                  size="xs"
                  rounded="full"
                  variant={name === KIT ? "solid" : "outline"}
                  onClick={() => go({ kit: name })}
                >
                  {KITS[name].label}
                  <Text as="span" opacity="0.7" fontWeight="normal">
                    · {KITS[name].note}
                  </Text>
                </Button>
              ))}
            </Flex>
            <SectionTitle title={DEMOS[DEMO].title}>
              {DEMO === "confirm"
                ? "Check the agent's guesses (flagged under each field), fill the gaps, then submit. Then try to run the call with a changed date."
                : "Pick a server and call a tool. When it answers input_required, the form below is its requested schema."}
            </SectionTitle>
            {DEMO === "confirm" ? <ConfirmDemo /> : <McpDemo Kit={Kit} catalog={CATALOG} kitLabel={KIT_LABEL} />}
          </Container>
        </Box>
      </MarkdownContext.Provider>
    </A2uiChakraProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
