import { StrictMode, useCallback, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { A2uiSurface, MarkdownContext, type ReactCatalogComponent } from "@a2ui/react";
import { renderMarkdown } from "@a2ui/markdown-it";
import { MessageProcessor, type ProcessableMessagePayload } from "@a2ui/web_core/v1_0";
import { A2uiChakraProvider, createBasicCatalog, createChakraCatalog } from "@jwcarman/a2ui-chakra";
import { demoCatalog } from "./catalog";
import { Badge, Box, Button, Code, Container, Flex, Heading, Stack, Text } from "@chakra-ui/react";

type Log = { title: string; body: unknown; tone: "gray" | "green" | "red" | "blue" };
type Accepted = { action: "accept"; content: Record<string, unknown>; changed: string[]; token: string };

async function post(url: string, body: unknown) {
  const res = await fetch(url, { method: "POST", body: JSON.stringify(body) });
  return res.json();
}

const CATALOG = new URLSearchParams(window.location.search).get("catalog") === "basic" ? "basic" : "chakra";

function App() {
  const [messages, setMessages] = useState<unknown[] | null>(null);
  const [log, setLog] = useState<Log[]>([]);
  const [accepted, setAccepted] = useState<Accepted | null>(null);
  const add = (entry: Log) => setLog((current) => [entry, ...current]);

  useEffect(() => {
    fetch(`/api/form?catalog=${CATALOG}`).then((r) => r.json()).then((body) => setMessages(body.messages));
  }, []);

  const onAction = useCallback(async (action: { name: string; context: Record<string, unknown> }) => {
    if (action.name !== "accept") {
      add({ title: `User chose ${action.name}`, body: action.context, tone: "gray" });
      return;
    }
    add({ title: "Renderer sent accept", body: action.context, tone: "blue" });
    const result = await post(`/api/accept?catalog=${CATALOG}`, { payload: action.context.payload });
    if (result.action === "accept") setAccepted(result);
    add({ title: result.action === "accept" ? "Host validated and minted a token" : "Host refused: invalid", body: result, tone: result.action === "accept" ? "green" : "red" });
  }, []);

  const processor = useMemo(() => {
    if (messages === null) return null;
    const p = new MessageProcessor<ReactCatalogComponent>([createChakraCatalog(demoCatalog), createBasicCatalog()], onAction as never);
    p.processMessages(messages as ProcessableMessagePayload);
    return p;
  }, [messages, onAction]);

  const execute = async (payload: Record<string, unknown>, title: string) => {
    if (accepted === null) return;
    const result = await post("/api/execute", { payload, token: accepted.token });
    add({ title, body: result, tone: result.ok ? "green" : "red" });
  };

  return (
    <A2uiChakraProvider accent="teal">
      <MarkdownContext.Provider value={renderMarkdown}>
        <Container maxW="6xl" py="6">
          <Heading size="xl" mb="1">Schema-driven confirmation</Heading>
          <Text color="fg.muted" mb="6">The form is generated from the tool's JSON Schema by a2ui-schema-form and rendered by a2ui-chakra ({CATALOG === "chakra" ? "Chakra catalog" : "basic catalog"}).{" "}
            <a href={CATALOG === "chakra" ? "?catalog=basic" : "?"} style={{ textDecoration: "underline" }}>Switch to the {CATALOG === "chakra" ? "basic" : "Chakra"} catalog</a></Text>
          <Flex gap="8" direction={{ base: "column", md: "row" }} align="start">
            <Box flex="1" minW="0" borderWidth="1px" rounded="lg" p="5">
              {processor && Array.from(processor.model.surfacesMap.values()).map((s) => <A2uiSurface key={s.id} surface={s} />)}
            </Box>
            <Stack flex="1" minW="0" gap="3">
              <Heading size="md">Agent and host</Heading>
              <Flex gap="2" wrap="wrap">
                <Button size="sm" disabled={!accepted} onClick={() => accepted && execute(accepted.content, "Agent called the tool with the approved payload")}>
                  Agent submits approved payload
                </Button>
                <Button size="sm" variant="outline" colorPalette="red" disabled={!accepted} onClick={() => accepted && execute({ ...accepted.content, lossDate: "2026-11-15" }, "Agent tried a different date")}>
                  Agent tries a different date
                </Button>
              </Flex>
              {log.map((entry, index) => (
                <Box key={log.length - index} borderWidth="1px" rounded="md" p="3">
                  <Badge colorPalette={entry.tone} mb="2">{entry.title}</Badge>
                  <Code display="block" whiteSpace="pre-wrap" fontSize="xs" p="2">{JSON.stringify(entry.body, null, 2)}</Code>
                </Box>
              ))}
            </Stack>
          </Flex>
        </Container>
      </MarkdownContext.Provider>
    </A2uiChakraProvider>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
