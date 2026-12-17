# Proxy and Dependency Security Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Block custom relay requests to non-public IP literals and update the audited vulnerable dependency graph.

**Architecture:** Keep destination validation in the existing Pages proxy and add regression cases to its Node test. Apply only compatible npm audit fixes to the lockfile, then verify the entire offline suite.

**Tech Stack:** JavaScript (Cloudflare Pages Function), Node.js test harness, npm lockfile.

**Spec:** `docs/superpowers/specs/2026-12-17-proxy-and-dependency-security-design.md`

## Global Constraints

- Preserve HTTP/HTTPS custom relay use for public destinations.
- Reject non-public IPv4 address literals before any upstream fetch.
- Do not deploy or change product behavior beyond destination validation and patched dependencies.
- A forged `Origin` header is not authentication; the destination policy must be effective independently.

## Review Focus

- RFC1918 boundaries including 172.16/12 — regression tests must cover first/last addresses and adjacent public addresses.
- Loopback, link-local, unspecified, shared, multicast, and reserved IP literals — all rejected before fetch.
- Alternate IPv4 spellings normalized by `URL` — tested where supported by the runtime.
- Public custom domain relay and existing provider path restrictions — remain allowed.
- npm fix may change transitive versions unexpectedly — inspect lockfile diff and audit result before accepting.

---

### Task 1: Harden custom proxy destination checks

**Files:**
- Modify: `functions/api/proxy.js`
- Test: `tests/v16-proxy.mjs`

**Interfaces:**
- Keep existing `onRequest(ctx)` interface and status/error behavior; no new exports required.

- [ ] **Step 1: Add failing tests**
  - Add table-driven tests for private ranges `10/8`, `172.16/12`, `192.168/16`, loopback, link-local, unspecified, shared `100.64/10`, multicast, and reserved IPv4 targets.
  - Assert each returns 403 and does not invoke mocked upstream fetch.
  - Add neighboring public IPv4 cases and a public hostname custom relay asserting existing success behavior.
- [ ] **Step 2: Run proxy tests and confirm new cases fail**
  - Run: `node tests/v16-proxy.mjs`
  - Expected: newly added private/special-address cases expose the current gap; existing tests pass.
- [ ] **Step 3: Implement normalized address-range validation**
  - In `functions/api/proxy.js`, classify URL-normalized IPv4 literals and reject non-public IPv4 ranges before `fetch`.
  - Retain existing origin, path, scheme, image-host, and rate-limit checks.
- [ ] **Step 4: Run proxy tests**
  - Run: `node tests/v16-proxy.mjs`
  - Expected: all tests pass and denied targets never reach upstream fetch.

### Task 2: Patch vulnerable dependencies

**Files:**
- Modify: `package-lock.json` (and `package.json` only if npm requires an in-range metadata adjustment)

- [ ] **Step 1: Apply compatible audit fixes**
  - Run: `npm audit fix`
  - Do not use `--force`.
- [ ] **Step 2: Review dependency diff and audit**
  - Run: `git diff -- package.json package-lock.json` and `npm audit`
  - Expected: vulnerable dependency versions are patched without unrelated major upgrades; document any residual advisories.
- [ ] **Step 3: Verify runtime and offline tests**
  - Run: `npm run test:offline`
  - Expected: all offline suites pass.
