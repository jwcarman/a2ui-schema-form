// The demo's own chrome: panels, the conversation, the host's steps and the wire log. Only the forms inside come
// from a2ui-schema-form; everything here is ordinary Chakra.
import type { ReactNode } from "react";
import { Badge, Box, Code, Flex, Heading, Stack, Text } from "@chakra-ui/react";

export type Tone = "gray" | "green" | "red" | "blue" | "purple" | "orange";
export type LogEntry = { title: string; body: unknown; tone: Tone; direction?: "out" | "in" | "local" };

/** A white card on the page's grey, with a small caps label. */
export function Panel({ label, aside, children }: { label: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <Box bg="bg.panel" borderWidth="1px" rounded="xl" shadow="xs" p="5" minW="0">
      <Flex justify="space-between" align="center" mb="4" gap="2">
        <Text textStyle="xs" fontWeight="semibold" letterSpacing="wider" textTransform="uppercase" color="fg.muted">
          {label}
        </Text>
        {aside}
      </Flex>
      {children}
    </Box>
  );
}

/** One line of a chat: the user on the right, the assistant on the left. */
export function Bubble({ from, children }: { from: "user" | "assistant"; children: ReactNode }) {
  const user = from === "user";
  return (
    <Flex justify={user ? "flex-end" : "flex-start"}>
      <Box
        maxW="90%"
        px="3.5"
        py="2.5"
        rounded="2xl"
        roundedBottomRight={user ? "sm" : "2xl"}
        roundedBottomLeft={user ? "2xl" : "sm"}
        bg={user ? "teal.solid" : "bg.muted"}
        color={user ? "teal.contrast" : "fg"}
        textStyle="sm"
      >
        {children}
      </Box>
    </Flex>
  );
}

export type Step = { label: string; detail: string; state: "done" | "current" | "waiting" | "failed" };

/** The host's view of the flow, one step per line. */
export function Steps({ steps }: { steps: Step[] }) {
  const mark = { done: "✓", current: "●", waiting: "○", failed: "✕" } as const;
  const color = { done: "green.fg", current: "teal.fg", waiting: "fg.subtle", failed: "red.fg" } as const;
  return (
    <Stack gap="3">
      {steps.map((step) => (
        <Flex key={step.label} gap="3" align="start">
          <Text color={color[step.state]} fontWeight="bold" w="4" textAlign="center" lineHeight="1.4">
            {mark[step.state]}
          </Text>
          <Box>
            <Text fontWeight="medium" color={step.state === "waiting" ? "fg.muted" : "fg"} textStyle="sm">
              {step.label}
            </Text>
            <Text color="fg.muted" textStyle="xs">
              {step.detail}
            </Text>
          </Box>
        </Flex>
      ))}
    </Stack>
  );
}

/** What went over the wire, newest first; each body opens on click. */
export function WireLog({ entries, empty }: { entries: LogEntry[]; empty: string }) {
  if (entries.length === 0)
    return (
      <Text color="fg.muted" textStyle="sm">
        {empty}
      </Text>
    );
  const arrow = { out: "→", in: "←", local: "·" } as const;
  return (
    <Stack gap="2">
      {entries.map((entry, index) => (
        <Box key={entries.length - index} as="details" borderWidth="1px" rounded="lg" bg="bg" open={index === 0}>
          <Flex as="summary" px="3" py="2" gap="2" align="center" cursor="pointer">
            <Text color="fg.subtle" fontFamily="mono" w="3">
              {arrow[entry.direction ?? "local"]}
            </Text>
            <Badge colorPalette={entry.tone} variant="subtle">
              {entry.title}
            </Badge>
          </Flex>
          <Code
            display="block"
            whiteSpace="pre-wrap"
            fontSize="xs"
            px="3"
            py="2"
            bg="bg.subtle"
            roundedBottom="lg"
            maxH="72"
            overflow="auto"
          >
            {JSON.stringify(entry.body, null, 2)}
          </Code>
        </Box>
      ))}
    </Stack>
  );
}

export function SectionTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <Box mb="4">
      <Heading size="lg">{title}</Heading>
      {children && (
        <Text color="fg.muted" textStyle="sm" mt="1">
          {children}
        </Text>
      )}
    </Box>
  );
}
