// fitsA2uiRegex never lets through a pattern @a2ui/web_core's regex subset refuses (that would break the form).
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { fitsA2uiRegex } from "../../src/bindings/a2uiRegex";
import { analyzeRegex } from "../../node_modules/@a2ui/web_core/src/common/regex_subset.js";

const atom = fc.constantFrom(
  "a",
  "Z",
  "0",
  "-",
  ".",
  "\\d",
  "\\-",
  "\\a",
  "\\w",
  "\\s",
  "\\S",
  "\\.",
  "[a-z]",
  "[A-Z0-9]",
  "[^@]",
  "(a)",
  "(?:ab)",
  "(a|b)",
  "\\1",
  "\\p{L}",
  "(?<=a)",
  "(?=a)",
  "[",
  "]",
);
const randomClass = fc
  .string({
    unit: fc.constantFrom("a", "z", "0", "9", "-", "^", "\\", "d", ".", "{", "}", "]", "@", " "),
    maxLength: 5,
  })
  .map((body) => `[${body}]`);
const anyAtom = fc.oneof(atom, randomClass);
const quantifier = fc.constantFrom("", "", "", "*", "+", "?", "{3}", "{2,}", "{1,4}", "{2,2}", "*?");
const pattern = fc
  .tuple(fc.boolean(), fc.array(fc.tuple(anyAtom, quantifier), { maxLength: 6 }), fc.boolean())
  .map(([start, parts, end]) => `${start ? "^" : ""}${parts.map(([a, q]) => a + q).join("")}${end ? "$" : ""}`);

describe("fitsA2uiRegex", () => {
  it("accepts only patterns A2UI's regex subset accepts", () => {
    fc.assert(
      fc.property(pattern, (p) => {
        if (fitsA2uiRegex(p)) expect(analyzeRegex(p), p).toMatchObject({ ok: true });
      }),
      { numRuns: 20000 },
    );
  });

  it("accepts the everyday patterns", () => {
    for (const p of ["^[A-Z]{3}-[0-9]{4}$", "^POL-[0-9]{6}$", "^\\d+$", "^\\S+$", "^[a-z0-9._%+-]+$"])
      expect(fitsA2uiRegex(p), p).toBe(true);
  });

  it("leaves the rest to the host", () => {
    for (const p of ["^[a-z]+(-[a-z]+)*$", "(a|b)", "\\d+\\d+", "a{300}".repeat(100), "(?<=x)y", "\\p{L}"])
      expect(fitsA2uiRegex(p), p).toBe(false);
  });
});
