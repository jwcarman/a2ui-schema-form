// MCP elicitation: the demo acts as an MCP client. It calls a server's tool; when the server answers input_required,
// each form-mode elicitation is rendered by a2ui-schema-form in the chosen kit, and the answers go back on the retry.
import { Suspense, useCallback, useEffect, useState, type ComponentType } from "react";
import { Box, Button, Flex, Grid, Link, Stack, Text } from "@chakra-ui/react";
import type { KitProps } from "./kits/types";
import { Panel, WireLog, type LogEntry } from "./ui";
import { api } from "./api";

type Tool = { name: string; description: string; arguments: Record<string, unknown> };
type Server = { id: string; label: string; description: string; tools: Tool[] };

type Request =
  | { key: string; kind: "form"; id: string; message: string; messages: unknown[] }
  | { key: string; kind: "url"; message: string; url: string }
  | { key: string; kind: "unsupported"; method: string };
type Round = { tool: Tool; requestState?: string; requests: Request[]; responses: Record<string, unknown> };

/** Drops `_meta` (server info and icons) so the log shows the protocol, not the branding. */
function wire(value: Record<string, unknown>) {
  const { _meta, ...rest } = value;
  return rest;
}

export function McpDemo({
  Kit,
  catalog,
  kitLabel,
}: {
  Kit: ComponentType<KitProps>;
  catalog: string;
  kitLabel: string;
}) {
  const [servers, setServers] = useState<Server[]>([]);
  const [round, setRound] = useState<Round | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const add = (entry: LogEntry) => setLog((current) => [entry, ...current]);
  const [serverId, setServerId] = useState<string | null>(null);
  const server = servers.find((candidate) => candidate.id === serverId) ?? servers[0];

  useEffect(() => {
    api("api/mcp/servers").then(setServers);
  }, []);

  const call = useCallback(
    async (tool: Tool, retry?: { inputResponses: Record<string, unknown>; requestState?: string }) => {
      if (server === undefined) return;
      add({
        title: retry ? `→ tools/call ${tool.name} (retry)` : `→ tools/call ${tool.name}`,
        body: { arguments: tool.arguments, ...retry },
        tone: "blue",
        direction: "out",
      });
      const result = await api(`api/mcp/call?catalog=${catalog}`, {
        server: server.id,
        tool: tool.name,
        arguments: tool.arguments,
        ...retry,
      });
      if (result.kind === "error") {
        add({ title: "Error", body: result.message, tone: "red", direction: "in" });
        setRound(null);
      } else if (result.kind === "complete") {
        add({ title: "result", body: wire(result.result), tone: "green", direction: "in" });
        setRound(null);
      } else {
        add({ title: "input_required", body: wire(result.raw), tone: "purple", direction: "in" });
        setRound({ tool, requestState: result.requestState, requests: result.requests, responses: {} });
      }
    },
    [server, catalog],
  );

  const answer = useCallback(
    (key: string, response: unknown) => {
      if (round === null) return;
      const responses = { ...round.responses, [key]: response };
      if (round.requests.every((request) => request.key in responses)) {
        void call(round.tool, {
          inputResponses: responses,
          ...(round.requestState ? { requestState: round.requestState } : {}),
        });
      } else {
        setRound({ ...round, responses });
      }
    },
    [round, call],
  );

  const current = round?.requests.find((request) => !(request.key in round.responses));

  const onAction = useCallback(
    async (action: { name: string; context: Record<string, unknown> }) => {
      if (current?.kind !== "form") return;
      const result = await api("api/mcp/answer", { id: current.id, event: action });
      if (result.action === "invalid") {
        add({ title: "Client refused: invalid, nothing sent", body: result.errors, tone: "red", direction: "local" });
        return;
      }
      add({
        title: `User answered "${current.key}": ${result.action}`,
        body: result,
        tone: "gray",
        direction: "local",
      });
      answer(current.key, result);
    },
    [current, answer],
  );

  return (
    <Grid templateColumns={{ base: "1fr", lg: "minmax(0,3fr) minmax(0,5fr) minmax(0,4fr)" }} gap="5" alignItems="start">
      <Panel label="MCP servers">
        <Stack gap="3">
          {servers.map((candidate) => {
            const selected = candidate.id === server?.id;
            return (
              <Box
                key={candidate.id}
                borderWidth={selected ? "2px" : "1px"}
                borderColor={selected ? "teal.solid" : "border"}
                rounded="lg"
                p="3"
                opacity={round !== null && !selected ? 0.5 : 1}
              >
                <Box
                  as="button"
                  textAlign="left"
                  w="full"
                  disabled={round !== null}
                  onClick={() => setServerId(candidate.id)}
                >
                  <Text fontWeight="semibold" textStyle="sm">
                    {candidate.label}
                  </Text>
                  <Text color="fg.muted" textStyle="xs" mb={selected ? "3" : "0"}>
                    {candidate.description}
                  </Text>
                </Box>
                {selected && (
                  <Stack gap="2">
                    {candidate.tools.map((tool) => (
                      <Button
                        key={tool.name}
                        size="sm"
                        variant="outline"
                        justifyContent="start"
                        h="auto"
                        py="2"
                        whiteSpace="normal"
                        textAlign="left"
                        disabled={round !== null}
                        onClick={() => call(tool)}
                      >
                        <Box>
                          <Text fontFamily="mono" textStyle="xs" fontWeight="semibold">
                            {tool.name}
                          </Text>
                          <Text textStyle="xs" color="fg.muted" fontWeight="normal">
                            {tool.description}
                          </Text>
                        </Box>
                      </Button>
                    ))}
                  </Stack>
                )}
              </Box>
            );
          })}
          {import.meta.env.VITE_HOST_IN_PAGE === "true" && (
            <Text color="fg.muted" textStyle="xs">
              Claims Desk runs in this page. The MCP reference server needs Node: run the demo locally to try it too.
            </Text>
          )}
        </Stack>
      </Panel>
      <Panel
        label="Client"
        aside={
          round !== null ? (
            <Button size="xs" variant="ghost" onClick={() => setRound(null)}>
              Abandon call
            </Button>
          ) : (
            <Text textStyle="xs" color="fg.muted">
              {kitLabel}
            </Text>
          )
        }
      >
        {current === undefined && (
          <Box textAlign="center" py="12" px="6" borderWidth="1px" borderStyle="dashed" rounded="lg">
            <Text fontWeight="medium">No input requested</Text>
            <Text color="fg.muted" textStyle="sm">
              Call a tool. When the server answers input_required, its requested schema is rendered here.
            </Text>
          </Box>
        )}
        {current?.kind === "form" && (
          <Suspense fallback={<Text color="fg.muted">Loading {kitLabel}…</Text>}>
            <Kit key={current.id} messages={current.messages} onAction={onAction} />
          </Suspense>
        )}
        {current?.kind === "url" && (
          <Stack gap="3">
            <Text fontWeight="semibold">{server?.label} wants you to open a link</Text>
            <Text>{current.message}</Text>
            <Link href={current.url} target="_blank" rel="noreferrer" colorPalette="teal" textStyle="sm">
              {current.url}
            </Link>
            <Text color="fg.muted" textStyle="sm">
              URL mode isn't a form: the user opens the link, and the client only reports whether they agreed to go.
            </Text>
            <Flex gap="2" justify="end">
              <Button size="sm" variant="ghost" onClick={() => answer(current.key, { action: "cancel" })}>
                Cancel
              </Button>
              <Button size="sm" variant="outline" onClick={() => answer(current.key, { action: "decline" })}>
                Decline
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  window.open(current.url, "_blank", "noreferrer");
                  answer(current.key, { action: "accept" });
                }}
              >
                Open and continue
              </Button>
            </Flex>
          </Stack>
        )}
        {current?.kind === "unsupported" && (
          <Stack gap="3">
            <Text>The server asked for {current.method}, which this demo client doesn't handle.</Text>
            <Button size="sm" alignSelf="start" onClick={() => setRound(null)}>
              Abandon
            </Button>
          </Stack>
        )}
      </Panel>
      <Panel label="Wire">
        <WireLog entries={log} empty="Each tools/call, input_required, answer and retry shows here." />
      </Panel>
    </Grid>
  );
}
