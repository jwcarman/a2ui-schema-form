// The basic catalog's Text renders Markdown. Text that comes from a schema, a server or an agent (a title, the
// summary, labels, notes, values) goes in as plain text: a server's message must not become a link, an image or
// emphasis the user takes for the host's own.

/**
 * Backslash-escapes the Markdown that could change what the user sees: links and images (`[`, `]`), emphasis and
 * code (`*`, `_`, `` ` ``), HTML (`<`, `>`), a heading (a leading `#`), and backslashes. Other punctuation is left
 * alone because some renderers show escapes literally instead of removing them. Material 3 Expressive's own parser
 * is one, and it reads `[text](url)` even when the brackets are escaped, so `](` also gets its `(` escaped: no
 * renderer then sees a link.
 */
export function plainText(text: string): string {
  return text
    .replace(/[\\`*_[\]<>]/g, "\\$&")
    .replace(/\]\(/g, "]\\(")
    .replace(/^(\s*)#/gm, "$1\\#");
}
