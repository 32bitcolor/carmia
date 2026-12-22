# Security policy

## Reporting a vulnerability

Please report security problems privately, not in a public issue:

**[Report a vulnerability](https://github.com/32bitcolor/carmia/security/advisories/new)** (GitHub's private vulnerability reporting; you need a GitHub account).

Helpful to include: what you found, the version or commit, the steps to reproduce it, and what someone could do with it.

## What to expect

One person maintains Carmia, so these are aims rather than guarantees:

- A reply within 5 working days.
- Updates while the problem is being looked into, and an honest answer if it isn't considered a vulnerability.
- A fix in a new release, with a published advisory that says which versions are affected. You're credited unless you'd rather not be.

Please give us a reasonable time to release a fix before you publish. There's no bug bounty.

## Testing

Test on a server you run yourself: Carmia installs with one command ([self-hosting guide](docs/help/self-hosting.md)). Please don't test against web.carmia.io, test.carmia.io or anyone else's server, don't open other people's data, and don't run anything that degrades a service.

If you follow this policy in good faith, we won't take or support legal action against you over your research.

## Supported versions

Fixes go into the latest release. Upgrade with `sudo carmia upgrade`, which backs up first.

## In scope

The code in this repository: the studio, collaboration server, renderer, course player and exports, the MCP server, the installer, and the Carmia Capture extension. Problems in a dependency are best reported to that project, but do tell us if Carmia makes them exploitable.
