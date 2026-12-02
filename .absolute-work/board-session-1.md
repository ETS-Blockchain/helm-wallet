---
id: aw-20261201-helm-core
title: "Helm Wallet core protocol and deployment foundation"
type: refactor
status: completed
created: "2026-12-01T17:17:50Z"
updated: "2026-12-01T23:20:34Z"
git_tracked: true
evaluator_enabled: true
total_tasks: 15
completed_tasks: 15
failed_tasks: 0
current_wave: 9
total_waves: 9
---

## Intake Summary

- **Task**: Build the protocol, encrypted vault, runtime API client, restricted gateway, Docker stack, and real-node verification foundation for Helm Wallet.
- **Type**: refactor
- **Complexity**: complex
- **Problem**: The current single-file development wallet has unverified protocol assumptions, no encrypted vault, no test runner, and no deployment stack.
- **Success Criteria**: Browser-compatible protocol code matches pinned Helm fixtures; encrypted vault and submission state pass boundary tests; gateway and Compose stack pass real-node transaction and persistence tests.
- **Constraints**: Browser-only signing, plaintext non-key state, zero-fee sufficient UTXO selection, runtime node profiles, pinned Helm source, no custodial backend, no legacy migration.
- **Dependencies**: Helm commit `198fbc25c2b1468e8162271528e00b5453b7714e`, Rust `1.93-bookworm`, Docker Compose, npm lockfile, existing Noble cryptography libraries.
- **Edge Cases**: Full `u64` JSON values, duplicate outpoints, architecture-specific `usize`, crash-ambiguous broadcasts, forgotten passwords, malicious vault envelopes, private-network proxy targets, empty-mempool mining bootstrap.
- **Spec**: `docs/plans/2026-12-01-helm-wallet-rebuild-design.md`
- **Board Persistence**: git-tracked
- **Session Boundary**: This board implements core foundation only. A second board will implement wallet views, browser E2E tests, accessibility matrices, user documentation, and release publishing.

## Project Conventions

- **Package manager**: npm with `package-lock.json` lockfileVersion 3.
- **Language/runtime**: TypeScript 6, React 19, browser ES2023, Vite 8, Node types 24.
- **Styling**: Tailwind CSS 4 through PostCSS.
- **Test runner**: None currently configured. AW-001 adds Vitest and Testing Library.
- **Linter**: ESLint 9 flat config with typescript-eslint, React hooks, and React refresh rules.
- **Build system**: `tsc -b && vite build`; TypeScript project references for app and Vite config.
- **Available scripts**: `npm run dev`, `npm run build`, `npm run lint`, `npm run preview`.
- **Directory conventions**: React entry in `src/main.tsx`; current domain logic in `src/lib/`; new protocol, vault, storage, server, and test modules follow paths in the approved spec.
- **Verification rule**: Every task uses project scripts after AW-001 defines them. No type/lint suppression or skipped failing tests.
- **Existing work**: `.env` has user modifications and `.github/skills` is staged. Execution requires a clean-tree snapshot before Wave 1; no existing work may be overwritten.

## Task Graph

### Sub-tasks

| ID | Title | Type | Size | Dependencies | Wave | Run | Status |
|----|-------|------|------|--------------|------|-----|--------|
| AW-001 | Configure strict toolchain, tests, CI, and environment safety | config | M | - | 1 | seq | done |
| AW-002 | Implement Helm types, hex, and lossless JSON codecs | code | M | AW-001 | 2 | parallel | done |
| AW-003 | Implement strict node schemas and API client | code | M | AW-002 | 3 | parallel | done |
| AW-004 | Implement address, sighash, signing, and transaction hashing | code | M | AW-002 | 3 | parallel | done |
| AW-005 | Implement payment planning and canonical fingerprints | code | M | AW-004 | 4 | parallel | done |
| AW-006 | Add recording-CLI and pinned-core differential fixtures | test | M | AW-005 | 5 | parallel | done |
| AW-007 | Implement bounded encrypted vault cryptography | code | M | AW-001 | 2 | parallel | done |
| AW-008 | Implement vault persistence, recovery, and cross-tab locking | code | M | AW-007 | 4 | parallel | done |
| AW-009 | Implement wallet cache and persisted submission lifecycle | code | M | AW-003, AW-005, AW-008 | 5 | parallel | done |
| AW-010 | Implement restricted gateway and production server | code | M | AW-003 | 4 | parallel | done |
| AW-011 | Add frontend/node images and Compose deployment | infra | M | AW-010 | 5 | parallel | done |
| AW-012 | Verify funded real-node flow and Docker persistence | test | M | AW-006, AW-009, AW-011 | 6 | seq | done |
| AW-013 | Review and simplify all core changes | test | M | AW-001, AW-002, AW-003, AW-004, AW-005, AW-006, AW-007, AW-008, AW-009, AW-010, AW-011, AW-012 | 7 | seq | done |
| AW-014 | Validate every core requirement against the spec | test | M | AW-013 | 8 | seq | done |
| AW-015 | Run complete core project verification | test | M | AW-014 | 9 | seq | done |

### Dependency Graph

```text
[W1] AW-001 Toolchain
       ├──> [W2] AW-002 Helm codecs
       │          ├──> [W3] AW-003 API client ──> [W4] AW-010 Gateway ──> [W5] AW-011 Docker ─┐
       │          │                                      │                                   │
       │          └──> [W3] AW-004 Protocol ──> [W4] AW-005 Payment ──> [W5] AW-006 Oracle ─┤
       │                                                 │                                   │
       └──> [W2] AW-007 Vault crypto ──> [W4] AW-008 Vault state                            │
                                                              │                              │
                                                              └────> [W5] AW-009 Submission ┤
                                                                                              v
                                                                                    [W6] AW-012 Integration
                                                                                              |
                                                                                    [W7] AW-013 Review
                                                                                              |
                                                                                    [W8] AW-014 Requirements
                                                                                              |
                                                                                    [W9] AW-015 Verification
```

### Wave Assignments

- **Wave 1**: AW-001 [seq, owns shared toolchain and CI files].
- **Wave 2**: AW-002 and AW-007 [parallel-safe, disjoint Helm and vault directories].
- **Wave 3**: AW-003 and AW-004 [parallel-safe, disjoint API and transaction modules].
- **Wave 4**: AW-005, AW-008, AW-010 [parallel-safe, disjoint payment, vault-state, and server files].
- **Wave 5**: AW-006, AW-009, AW-011 [parallel-safe, disjoint differential tests, workflow modules, and Docker files].
- **Wave 6**: AW-012 [seq, shared real-node fixture and integration environment].
- **Wave 7**: AW-013 [seq, reviews all changes and may edit across modules].
- **Wave 8**: AW-014 [seq, validates requirements and records evidence].
- **Wave 9**: AW-015 [seq, runs every configured verification signal].

Every wave ends with conflict checks, combined tests, build verification, progress report, and user approval before the next wave.

## Tasks

### AW-001: Configure strict toolchain, tests, CI, and environment safety

- **Type**: config
- **Size**: M
- **Dependencies**: none
- **Wave**: 1  **Run**: seq
- **Status**: done
- **Description**: Establish strict TypeScript and repeatable test commands before implementation. Protect the existing local environment file and make secret checks part of CI.

#### Research Notes
- Key files: `package.json`, `package-lock.json`, `tsconfig*.json`, `eslint.config.js`, `vite.config.ts`, `.gitignore`, `.env.example`.
- Reusable code: Existing Vite/React build and ESLint flat configuration.
- Risks: Existing `.env` content must not be printed, replaced, or deleted. Existing staged `.github/skills` must remain untouched.

#### Execution Plan
- Files to create/modify: `package.json`, `package-lock.json`, `tsconfig.app.json`, `tsconfig.node.json`, `eslint.config.js`, `vite.config.ts`, `vitest.config.ts`, `.gitignore`, `.github/workflows/ci.yaml`, `scripts/check-env.mjs`.
- Test files: `tests/config/environment.test.mjs`, `tests/setup.ts`.
- Approach: Enable `strict`, add Vitest and Testing Library, define test/typecheck/differential/integration/docker/secrets scripts, configure CI, ignore local env files, and remove `.env` from Git index while preserving the working file.
- Acceptance criteria:
  - [ ] All app and server TypeScript projects enable strict type checking.
  - [ ] `npm run test`, `npm run typecheck`, `npm run lint`, and `npm run build` execute through package scripts.
  - [ ] CI runs locked install, tests, lint, typecheck, build, and pinned secret scanning.
  - [ ] `git ls-files --error-unmatch .env` fails, `git check-ignore .env` succeeds, and the local file checksum is unchanged.
- Test cases: Missing and present `.env`; ignored env variants; tracked-file assertion; checksum preservation; intentional failing fixture during red phase.

#### Verification
- Signals: PASS
- Tests: 5/5 passed (5 new), with RED confirmed before untracking/ignore changes
- Lint: clean   Type Check: pass   Build: pass
- Secret Scan: PASS (Gitleaks `v8.28.0`)   Dependency Audit: 0 vulnerabilities
- `.env` SHA-256 unchanged: `01ba4719c80b6fe911b091a7c05124b64eeece964e09c058ef8f9805daca546b`
- Evaluator Score: 5.0/5.0 final; 4.15/5.0 initial
- Verdict: PASS  Iteration: 2/5

### AW-002: Implement Helm types, hex, and lossless JSON codecs

- **Type**: code
- **Size**: M
- **Dependencies**: AW-001
- **Wave**: 2  **Run**: parallel
- **Status**: done
- **Description**: Define source-compatible Helm wire types and amount-safe codecs. Keep public JSON integer tokens lossless across the full unsigned 64-bit range.

#### Research Notes
- Key files: `src/lib/hex.ts`, `src/lib/types.ts`, approved spec ch. 5.1 and 6.3.
- Reusable code: Strict hex normalization and byte conversion helpers.
- Risks: Native `JSON.parse` and `JSON.stringify` lose or reject large amounts.

#### Execution Plan
- Files to create/modify: `src/lib/helm/types.ts`, `src/lib/helm/hex.ts`, `src/lib/helm/json.ts`.
- Test files: `tests/helm/hex.test.ts`, `tests/helm/json.test.ts`.
- Approach: Add wire/domain types, strict hex parsers, lossless unsigned 64-bit parsing, and transaction-safe serialization using a bundled lossless JSON library.
- Acceptance criteria:
  - [ ] Values from zero through `18446744073709551615` round-trip without precision loss.
  - [ ] Amount-bearing payloads never use native JSON parse/stringify directly.
  - [ ] Invalid hex lengths, prefixes, negative amounts, fractions, and overflow values fail with typed errors.
- Test cases: Zero; maximum `u64`; `2^53 + 1`; uppercase and `0x` input normalization; malformed JSON; exponential and fractional tokens.

#### Verification
- Signals: PASS
- Tests: 30/30 Helm tests passed; full suite 63/63
- Lint: clean   Type Check: pass   Build: pass
- Secret Scan: PASS   Dependency Audit: 0 vulnerabilities
- Evaluator Score: 100/100 final; 96/100 initial
- Verdict: PASS  Iteration: 2/5

### AW-003: Implement strict node schemas and API client

- **Type**: code
- **Size**: M
- **Dependencies**: AW-002
- **Wave**: 3  **Run**: parallel
- **Status**: done
- **Description**: Implement the same-origin client and exact response contracts for the pinned node. Separate reachability, API compatibility, wallet readiness, and submission failures.

#### Research Notes
- Key files: `src/lib/helmApi.ts`, approved spec ch. 6.3 and 7.2, pinned `helm-net/src/protocol.rs` and `src/api.rs`.
- Reusable code: Existing fetch client error patterns and transaction-hash normalization.
- Risks: `NodeInfo` contains `u64` fields; broadcast success requires a byte-array hash matching the local hash.

#### Execution Plan
- Files to create/modify: `src/lib/helm/schemas.ts`, `src/lib/helm/client.ts`, `src/lib/helm/errors.ts`.
- Test files: `tests/helm/schemas.test.ts`, `tests/helm/client.test.ts`.
- Approach: Decode every required `NodeInfo`, `OutputEntry`, `Confirmations`, and `BlockSummary` field. Add request cancellation and typed transport, incompatibility, rejection, and ambiguous-submission errors.
- Acceptance criteria:
  - [ ] `/info` compatibility requires every specified field and correct numeric range.
  - [ ] Output readiness requires a valid `OutputEntry[]` response for the selected account.
  - [ ] HTTP 201 requires a 32-byte-array body whose hash equals the locally computed hash.
  - [ ] Missing fields, malformed hashes, and amounts above safe integer range are handled without precision loss.
- Test cases: Healthy node; unreachable host; invalid `tip_height`; large supply; valid empty outputs; malformed output entry; matching and mismatched broadcast hashes; timeout abort.

#### Verification
- Signals: PASS
- Tests: 44/44 API client/schema tests passed; full suite 140/140
- Lint: clean   Type Check: pass   Build: pass
- Secret Scan: PASS   Dependency Audit: 0 vulnerabilities
- Self-review fix: BlockSummary version corrected from u32 to u8 with boundary tests.
- Evaluator fixes: local broadcast failures no longer become ambiguous; GET body aborts map to ABORTED; numeric tokens, node URL controls, and bidi text hardened.
- Evaluator Score: 97/100 final; 89/100 initial
- Verdict: PASS  Iteration: 2/5

### AW-004: Implement address, sighash, signing, and transaction hashing

- **Type**: code
- **Size**: M
- **Dependencies**: AW-002
- **Wave**: 3  **Run**: parallel
- **Status**: done
- **Description**: Port the exact pinned Helm address and transaction algorithms into a framework-independent module. Preserve byte ordering and the x86_64 `usize` contract.

#### Research Notes
- Key files: `src/lib/wallet.ts`, approved spec ch. 6.2, pinned `helm-core/src/transaction.rs` and `helm-core/src/lib.rs`.
- Reusable code: Noble Ed25519 and BLAKE2s configuration, byte concatenation, big-endian helpers.
- Risks: Sighash omits counts; transaction hash excludes signatures but includes public keys and witnesses; count width is 8 bytes only on the supported target.

#### Execution Plan
- Files to create/modify: `src/lib/helm/address.ts`, `src/lib/helm/transaction.ts`.
- Test files: `tests/helm/address.test.ts`, `tests/helm/transaction.test.ts`.
- Approach: Implement independent account generation/import, zero-data address derivation, canonical output construction, sighash, Ed25519 signing, and transaction hashing with 8-byte counts.
- Acceptance criteria:
  - [ ] Address derivation equals `BLAKE2s-256(publicKey || ZERO32)`.
  - [ ] Every V1 input signs the same raw 32-byte sighash with an empty witness.
  - [ ] Transaction hash uses 8-byte big-endian input/output counts and excludes signatures.
  - [ ] Generated secrets contain 32 random bytes and imports derive deterministic addresses.
- Test cases: Fixed-key address vectors; single and multiple inputs; empty and nonempty witness hash distinction; signature exclusion check; output-order sensitivity; malformed secret lengths.

#### Verification
- Signals: PASS
- Tests: 33/33 address/transaction tests passed; full suite 140/140
- Lint: clean   Type Check: pass   Build: pass
- Secret Scan: PASS   Dependency Audit: 0 vulnerabilities
- Evaluator fixes: typed array guards, mandatory plan sighash, UTXO validation, duplicate/255-input defense, and dead-code cleanup.
- Evaluator Score: 96/100 final; 93/100 initial
- Verdict: PASS  Iteration: 2/5

### AW-005: Implement payment planning and canonical fingerprints

- **Type**: code
- **Size**: M
- **Dependencies**: AW-004
- **Wave**: 4  **Run**: parallel
- **Status**: done
- **Description**: Build validated zero-fee payment plans using sufficient UTXOs. Add deterministic RFC 8785 fingerprints over every custody and consensus-relevant field.

#### Research Notes
- Key files: `src/lib/wallet.ts`, approved spec ch. 5.1 and 6.1.
- Reusable code: Existing amount parsing and transaction draft shape, without its selection and zero-change policies.
- Risks: Duplicate outpoints, aggregate overflow, profile mutation, and UTXO reordering can invalidate review.

#### Execution Plan
- Files to create/modify: `src/lib/helm/payment.ts`, `src/lib/helm/fingerprint.ts`, `src/lib/helm/profile.ts`.
- Test files: `tests/helm/payment.test.ts`, `tests/helm/fingerprint.test.ts`, `tests/fixtures/plan-fingerprints.json`.
- Approach: Validate V1 zero-data owned UTXOs, select in node order up to 255, omit zero change, normalize complete profiles, and hash canonical fingerprint payloads.
- Acceptance criteria:
  - [ ] Plans reject duplicate outpoints, non-owned commitments, unsupported data/version, empty inputs, overflow, and input 256.
  - [ ] Exact payments create one output; nonzero change creates output one.
  - [ ] Checked-in vectors prove exact baseline fingerprints and changes for URL, label, UTXO order, recipient, and amount.
  - [ ] Refetch comparison requires identical fingerprints.
- Test cases: Exact amount; sufficient prefix; insufficient funds; 255 inputs; input 256; aggregate overflow; Unicode NFC profile names; equivalent and mutated plans.

#### Verification
- Signals: PASS
- Tests: 35/35 payment/fingerprint tests passed; full suite 286/286
- Lint: clean   Type Check: pass   Build: pass
- Secret Scan: PASS   Dependency Audit: 0 vulnerabilities
- Evaluator fixes: baseUrl NFC normalization, index 255/negative/fractional coverage.
- Evaluator Score: 99/100 final; 95/100 initial
- Verdict: PASS  Iteration: 2/5

### AW-006: Add recording-CLI and pinned-core differential fixtures

- **Type**: test
- **Size**: M
- **Dependencies**: AW-005
- **Wave**: 5  **Run**: parallel
- **Status**: done
- **Description**: Prove TypeScript behavior against unmodified `helm-cli` and a pinned Rust core fixture helper. Cover exact-match transactions and intentional wallet policy differences.

#### Research Notes
- Key files: pinned `helm-cli/src/main.rs`, approved spec ch. 11.3.
- Reusable code: CLI positional peer URL and JSON HTTP contract.
- Risks: CLI does not print sighash/signatures; recording stub must capture the signed request. CLI spends supplied UTXOs during a real-node run, so differential tests use a stub.

#### Execution Plan
- Files to create/modify: `tests/differential/recording-cli.test.ts`, `tests/differential/stub.ts`, `tests/differential/fixtures.ts`, `tests/differential/helm-source.ts`, `tests/fixtures/rust-helm/Cargo.toml`, `tests/fixtures/rust-helm/src/main.rs`.
- Test files: This task consists of differential tests and checked-in fixtures.
- Approach: Capture CLI output search and broadcast bodies, compare all transaction bytes, and use the Rust helper for sufficient-prefix and zero-change fixtures.
- Acceptance criteria:
  - [ ] At least 32 deterministic secret/payment combinations pass recording-CLI comparison.
  - [ ] Multi-input fixtures satisfy the exact-match inequality and compare every signature.
  - [ ] Rust helper covers omitted zero change and sufficient-prefix selection.
  - [ ] CI records the pinned Helm revision and fails on any byte mismatch.
- Test cases: Single input; multiple inputs; exact amount; sufficient prefix; zero change omitted; arbitrary explicit plan; 8-byte count vectors.

#### Verification
- Signals: PASS
- Tests: 41/41 differential tests passed; full unit suite 343/343
- Lint: clean   Type Check: pass   Build: pass
- Secret Scan: PASS   Dependency Audit: 0 vulnerabilities
- CI differential job, commit-keyed cache, forced Cargo target, derived usize width, and docs fixed.
- Evaluator Score: 100/100 final; 95/100 initial
- Verdict: PASS  Iteration: 2/5

### AW-007: Implement bounded encrypted vault cryptography

- **Type**: code
- **Size**: M
- **Dependencies**: AW-001
- **Wave**: 2  **Run**: parallel
- **Status**: done
- **Description**: Implement versioned Web Crypto envelopes for private keys and backups. Apply identical resource and size limits to imported and locally created vaults.

#### Research Notes
- Key files: approved spec ch. 5.2.
- Reusable code: Browser Web Crypto and random-byte support.
- Risks: Malicious KDF parameters can exhaust resources; oversized local vaults could become unrestorable.

#### Execution Plan
- Files to create/modify: `src/lib/vault/types.ts`, `src/lib/vault/crypto.ts`.
- Test files: `tests/vault/crypto.test.ts`.
- Approach: Use PBKDF2-HMAC-SHA-256 with 600,000 iterations, AES-256-GCM, 128-bit salts, 96-bit IVs, authenticated envelopes, and a 1 MiB decoded-ciphertext ceiling.
- Acceptance criteria:
  - [ ] Wrong passwords and tampered ciphertext fail without partial plaintext.
  - [ ] Import rejects unsupported versions, parameters, salt/IV lengths, and ciphertext above 1 MiB before derivation.
  - [ ] Exactly 1,048,576 ciphertext bytes round-trip; 1,048,577 bytes fail without replacing prior state.
  - [ ] Backup files contain no plaintext secret fields.
- Test cases: Creation; restore; wrong password; modified authentication tag; excessive iterations; short salt; exact size boundary; overflow boundary.

#### Verification
- Signals: PASS
- Tests: 28/28 vault tests passed; full suite 63/63
- Lint: clean   Type Check: pass   Build: pass
- Secret Scan: PASS   Dependency Audit: 0 vulnerabilities
- Evaluator Score: 98/100 final; 96/100 initial
- Verdict: PASS  Iteration: 2/5

### AW-008: Implement vault persistence, recovery, and cross-tab locking

- **Type**: code
- **Size**: M
- **Dependencies**: AW-007
- **Wave**: 4  **Run**: parallel
- **Status**: done
- **Description**: Add versioned IndexedDB persistence, account recovery, deletion/reset, and shared inactivity locking. Keep private keys in memory only during active wallet use.

#### Research Notes
- Key files: approved spec ch. 5.3, 5.4, 7.1, and 7.5.
- Reusable code: AW-007 envelope API and browser `BroadcastChannel`/Web Locks APIs.
- Risks: Forgotten passwords can deadlock recovery; background work can incorrectly keep vaults open; migration failures can destroy valid state.

#### Execution Plan
- Files to create/modify: `src/lib/vault/service.ts`, `src/lib/vault/lock.ts`, `src/lib/storage/db.ts`, `src/lib/storage/migrations.ts`, `src/lib/storage/sync.ts`.
- Test files: `tests/vault/service.test.ts`, `tests/vault/lock.test.ts`, `tests/storage/migrations.test.ts`.
- Approach: Add atomic repositories, distinct delete/reset flows, raw-secret and whole-vault restore, 15-minute activity timers, cross-tab messages, and migration rollback.
- Acceptance criteria:
  - [ ] New browser sessions start locked; defined user activity resets all tabs; polling does not.
  - [ ] Exactly 15 minutes and wake-after-timeout lock all tabs and cancel signing controllers.
  - [ ] Passwordless typed reset permits later recovery without exposing secrets.
  - [ ] Every committed vault write enforces the ciphertext limit and preserves the previous vault on failure.
- Test cases: Create/add/import; encrypted backup round trip; forgotten-password reset; failed migration; cross-tab lock/delete; fake-clock boundary; system sleep; key-array overwrite.

#### Verification
- Signals: PASS
- Tests: 37/37 vault/storage tests passed; full suite 286/286
- Lint: clean   Type Check: pass   Build: pass
- Secret Scan: PASS   Dependency Audit: 0 vulnerabilities
- Evaluator fixes: session-bound conflict detection, unlock key ordering, duplicate accounts, wired activity/wake events, fail-closed polling default, local delete callback, raw-secret reveal, DB accessors, schema v2 upgrade, non-broadcasting conflict invalidation.
- Evaluator Score: 96/100 final; 77/100 initial
- Verdict: PASS  Iteration: 3/5

### AW-009: Implement wallet cache and persisted submission lifecycle

- **Type**: code
- **Size**: M
- **Dependencies**: AW-003, AW-005, AW-008
- **Wave**: 5  **Run**: parallel
- **Status**: done
- **Description**: Implement headless wallet workflows for refresh, planning, one-attempt submission, and confirmation tracking. Persist enough state to recover crashes without rebroadcasting signed payloads.

#### Research Notes
- Key files: approved spec ch. 5.3, 7.3, and 7.4.
- Reusable code: API client, payment fingerprints, vault lock service, IndexedDB repositories.
- Risks: A timeout can occur after node acceptance; duplicate actions can cross tabs or reloads; zero confirmations is ambiguous.

#### Execution Plan
- Files to create/modify: `src/lib/workflows/wallet.ts`, `src/lib/workflows/submission.ts`, `src/lib/workflows/activity.ts`, `src/lib/storage/activity.ts`, `src/lib/storage/cache.ts`.
- Test files: `tests/workflows/submission.test.ts`, `tests/workflows/activity.test.ts`, `tests/workflows/wallet.test.ts`.
- Approach: Add stale cache semantics, refetch fingerprint checks, Web Lock plus IndexedDB fingerprint guards, persisted `submitting` recovery, hash verification, and confirmation state transitions.
- Acceptance criteria:
  - [ ] A `submitting` record commits before one broadcast request; signed payloads are never persisted.
  - [ ] Startup converts abandoned attempts to `submission_unknown` without automatic resubmission.
  - [ ] Only upstream HTTP 400 marks rejection; ambiguous failures remain unknown.
  - [ ] Confirmation regressions follow the approved state machine and retain full `u64` counts as strings.
- Test cases: Successful submission; node rejection; timeout; malformed 201; hash mismatch; crash before/after request; concurrent tabs; reload dedupe; zero/positive/decreasing confirmations.

#### Verification
- Signals: PASS
- Tests: 57/57 workflow tests passed; full suite 343/343
- Lint: clean   Type Check: pass   Build: pass
- Secret Scan: PASS   Dependency Audit: 0 vulnerabilities
- Evaluator fixes: poller heartbeat/wake/abort, locked recovery re-read, pre-network validation, storage-error separation, mandatory full-profile refetch, signed-hash recompute, fail-closed Web Locks, per-record confirmations, compare-before-write.
- Evaluator Score: 96/100 final; 72/100 initial
- Verdict: PASS  Iteration: 3/5

### AW-010: Implement restricted gateway and production server

- **Type**: code
- **Size**: M
- **Dependencies**: AW-003
- **Wave**: 4  **Run**: parallel
- **Status**: done
- **Description**: Serve the built frontend and a stateless same-origin gateway for exact Helm routes. Constrain targets, bodies, headers, redirects, and response sizes.

#### Research Notes
- Key files: `vite.config.ts`, approved spec ch. 6.4 and 6.5.
- Reusable code: API route definitions and typed errors from AW-003.
- Risks: Open-proxy behavior, private-network SSRF exposure, path-prefix loss, upstream cookies, and mixed-content assumptions.

#### Execution Plan
- Files to create/modify: `server/index.ts`, `server/gateway.ts`, `server/config.ts`, `server/errors.ts`, `vite.config.ts`.
- Test files: `tests/server/gateway.test.ts`, `tests/server/config.test.ts`.
- Approach: Add fixed route handlers, target normalization, `X-Helm-Node-URL`, request limits, timeout/abort handling, cross-origin rejection, JSON-only forwarding, response-header stripping, runtime config, and `/healthz`.
- Acceptance criteria:
  - [ ] Only specified Helm methods/routes and exact lowercase 64-hex hash parameters pass.
  - [ ] Base-path prefixes survive joining; queries, credentials, redirects, and encoded separators fail.
  - [ ] Private Docker targets work, while `Set-Cookie`, `Location`, and unrelated upstream headers never reach the browser.
  - [ ] Runtime dedicated-node config and liveness response contain no secrets.
- Test cases: Every allowed route; path-prefixed node; private target; cross-origin metadata; oversized request/response; slow upstream; invalid JSON; header stripping; standalone config.

#### Verification
- Signals: PASS
- Tests: 73/73 gateway/server tests passed; full suite 286/286
- Lint: clean   Type Check: pass   Build: pass
- Secret Scan: PASS   Dependency Audit: 0 vulnerabilities
- Evaluator fixes: DNS-rebinding Host allowlist, exact scheme/origin checks, loopback default, fixed Vite proxy, strict CSP, nosniff, timeouts, client-abort propagation, dotfile denial, server typechecking, deployment host validation.
- Evaluator Score: 96/100 final; 92/100 initial
- Verdict: PASS  Iteration: 2/5

### AW-011: Add frontend/node images and Compose deployment

- **Type**: infra
- **Size**: M
- **Dependencies**: AW-010
- **Wave**: 5  **Run**: parallel
- **Status**: done
- **Description**: Package the production server and pinned Helm node with persistent state and safe defaults. Preconfigure the internal Dedicated Node profile without exposing the node API on the host.

#### Research Notes
- Key files: approved spec ch. 10, upstream Helm `Dockerfile`, `.env.template`, and network configuration.
- Reusable code: Upstream Rust build settings and recognized persistence variables.
- Risks: Upstream template enables mining through difficulty and documents an unsafe persistence mount; generated node keys must never enter logs.

#### Execution Plan
- Files to create/modify: `docker/frontend/Dockerfile`, `docker/helm-node/Dockerfile`, `docker/helm-node/entrypoint.sh`, `compose.yaml`, `compose.dev.yaml`, `.dockerignore`, `.env.example`.
- Test files: `tests/docker/compose-config.test.mjs`.
- Approach: Build non-root images, pin source/base tags, generate first-start node key under `/var/lib/helm`, configure health checks, volumes, localhost frontend, private API, configurable P2P, and development difficulty 8.
- Acceptance criteria:
  - [ ] `test -f .env || cp .env.example .env` preserves any existing environment file.
  - [ ] Compose config contains no node API host port and publishes frontend on `127.0.0.1` by default.
  - [ ] Default mining/bootstrap are unset; development override sets difficulty 8.
  - [ ] Node key generation is idempotent, mode `0600`, persistent, and absent from logs.
- Test cases: First initialization; second initialization; explicit key override; volume paths; default and development config; health checks; non-root runtime metadata.

#### Verification
- Signals: PASS
- Tests: 34/34 Docker/compose tests passed; full unit suite 343/343
- Lint: clean   Type Check: pass   Build: pass
- Secret Scan: PASS   Dependency Audit: 0 vulnerabilities
- Both images rebuilt with pinned digests and locked Helm dependencies; full Compose smoke healthy.
- Evaluator fixes: env forwarding, immutable bases, revision diagnostics, CI Docker gate, accurate README.
- Evaluator Score: 95/100 final; 78/100 initial
- Verdict: PASS  Iteration: 2/5

### AW-012: Verify funded real-node flow and Docker persistence

- **Type**: test
- **Size**: M
- **Dependencies**: AW-006, AW-009, AW-011
- **Wave**: 6  **Run**: seq
- **Status**: done
- **Description**: Run the source-grounded funding recipe and exercise the complete headless wallet path through Compose. Prove transaction confirmation and persistent node identity/state across recreation.

#### Research Notes
- Key files: approved spec ch. 11.4, upstream `tests/cli.rs`.
- Reusable code: Recording differential fixtures, wallet workflows, Compose development override.
- Risks: Empty mempool prevents mining until a zero self-send; host mDNS can join parallel nodes; mining latency is nondeterministic.

#### Execution Plan
- Files to create/modify: `tests/integration/funded-node.ts`, `tests/integration/core-flow.test.ts`, `tests/docker/persistence.test.mjs`, `scripts/test-docker.mjs`, `vitest.integration.config.ts`.
- Test files: This task consists of real-node and persistence tests.
- Approach: Start one isolated difficulty-8 node, perform two confirmed zero self-sends, require miner balance, fund a test account with 10,000 units, then submit and confirm a wallet transaction. Recreate the node and compare identity and chain state.
- Acceptance criteria:
  - [ ] The two-stage funding sequence reaches at least 100,000 miner units within documented timeouts.
  - [ ] A headless browser-protocol transaction receives HTTP 201 through the gateway and reports at least one confirmation.
  - [ ] Node recreation preserves `/info` public key, nondecreasing tip height, block/index files, and a previously funded UTXO.
  - [ ] Tests assert no default node API host publication and leave no running containers.
- Test cases: Funded happy path; readiness timeout; malformed node response; node restart; duplicate draft after restart; cleanup after failure.

#### Verification
- Signals: PASS
- Tests: 3/3 funded integration; 35/35 Docker; 343 unit; 41 differential
- Lint: clean   Type Check: pass   Build: pass
- Secret Scan: PASS   Dependency Audit: 0 vulnerabilities
- Real evidence: two bootstrap confirmations, 163033 miner units, 10000 payment confirmed, duplicate blocked, node identity/UTXO persisted across recreation, no leftover resources.
- Evaluator fixes: fail-closed Docker build, no persistence skip, sanitized environment, unconditional image builds, post-restart state predicates, stronger volume/file checks, nested cleanup, CI integration gate, per-request bounds.
- Evaluator Score: 95/100 final; 82/100 initial
- Verdict: PASS  Iteration: 2/5

### AW-013: Review and simplify all core changes

- **Type**: test
- **Size**: M
- **Dependencies**: AW-001, AW-002, AW-003, AW-004, AW-005, AW-006, AW-007, AW-008, AW-009, AW-010, AW-011, AW-012
- **Wave**: 7  **Run**: seq
- **Status**: done
- **Description**: Review the complete core diff from security through testing. Simplify low-value complexity without expanding scope.

#### Research Notes
- Key files: All changes since the pre-execution rollback point and `docs/plans/2026-12-01-helm-wallet-rebuild-design.md`.
- Reusable code: `absolute-simplify` workflow and independent evaluator.
- Risks: Cross-module invariants and accidental scope growth may be invisible to task-local tests.

#### Execution Plan
- Files to create/modify: Only files with justified review findings; `.absolute-work/board.md` evidence log.
- Test files: Regression tests for every corrected defect.
- Approach: Run security, correctness, performance, design, readability, convention, and test review. Run `absolute-simplify`, fix all major findings, and document every deferred minor finding.
- Acceptance criteria:
  - [ ] Zero major findings remain.
  - [ ] Every minor finding is fixed or explicitly deferred with rationale.
  - [ ] All review fixes have regression coverage and pass combined checks.
- Test cases: Diff-wide secret scan; protocol and submission invariant audit; import/cycle check; dependency and dead-code review.

#### Verification
- Signals: PASS
- Tests: 343/343 unit; differential, integration, and Docker gates remain configured
- Lint: clean   Type Check: pass   Build: pass
- Secret Scan: PASS   Dependency Audit: 0 vulnerabilities
- Review: no major findings; nine minor findings addressed (atomic confirmation writes, secret buffers, symlink containment, storage error typing, secure IDs, CI audit/digest pin, container caps, docs/dead logic).
- Evaluator Score: N/A (independent review task)
- Verdict: PASS  Iteration: 1/5

### AW-014: Validate every core requirement against the spec

- **Type**: test
- **Size**: M
- **Dependencies**: AW-013
- **Wave**: 8  **Run**: seq
- **Status**: done
- **Description**: Map each Session 1 requirement to observable code and test evidence. Confirm that Session 2 work remains explicit rather than silently omitted.

#### Research Notes
- Key files: Original user requirements, approved spec, board acceptance criteria, verification output.
- Reusable code: AW-013 reviewed diff and test reports.
- Risks: Task-level passes can still miss an end-to-end requirement or custody boundary.

#### Execution Plan
- Files to create/modify: `.absolute-work/board.md` requirements matrix; regression artifacts only when a gap is found.
- Test files: Requirement-linked existing tests; new tests for any identified gap.
- Approach: Check every core acceptance criterion, exclusion, source revision, security boundary, and Docker behavior against concrete evidence.
- Acceptance criteria:
  - [ ] Every Session 1 criterion links to at least one passing test or inspected configuration assertion.
  - [ ] No excluded feature appears in the diff.
  - [ ] Session 2 requirements remain listed in Deferred Work.
  - [ ] Any discovered gap returns to execution as a visible board task before closure.
- Test cases: Protocol traceability; vault traceability; submission traceability; gateway traceability; Docker traceability; scope audit.

#### Verification
- Signals: PASS
- Traceability: all Session 1 core goals, protocol, vault, submission, gateway, Docker, security, and testing requirements MET.
- Exclusions: no legacy migration, multisig, contacts, QR scanning, fiat, swaps, native apps, extensions, node controls, full history, custom auth, mnemonic/HD, or upstream API changes found.
- Deferred evidence confirmed: UI/gateway wiring, node-profile selection UI, component/Playwright/QR/accessibility tests, user docs, publishing, and credential-revocation confirmation are explicit Session 2/release items.
- Core gaps requiring another task: none.
- Evaluator Score: N/A (validation task)
- Verdict: PASS  Iteration: 1/5

### AW-015: Run complete core project verification

- **Type**: test
- **Size**: M
- **Dependencies**: AW-014
- **Wave**: 9  **Run**: seq
- **Status**: done
- **Description**: Execute every configured core check in one clean verification pass. Record exact results before board closure.

#### Research Notes
- Key files: `package.json`, CI workflow, Compose files, board verification records.
- Reusable code: All prior task scripts and test fixtures.
- Risks: A clean combined run can expose ordering, resource, or cleanup failures hidden by isolated runs.

#### Execution Plan
- Files to create/modify: `.absolute-work/board.md` verification evidence; fixes only for discovered failures with regression tests.
- Test files: Complete configured suite.
- Approach: Run tests, differential fixtures, integration, Docker persistence, secret checks, lint, typecheck, and production build through package scripts. Repeat after any fix.
- Acceptance criteria:
  - [ ] Every configured script exits successfully without skipped failing tests or suppressions.
  - [ ] Docker and test cleanup succeeds after the full run.
  - [ ] Exact commands, outcomes, and test counts are recorded on the board.
  - [ ] Board is not marked completed until every signal passes and independent evaluation passes.
- Test cases: Full unit/component suite; differential suite; real-node integration; Docker persistence; secret scan; lint; typecheck; build.

#### Verification
- Signals: PASS
- Unit/component: 343/343 across 18 files
- Differential: 41/41 pinned CLI/core cases
- Funded integration: 3/3, real Compose node, confirmed payment, recreation
- Docker: 35/35 including image build and persistence recreation
- Lint: clean   Type Check: pass   Build: pass
- Secret Scan: PASS   Dependency Audit: 0 vulnerabilities
- Cleanup: zero helm-aw012 containers or volumes remain
- Evaluator Score: N/A (final verification task)
- Verdict: PASS  Iteration: 1/5

## Rollback Point

- **Pre-execution commit**: `f86f5287c97a49cb2d38f0cdfe3273eefabee3a3`
- **Recorded**: 2026-12-01T17:44:30Z, with clean working tree confirmed.
- **Existing user work**: `.github/skills` preserved in stash `wip before helm wallet rebuild`.
- **Local `.env` SHA-256**: `01ba4719c80b6fe911b091a7c05124b64eeece964e09c058ef8f9805daca546b`. Contents were not inspected.

## Execution Log

### Planning - 2026-12-01T17:17:50Z
- Spec approved by independent review at 5.0/5.0 and approved by user for decomposition.
- Scope split into core foundation and follow-up UI/release boards to respect task-size limits.
- No implementation has started.

### Wave 1 - 2026-12-01T17:44:30Z
- Clean rollback point recorded at `f86f5287c97a49cb2d38f0cdfe3273eefabee3a3`.
- AW-001 environment test failed RED on missing `.env` ignore protection.
- Index-only untracking and ignore changes turned the test GREEN without changing the local file checksum.
- Strict configs, Vitest, CI, and pinned Gitleaks checks passed. Semver-compatible audit fixes reduced all reported dependency vulnerabilities to zero.
- Initial evaluator PASS at 4.15/5.0 identified Vitest discovery and environment coverage gaps. Dedicated configs and five hermetic/real-repository tests resolved them; final evaluator PASS at 5.0/5.0.
- Wave 1 complete at 2026-12-01T17:55:25Z with combined test, lint, typecheck, build, secret-scan, and conflict checks passing.

### Wave 2 - 2026-12-01T17:56:00Z
- User approved AW-002 and AW-007.
- Parallel builders started with disjoint ownership: Helm codecs/types and vault cryptography.
- Both builder sessions stopped with workspace balance errors after writing tests only. Main context preserved those tests, implemented both modules sequentially, and corrected three test-fixture defects found during RED/GREEN.
- Added explicit lossless JSON dependency and hardened runtime object validation plus envelope preflight size checks.
- Combined signals: 63/63 tests, lint, strict typecheck, build, Gitleaks, and zero dependency audit findings pass.
- Independent reviews: AW-002 PASS at 100/100; AW-007 PASS at 98/100. All flagged correctness/API findings fixed before close.
- Wave 2 complete at 2026-12-01T18:53:06Z with no file conflicts.

### Wave 3 - 2026-12-01T18:53:06Z
- User approved AW-003 and AW-004.
- Parallel builders started with disjoint ownership: strict node client/schemas and transaction/address core.
- Both builders completed RED/GREEN with frozen independent address/sighash/signature/hash vectors and strict API error classification.
- Main context corrected BlockSummary version from u32 to source-defined u8.
- Independent reviews: AW-003 PASS at 97/100 final (89 initial); AW-004 PASS at 96/100 final (93 initial). All blocking classification, typed-input, plan-integrity, and hardening findings fixed.
- Wave 3 complete at 2026-12-01T19:14:26Z. Combined signals: 140/140 tests, lint, strict typecheck, build, Gitleaks, zero audit findings.

### Wave 4 - 2026-12-01T19:14:26Z
- User approved AW-005, AW-008, and AW-010.
- Shared `json-canonicalize` and `fake-indexeddb` dependencies installed before parallel work to avoid package conflicts.
- Three builders started with disjoint ownership: payment/fingerprints, vault persistence/locking, and gateway/server.
- Initial evaluator findings exposed critical stale-tab data loss, ineffective key zeroization, and DNS-rebinding SSRF. All were fixed with regression tests before acceptance.
- Independent final reviews: AW-005 PASS at 99/100; AW-008 PASS at 96/100; AW-010 PASS at 96/100.
- Wave 4 complete at 2026-12-01T20:21:20Z. Combined signals: 286/286 tests, lint, strict typecheck, build, Gitleaks, zero audit findings.

### Wave 5 - 2026-12-01T20:33:20Z
- User approved AW-006, AW-009, and AW-011.
- Parallel builders started: pinned Rust/CLI differentials, submission workflows, and Docker deployment.
- Tool checks: Cargo 1.97.1, Rust 1.97.1, Git 2.56.1, Docker Compose 5.8.0.
- Initial reviews exposed missing CI differential gating, submission liveness/recovery/state-write races, and deployment reproducibility gaps. All were fixed with regression coverage.
- Final reviews: AW-006 PASS at 100/100; AW-009 PASS at 96/100; AW-011 PASS at 95/100.
- Wave 5 complete at 2026-12-01T21:47:31Z. Combined signals: 343 unit, 41 differential, 34 Docker tests; lint, typecheck, build, Gitleaks, audit green.
- Release blocker recorded for Session 2: production UI still uses the legacy direct client and must be wired to the gateway before shipping.

### Wave 6 - 2026-12-01T21:47:31Z
- User approved funded real-node integration and persistence verification.
- AW-012 passed at 95/100 after fail-closed Docker automation, sanitized environments, restart-state predicates, and cleanup evidence.
- Wave 6 complete at 2026-12-01T22:56:06Z.

### Wave 7 - 2026-12-01T22:56:06Z
- Independent core audit found no major issues and nine minor hardening opportunities.
- Applied atomic confirmation updates, secret-buffer clearing, symlink-safe static files, typed stale-storage failures, secure ID fallback, CI audit/digest pinning, Compose capability drops, refreshed architecture docs, and removed divergence in activity predicates.
- AW-013 complete at 2026-12-01T23:01:44Z. All unit/lint/type/build/secret checks remain green.

### Wave 8 - 2026-12-01T23:01:44Z
- Independent traceability validation mapped every core requirement to code/test/config evidence.
- Verdict PASS: no core gap; exclusions absent; Session 2 and credential-revocation items are explicit.
- Component tests added explicitly to Session 2 deferred scope.
- AW-014 complete at 2026-12-01T23:05:35Z.

### Wave 9 - 2026-12-01T23:05:35Z
- Ran every configured core gate from the current tree.
- Unit 343/343, differential 41/41, integration 3/3, Docker 35/35, lint/typecheck/build PASS, Gitleaks PASS, audit 0.
- Docker images rebuilt; funded payment re-confirmed; persistence recreation passed; cleanup left no containers or volumes.
- AW-015 and Session 1 core complete at 2026-12-01T23:20:34Z.

## Deferred Work

### Session 2: Wallet UI and release

- Application shell, navigation, design tokens, and responsive layouts.
- Vault onboarding, locked screen, backup, restore, delete, and reset views.
- Account management and node-profile settings views.
- Send preparation/review, receive QR, activity, offline, and confirmation views.
- Component tests for every wallet view, in addition to Playwright user flows, QR decoding, cross-tab browser tests, and crash recovery through UI.
- Chromium, Firefox, Safari, Edge, mobile viewport, keyboard, screen-reader, contrast, reduced-motion, and 200% zoom checks.
- README and user docs for setup, arbitrary nodes, backup/recovery, upgrades, security limits, and troubleshooting.
- Optional versioned GHCR publishing workflow and release documentation.
- Full-spec requirements validation and final project verification.

### Explicit exclusions

- Legacy-state migration, multisig, contacts, QR scanning, fiat prices, swaps, native apps, browser extensions, node lifecycle controls, complete chain history, custom node authentication, mnemonic/HD standards, and upstream Helm API changes.

## Convergence Summary

### Files Changed

- Added 69 core files under `src/lib/{helm,vault,storage,workflows}`, `server/`, `docker/`, `scripts/`, and `tests/`.
- Added 78 new files overall, plus the test/build/Compose/CI configuration.
- Modified existing package, TypeScript, lint, Vite, README, environment, and agent guidance files.
- Restored unrelated `public/icons.svg` after review found it deleted outside task scope.

### Tests Added

- 343 unit/component tests across 18 files.
- 41 pinned CLI and Rust differential tests.
- 3 funded real-node integration tests.
- 35 Docker, Compose, image, entrypoint, and persistence tests.
- All final signals pass; dependency audit reports zero vulnerabilities.

### Key Decisions

- Browser-only custody with encrypted IndexedDB vault and no server signing.
- Pinned Helm wire behavior validated against both unmodified CLI and Rust core fixtures.
- Stateless fixed-route gateway with Host allowlisting, strict origin checks, bounded bodies/responses, and upstream-header stripping.
- Crash-safe persisted submission lifecycle with cross-tab locking and no automatic ambiguous retry.
- Dedicated pinned node in Compose, generated separate node key, immutable base images, persistent `/var/lib/helm` volume, loopback wallet, private node API.
- Full UI design, browser E2E, accessibility, release publishing, and docs polish split explicitly into Session 2 because the single-session task budget would otherwise be exceeded.

### Remaining Release Blockers

- The current `src/App.tsx` legacy UI is not wired to the new gateway/client and must not ship.
- Session 2 must add wallet views, component/Playwright/QR/accessibility coverage, complete user docs, and optional publishing.
- The user must confirm revocation of the credential found in Git history before release.
- No Git history rewrite was performed.

### Manual Test Steps

```bash
# Core verification
npm ci
npm run test
npm run test:differential
npm run test:docker
npm run test:integration
npm run lint
npm run typecheck
npm run build
npm run test:secrets
npm audit

# Deployment smoke
test -f .env || cp .env.example .env
docker compose up --build
curl http://127.0.0.1:8080/healthz
# open http://127.0.0.1:8080 after Session 2 wires the UI
docker compose down -v
```

Expected:

- Health returns `{"status":"ok"}`.
- Integration reports two bootstrap confirmations, a 10,000-unit payment confirmed, duplicate blocked, node identity/UTXO preserved.
- `.env` local checksum is unchanged and remains ignored/untracked.
- Docker reports zero remaining test containers/volumes after suites.

### Suggested Commit Message

```text
feat: rebuild Helm wallet core and deployment foundation

- add pinned Helm protocol, vault, workflows, and gateway
- add funded real-node, CLI differential, and Docker verification
- add secure Compose deployment with persistent dedicated node
- keep production wallet UI and release checks for the UI phase
```
