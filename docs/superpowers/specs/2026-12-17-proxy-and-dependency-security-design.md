# Proxy and Dependency Security Fix Design

## Intent

Reduce SSRF exposure in the custom image/API relay and clear currently reported npm dependency advisories without changing the product's custom-public-relay workflow.

## Goals

- Reject custom relay targets that are IP literals in non-public IPv4 ranges, including all RFC1918 ranges, loopback, link-local, unspecified, shared, multicast, and reserved addresses.
- Preserve allowed HTTP/HTTPS custom relays to public targets and existing endpoint-path restrictions.
- Update vulnerable transitive dependencies to patched versions within existing dependency ranges where possible; do not apply unrelated major upgrades.
- Add regression coverage and verify with proxy tests, offline suite, and `npm audit`.

## Non-goals / constraints

- No deployment, credential changes, or broad proxy redesign.
- No claim that forgeable Origin headers are authentication. The proxy must remain safe against non-browser callers by validating destinations itself.
- Cloudflare Workers does not expose a reliable DNS resolution-and-pin interface here; hostnames resolving to private IPs remain a platform-level constraint and must be documented if not enforceable in this patch.

## Approaches

1. **Block every custom relay** — strongest reduction, but breaks the documented custom relay feature; rejected.
2. **Allow all custom targets as today** — preserves behavior but leaves incomplete private-address blocking; rejected.
3. **Validate parsed IP literals against non-public IPv4 ranges, retain domain-based public relays, and cover the rules with tests** — selected as the narrowest compatible fix. Update the vulnerable lockfile dependency graph with npm's compatible audit fixes.

## Implementation calls

- Keep validation in `functions/api/proxy.js` and add boundary cases to `tests/v16-proxy.mjs`.
- Use URL-normalized hostname values so alternative IPv4 spellings are classified consistently; reject private/special-use targets before calling `fetch`.
- Apply compatible dependency fixes via `npm audit fix`, then inspect the lockfile diff and rerun audit.

## Success criteria

- Requests to all tested private/special IPv4 ranges are rejected before upstream fetch; public custom relays and currently supported provider paths still pass.
- Existing proxy regression suite and `npm run test:offline` pass.
- `npm audit` reports no remaining vulnerabilities, or any residual advisory is documented with its dependency path and reason.
