// The reference renderer: @a2ui/react with web_core's own v1.0 basic catalog (W3C custom elements).
import { useMemo } from "react";
import { A2uiSurface } from "@a2ui/react";
import { MessageProcessor, type ProcessableMessagePayload } from "@a2ui/web_core/v1_0";
import { basicCatalog } from "@a2ui/web_core/catalogs/basic/v1";
import type { KitProps } from "./types";

export default function A2uiKit({ messages, onAction }: KitProps) {
  const processor = useMemo(() => {
    const p = new MessageProcessor([basicCatalog] as never, onAction as never);
    p.processMessages(messages as ProcessableMessagePayload);
    return p;
  }, [messages, onAction]);
  return (
    <div className="a2ui-container">
      {Array.from(processor.model.surfacesMap.values()).map((s) => (
        <A2uiSurface key={s.id} surface={s as never} />
      ))}
    </div>
  );
}
