// A2UI v1.0's `regex` function takes only a portable subset of ECMAScript patterns and rejects any that could backtrack
// badly (nested or overlapping quantifiers). A renderer throws on a pattern outside it, which would break the form,
// so a binding sends a schema's `pattern` to the client only when it is surely inside; the host's Ajv check covers
// the rest.

const MAX_PATTERN_CODE_POINTS = 256;

/**
 * True when `pattern` is surely inside A2UI's regex subset. Deliberately narrow: no groups, alternation,
 * lookaround, backreferences or `\p{…}`, and at most one quantifier whose count varies (`*`, `+`, `?`, `{m,n}`),
 * so nothing can nest or overlap. A pattern this refuses may still be valid A2UI; it is only left to the host.
 */
export function fitsA2uiRegex(pattern: string): boolean {
  if (Array.from(pattern).length > MAX_PATTERN_CODE_POINTS || !compiles(pattern)) return false;
  let variable = 0;
  let i = 0;
  while (i < pattern.length) {
    const token = readToken(pattern, i);
    if (token === undefined) return false;
    if (token.variable) variable++;
    if (variable > 1) return false;
    i = token.next;
  }
  return true;
}

/** `*`, `a{2,1}` or `a*{2}` read as tokens but aren't patterns at all: a renderer would throw on them. */
function compiles(pattern: string): boolean {
  try {
    new RegExp(pattern, "u");
    return true;
  } catch {
    return false;
  }
}

/** One piece of a pattern: where the next one starts, and whether it is a quantifier whose count varies. */
interface Token {
  next: number;
  variable: boolean;
}

/** Unicode mode allows only these escapes (class shorthands, word boundaries, control characters, syntax). */
const ESCAPES = /[dDwWsSbBntrfv.\\/^$*+?()[\]{}|]/;
/** Groups and alternation, and a `]` or `}` with nothing open. */
const REFUSED = new Set(["(", ")", "|", "]", "}"]);

/** The token at `i`, or undefined when it isn't plainly safe. */
function readToken(pattern: string, i: number): Token | undefined {
  const c = pattern.charAt(i);
  if (c === "\\") return ESCAPES.test(pattern[i + 1] ?? "") ? { next: i + 2, variable: false } : undefined;
  if (c === "[") {
    const end = classEnd(pattern, i);
    return end < 0 ? undefined : { next: end + 1, variable: false };
  }
  if (c === "{") return braceQuantifier(pattern, i);
  if (REFUSED.has(c)) return undefined;
  return { next: i + 1, variable: c === "*" || c === "+" || c === "?" };
}

/** `{n}`, `{n,}` or `{n,m}` at `i`; it varies unless it is `{n}` or `{n,n}`. */
function braceQuantifier(pattern: string, i: number): Token | undefined {
  const quantifier = /^\{(\d+)(,(\d*))?\}/.exec(pattern.slice(i));
  if (quantifier === null) return undefined;
  return { next: i + quantifier[0].length, variable: quantifier[2] !== undefined && quantifier[3] !== quantifier[1] };
}

/**
 * The index of the `]` closing the class that opens at `start`, or -1 when the class isn't plainly safe: only
 * letters, digits, `._%+@` and space, escapes like `\d` or `\.`, a leading `^`, and ranges that run forwards.
 */
function classEnd(pattern: string, start: number): number {
  let i = start + 1;
  if (pattern[i] === "^") i++;
  const first = i;
  let previous: string | undefined;
  while (i < pattern.length) {
    if (pattern[i] === "]") return i === first ? -1 : i;
    const item = classItem(pattern, i, first, previous);
    if (item === undefined) return -1;
    i = item.next;
    previous = item.previous;
  }
  return -1;
}

/** Escapes allowed inside a class. */
const CLASS_ESCAPES = /[dDwWsS.\-\\\][^$*+?(){}|/]/;
const ALPHANUMERIC = /[A-Za-z0-9]/;

/**
 * One item of a class at `i`: where the next starts, and the character a following `-` would range from. Undefined
 * when the item isn't plainly safe.
 */
function classItem(
  pattern: string,
  i: number,
  first: number,
  previous: string | undefined,
): { next: number; previous: string | undefined } | undefined {
  const c = pattern.charAt(i);
  if (c === "\\") return CLASS_ESCAPES.test(pattern[i + 1] ?? "") ? { next: i + 2, previous: undefined } : undefined;
  if (c === "-" && i !== first && pattern[i + 1] !== "]") {
    // Inside a class, `-` is a range: allowed only between two letters or digits, in order.
    const to = pattern[i + 1] ?? "";
    const forwards = previous !== undefined && ALPHANUMERIC.test(to) && to >= previous;
    return forwards ? { next: i + 2, previous: undefined } : undefined;
  }
  if (/[A-Za-z0-9._%+@ -]/.test(c)) return { next: i + 1, previous: ALPHANUMERIC.test(c) ? c : undefined };
  return undefined;
}
