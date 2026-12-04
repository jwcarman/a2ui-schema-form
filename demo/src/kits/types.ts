export type Action = { name: string; context: Record<string, unknown> };
export type KitProps = { messages: unknown[]; onAction: (action: Action) => void };
