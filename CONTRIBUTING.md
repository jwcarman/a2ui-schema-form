# Contributing to a2ui-schema-form

Thanks for your interest in contributing! Pull requests, issues, and feedback are all welcome.

## How to Contribute

### Reporting Bugs

If you find a bug, please open an issue and include:
- A clear description of the problem
- The schema (and `values`/`meta`, if any) that shows it, trimmed to the smallest one that still does
- Expected vs actual behavior
- The library version, Node version, and the binding and renderer you used (`basicBinding`, `chakraBinding`, …)

### Requesting Features

Before opening a feature request, check whether one already exists. If not, open a new issue and include:
- A description of the proposed feature
- Why it would be useful
- Any relevant use cases or example schemas

### Submitting a Pull Request

1. **Fork** the repository and create a new branch from `main`
2. Make your changes, with tests
3. Run the checks (formatting, types, lint and tests):
   ```bash
   npm install
   npm run check
   ```
   `npm run format` fixes the formatting.
4. If you changed what a form looks like or how it submits, run the demo's end-to-end tests too (see [Testing](#testing))
5. Open a pull request and describe your changes

For larger changes, please open an issue first to discuss the approach.

## Testing

Unit, round-trip and property tests run with Vitest:

```bash
npm test               # unit, round-trip and property tests
npm run test:deep      # property tests at 20x the cases
npm run test:coverage
```

The demo renders every showcase in every kit, and Playwright drives them. Run `npx playwright install chromium` once first:

```bash
cd demo
npm install
npm run e2e            # against the dev server
npm run e2e:pages      # against the static build the docs site serves
```

New features need tests for their core logic. A change to what the library accepts or refuses (schema checks,
validation, confirmation tokens) needs tests for both sides.

## Code Style and Conventions

- **TypeScript, strict**: `npm run typecheck` must pass with no errors
- **Formatting**: Prettier (`npm run format`); CI fails on unformatted code
- **Linting**: typescript-eslint's strict, type-checked rules (`npm run lint`)
- **No suppressions**: no `@ts-ignore`, `@ts-expect-error` or `eslint-disable`; fix the underlying issue instead
- **No star imports**: no `import * as`; import each name you use
- **Untrusted input stays untrusted**: schemas, values and submissions come from agents, servers and clients. Look up
  keys as own properties, and treat text as plain text (see `src/bindings/plainText.ts`)
- **Docs**: a change to the public API or behavior updates the docs in `docs/` and the `[Unreleased]` section of
  `CHANGELOG.md`

### Commit Messages

Write a short, imperative summary of what changed, e.g.:
- `Refuse a pattern RE2 can't compile`
- `Link the README logo to the docs site`

## Community Standards

We strive to foster a welcoming and respectful community. By participating, you agree to abide by our
[Code of Conduct](CODE_OF_CONDUCT.md).

## License

By contributing to this project, you agree that your contributions will be licensed under the Apache License 2.0.
