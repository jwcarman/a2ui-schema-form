// A schema's `pattern` comes from whoever wrote the tool or the elicitation request, and the host runs it on what the
// user typed. JavaScript's own engine backtracks: `^(a+)+$` against 30 characters can hang the host. RE2 (here its
// pure-JavaScript port) matches in linear time for every pattern, at the price of lookaround and backreferences.
import { RE2JS } from "re2js";

/** Ajv's `code.regExp`: a constructor of things with `test`, and the code that names it in standalone output. */
type RegExpEngine = ((pattern: string, u: string) => { test: (s: string) => boolean }) & { code: string };

/** The linear-time engine Ajv runs every `pattern` with on the host. */
export const re2: RegExpEngine = Object.assign((pattern: string) => RE2JS.compile(RE2JS.translateRegExp(pattern)), {
  code: "re2js",
});

/**
 * True when the host can run `pattern`: RE2 compiles it, and so does JavaScript in Unicode mode (the client's engine,
 * and most tools'). So no lookaround, no backreferences.
 */
export function isHostPattern(pattern: unknown): boolean {
  if (typeof pattern !== "string") return false;
  try {
    new RegExp(pattern, "u");
    re2(pattern, "u");
    return true;
  } catch {
    return false;
  }
}
