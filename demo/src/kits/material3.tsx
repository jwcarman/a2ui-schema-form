// Material 3 Expressive (community, github.com/Language-Lit): the whole v1.0 basic catalog in Material components.
import "@language-lit/material3-expressive/styles.css";
import "@language-lit/material3-expressive-a2ui/styles.css";
import { useEffect, useRef } from "react";
import { Material3Provider } from "@language-lit/material3-expressive";
import { A2uiSurface, useA2ui } from "@language-lit/material3-expressive-a2ui";
import type { KitProps } from "./types";

export default function Material3Kit({ messages, onAction }: KitProps) {
  const a2ui = useA2ui({ onAction: onAction as never });
  // useA2ui's functions are stable but the object it returns isn't, so keep it out of the effect's dependencies.
  const latest = useRef(a2ui);
  latest.current = a2ui;
  useEffect(() => {
    latest.current.clear();
    latest.current.processMessages(messages as never);
  }, [messages]);
  return (
    // The demo page is light; left on "system", Material follows a dark OS and its text fades into the white page.
    <Material3Provider colorMode="light">
      {a2ui.surfaces.map((surface) => (
        <A2uiSurface key={surface.id} surface={surface} />
      ))}
    </Material3Provider>
  );
}
