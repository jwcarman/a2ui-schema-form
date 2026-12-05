// A schema's `pattern` comes from whoever wrote the tool or the elicitation request, and the host runs it on what the
// user typed. JavaScript's own engine backtracks: `^(a+)+$` against 30 characters can hang the host. RE2 (here its
// pure-JavaScript port) matches in linear time for every pattern, at the price of lookaround and backreferences.
// Linear in the input times the pattern's compiled size, though: so both are capped.
import { RE2JS } from "re2js";

/** Longer patterns are refused before compiling: compiling costs time too. */
export const MAX_PATTERN_LENGTH = 1000;
/**
 * RE2 instructions. `^[\p{L} '-]{1,100}$` is about 200 and `^.{0,1000}$` about 2,000; 40,000 made one match take
 * seconds. At 3,000 the slowest pattern found takes about 100 ms on the longest input the host matches.
 */
export const MAX_PROGRAM_SIZE = 3000;
/** Longer text fails the pattern instead of being matched: the time is linear, but not free. */
export const MAX_MATCHED_LENGTH = 100_000;

/** Ajv's `code.regExp`: a constructor of things with `test`, and the code that names it in standalone output. */
type RegExpEngine = ((pattern: string, u: string) => { test: (s: string) => boolean }) & { code: string };

/** The linear-time engine Ajv runs every `pattern` with on the host. Throws on a pattern isHostPattern refuses. */
export const re2: RegExpEngine = Object.assign(
  (pattern: string) => {
    const compiled = compile(pattern);
    return {
      test: (s: string) => s.length <= MAX_MATCHED_LENGTH && compiled.test(s),
      // Ajv keys its cache of compiled patterns by this: "[object Object]" would make every pattern the first one.
      toString: () => compiled.toString(),
    };
  },
  { code: "re2js" },
);

/**
 * True when the host can run `pattern`: RE2 compiles it within the size caps, and so does JavaScript in Unicode
 * mode (the client's engine, and most tools'). So no lookaround, no backreferences.
 */
export function isHostPattern(pattern: unknown): boolean {
  if (typeof pattern !== "string") return false;
  try {
    new RegExp(pattern, "u");
    compile(pattern);
    return true;
  } catch {
    return false;
  }
}

function compile(pattern: string): RE2JS {
  if (pattern.length > MAX_PATTERN_LENGTH)
    throw new RangeError(`A pattern may be ${MAX_PATTERN_LENGTH} characters at most.`);
  const compiled = RE2JS.compile(RE2JS.translateRegExp(pattern));
  if (compiled.programSize() > MAX_PROGRAM_SIZE)
    throw new RangeError(`Pattern compiles to more than ${MAX_PROGRAM_SIZE} instructions.`);
  return compiled;
}
