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
  if ([...pattern].length > MAX_PATTERN_CODE_POINTS) return false;
  let variable = 0;
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "\\") {
      const next = pattern[i + 1];
      // Unicode mode allows only these escapes (class shorthands, word boundaries, control characters, syntax).
      if (next === undefined || !/[dDwWsSbBntrfv.\\/^$*+?()[\]{}|]/.test(next)) return false;
      i++;
    } else if (c === "[") {
      const end = classEnd(pattern, i);
      if (end < 0) return false;
      i = end;
    } else if (c === "(" || c === ")" || c === "|" || c === "]" || c === "}") {
      return false;
    } else if (c === "*" || c === "+" || c === "?") {
      variable++;
    } else if (c === "{") {
      const quantifier = /^\{(\d+)(,(\d*))?\}/.exec(pattern.slice(i));
      if (quantifier === null) return false;
      if (quantifier[2] !== undefined && quantifier[3] !== quantifier[1]) variable++;
      i += quantifier[0].length - 1;
    }
    if (variable > 1) return false;
  }
  return true;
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
  for (; i < pattern.length; i++) {
    const c = pattern[i] as string;
    if (c === "]") return i === first ? -1 : i;
    if (c === "\\") {
      if (!/[dDwWsS.\-\\\]\[^$*+?(){}|/]/.test(pattern[i + 1] ?? "")) return -1;
      previous = undefined;
      i++;
    } else if (c === "-" && i !== first && pattern[i + 1] !== "]") {
      // Inside a class, `-` is a range: allowed only between two letters or digits, in order.
      const to = pattern[i + 1] ?? "";
      if (previous === undefined || !/[A-Za-z0-9]/.test(to) || to < previous) return -1;
      previous = undefined;
      i++;
    } else if (/[A-Za-z0-9._%+@ -]/.test(c)) {
      previous = /[A-Za-z0-9]/.test(c) ? c : undefined;
    } else {
      return -1;
    }
  }
  return -1;
}
