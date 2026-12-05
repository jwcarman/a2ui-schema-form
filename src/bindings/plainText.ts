// The basic catalog's Text renders Markdown. Text that comes from a schema, a server or an agent (a title, the
// summary, labels, notes, values) goes in as plain text: a server's message must not become a link, an image,
// emphasis or a heading the user takes for the host's own.

/**
 * Joins the text into one line, then backslash-escapes the Markdown that could change what the user sees.
 *
 * One line, because every Markdown block (a heading, a setext `===` underline, a list, a quote, a code block, a
 * table) starts a line, and a blank line would break out of a binding's `**…**` or `## …`. Markdown shows a single
 * line break as a space anyway; only paragraph breaks are lost. Each line is trimmed, so no indentation makes code.
 *
 * Escaped: links and images (`[`, `]`), emphasis, code and strikethrough (`*`, `_`, `` ` ``, `~`), HTML (`<`, `>`),
 * backslashes, and a leading `#`, `-`, `+` or `1.` (a heading or a list). Other punctuation is left alone because
 * some renderers show escapes literally instead of removing them. Material 3 Expressive's own parser is one, and it
 * reads `[text](url)` even when the brackets are escaped, so `](` also gets its `(` escaped: no renderer then sees a
 * link.
 */
export function plainText(text: string): string {
  // split and trim take linear time; a regex over runs of blank lines could backtrack.
  const line = text
    .split(/\r\n|\r|\n/)
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .join(" ");
  return line
    .replace(/[\\`*_~[\]<>]/g, String.raw`\$&`)
    .replaceAll("](", String.raw`]\(`)
    .replace(/^[#+-]/, String.raw`\$&`)
    .replace(/^(\d+)([.)])/, String.raw`$1\$2`);
}
