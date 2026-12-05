# Security Policy

## Supported Versions

We support the latest release of `@jwcarman/a2ui-schema-form` and ship security fixes in a new release.

| Version | Supported |
| ------- | --------- |
| Latest  | Yes       |
| Older   | No        |

## What Counts

This library stands between an agent and the user's approval, so its security issues include more than crashes. For
example:
- A confirmation token that verifies for a payload the user didn't approve
- A submission that passes `acceptSubmission` but breaks the schema, or changes a locked value
- A schema, value or server message that makes the form show something other than what will run (Markdown or
  component injection, a hidden or misleading value)
- A sensitive value that reaches the component list or data model
- A schema or input that hangs or crashes the host (ReDoS, prototype pollution)

The [host checks guide](https://jwcarman.github.io/a2ui-schema-form/guides/host-checks/) says what the library
guarantees and what is left to the host.

## Reporting a Vulnerability

**Please DO NOT report security vulnerabilities through public GitHub issues, pull requests, or discussions.**

Instead, please report via:
- **GitHub Security Advisories**: https://github.com/jwcarman/a2ui-schema-form/security/advisories/new (preferred)
- **Direct contact**: @jwcarman on GitHub

Include the following information:
- Detailed description of the vulnerability
- Steps to reproduce it (a schema and payload are ideal)
- Potential impact
- Any known workarounds or mitigations
- Whether the vulnerability is publicly known
- Affected versions (if known)

## Our Response Process

1. **Acknowledgment**: We will acknowledge receipt of your report within **3 business days**
2. **Investigation**: We will investigate and validate the issue
3. **Fix Development**: We aim to release a fix within **7-14 business days** for critical issues
4. **Disclosure**: We will work with you to determine an appropriate disclosure timeline
5. **Credit**: We will publicly acknowledge reporters (if desired) in security advisories

## Security Commitments

- Handle all reports confidentially
- Keep you informed throughout the process
- Publish security advisories with CVSS scoring when appropriate
- Issue patches or provide mitigation guidance
- Credit researchers in advisories (upon request)
