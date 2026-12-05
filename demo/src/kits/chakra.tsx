// a2ui-chakra: the Chakra catalog (chakraBinding) or the basic catalog through its adapters (basicBinding).
import { useMemo } from "react";
import { A2uiSurface, type ReactCatalogComponent } from "@a2ui/react";
import { MessageProcessor, type ProcessableMessagePayload } from "@a2ui/web_core/v1_0";
import { createBasicCatalog, createChakraCatalog } from "@jwcarman/a2ui-chakra";
import { demoCatalog } from "../catalog";
import type { KitProps } from "./types";

export default function ChakraKit({ messages, onAction }: KitProps) {
  const processor = useMemo(() => {
    const p = new MessageProcessor<ReactCatalogComponent>(
      [createChakraCatalog(demoCatalog), createBasicCatalog()],
      onAction as never,
    );
    p.processMessages(messages as ProcessableMessagePayload);
    return p;
  }, [messages, onAction]);
  return (
    <>
      {Array.from(processor.model.surfacesMap.values()).map((s) => (
        <A2uiSurface key={s.id} surface={s} />
      ))}
    </>
  );
}
