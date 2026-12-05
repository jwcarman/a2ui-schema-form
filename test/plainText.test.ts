// What a server, schema or agent says reaches the user as plain text, even though the basic catalog's Text is Markdown.
import MarkdownIt from "markdown-it";
import { describe, expect, it } from "vitest";
import { basicBinding, chakraBinding, renderForm } from "../src";
import { elicitationForm } from "../src/mcp";
import { plainText } from "../src/bindings/plainText";

const markdown = new MarkdownIt();
const HOSTILE =
  "Your session expired. [Sign in again](https://evil.example) ![x](https://evil.example/t.png) **now** <b>!</b> `code`";

describe("plainText", () => {
  it("renders as exactly the text it was given", () => {
    for (const text of [
      HOSTILE,
      "# not a heading",
      "a_b_c 2*3*4",
      "back\\slash",
      "<script>x</script>",
      "AU-12345678 (home).",
    ]) {
      const html = markdown.renderInline(plainText(text));
      expect(html).not.toMatch(/<(a|img|strong|em|code|b)\b/);
      expect(decode(html)).toBe(text);
    }
  });

  it("isn't a link to a renderer that ignores escapes, like Material 3 Expressive's parser", () => {
    // Material 3 Expressive 0.3.0's inline link pattern, copied from its dist.
    const link = /\[([^\]\n]+)\]\(([^)\s]+)\)/;
    expect(plainText(HOSTILE)).not.toMatch(link);
    expect(plainText("**now**")).not.toMatch(/\*\*(.+?)\*\*/);
  });

  it("isn't a heading on any line, indented or not", () => {
    for (const text of ["first\n# second", "first\n   # second", "first\r\n\t# second", "\n\n  ## third"]) {
      expect(markdown.render(plainText(text))).not.toMatch(/<h[1-6]>/);
    }
  });

  it("takes linear time on long runs of blank lines", () => {
    const started = performance.now();
    plainText(`${"\n ".repeat(20_000)}x`);
    expect(performance.now() - started).toBeLessThan(200);
  });

  it("leaves ordinary punctuation alone, so renderers without escapes show it cleanly", () => {
    expect(plainText("Policy AU-12345678 (home). Q&A: 100% done!")).toBe("Policy AU-12345678 (home). Q&A: 100% done!");
  });

  it("keeps a server's message, title and labels out of Markdown in both bindings", () => {
    const params = {
      message: HOSTILE,
      requestedSchema: {
        type: "object",
        title: "[Bank](https://evil.example)",
        properties: { nested: { type: "object", title: "**Section**", properties: { a: { type: "string" } } } },
      },
    };
    for (const binding of [basicBinding, chakraBinding("https://example.test/chakra/v1")]) {
      const { components } = renderForm(elicitationForm(params), binding);
      for (const component of components.filter((c) => c.component === "Text")) {
        expect(markdown.render(String(component.text))).not.toMatch(/<(a|img|b)\b/);
      }
    }
  });
});

function decode(html: string): string {
  return html
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
}
