# Wallet performance design

Date: 2026-12-10
Status: design only. No implementation has been performed.

## 1. Goal and boundaries

Improve the user-felt performance of the browser wallet on a mid-range mobile device on 4G. The symptoms in scope are interaction lag, cold start, idle resource burn, and sync lag. The development loop (build, typecheck, test speed) is explicitly out of scope; typecheck is already ~7.5 s cold and the Vite build is ~0.66 s.

"Done" means beating a measured baseline, not hitting an invented absolute number. Each wave is measured against the **committed state of the previous wave** and reverted if it does not beat that prior-wave baseline; the original baseline is retained for the program-level report. Objective pass rule: the primary metric for a fixture must improve by **at least 20%** across **three consecutive runs**, with a **±10% noise band**; if run-to-run variance exceeds 10%, use five runs; the **median** must improve by at least 20% and the median absolute deviation must stay within ±10%. Fixture-to-metric mapping is in §4.1.

The boundary agreed for this work is **timing and caching may change; semantics may not**. The re-verify-before-broadcast sweep, one broadcast per submission, no auto-retry of `submission_unknown`, atomic revision-checked vault writes, the 1 MiB ciphertext cap, 600,000 PBKDF2 iterations, and keeping secrets in the browser are unchanged. Where a perf change could remove a documented behaviour, that branch was re-opened and settled explicitly (see §3, polling).

The deliverable of this design session is this document only. Implementation is a separate decision.

## 2. Evidence

Facts established from the codebase and a read-only reproduction of the production build:

| Finding | Evidence |
| --- | --- |
| One eager 545,241 B JS chunk (157,691 B gzip at `zlib.gzipSync` level 9) plus a lazy 129,945 B `jsQR` chunk (46,241 B gzip level 9); CSS is 46,171 B (9,178 B gzip level 9); all seven views are statically imported by `AppShell` | Measured from a read-only in-memory production build (`vite build` via JS API with `write: false`), reproduced from `package.json:8`; there is no `build` block in `vite.config.ts`. Eager imports: `src/app/AppShell.tsx:5-13`. Budget thresholds use the same level-9 method as §4.2 |
| The only dynamic `import()` in `src/` is the QR scanner | `src/features/send/ScanAddressDialog.tsx:144` |
| `qrcode` (~49 KB pre-minify) is eagerly imported for Receive only | `src/features/receive/qr.ts:1` |
| The static server sends no compression, no `Cache-Control`, no ETag and no 304 handling | `server/index.ts:224-250` |
| No bundle-size budget and no performance instrumentation exist anywhere | absent from `package.json`, `vite.config.ts`, CI, `src/`, `server/` |
| Confirmation polling treats `submitted`, `confirmed`, `orphaned` and `submission_unknown` as trackable and issues one sequential status request per record on every tick | `src/lib/storage/activity.ts:21-28`, `src/lib/workflows/activity.ts:142-164` |
| The poller delay is the *minimum* across records, so one recent payment pins everything at 10 s | `src/lib/workflows/activity.ts:305-320` |
| Confirmed → orphaned and falling confirmation counts are supported and surface a reorg warning | `src/lib/workflows/activity.ts:225-245`, `:278-280`; `docs/plans/2026-12-09-helm-v023-wallet-api-design.md:463` |
| There is no batch status endpoint and no since-height filter; `/info` exposes `tip_height` | gateway route table in `server/gateway.ts`; `src/lib/helm/schemas.ts:17-18` |
| A send can perform up to ~5 full UTXO sweeps, each paging every address at `limit=1000` and rewriting the whole `utxos[]` array to IndexedDB | `useSendDraft.ts:580,783`, `fees.ts:116`, `submission.ts:417`, `wallet.ts:252-253,300-343,387-401` |
| Every mounted `useAccountBalance` does a full `activity.list()`; `cache.list()` clones every stored UTXO array | `useAccountBalance.ts:66-111`, `db.ts:641-643,768-770` |
| PBKDF2(600k) is re-derived on every vault write, with 3+ full ciphertext encode/decode passes per commit | `crypto.ts:12,232-257`, `service.ts:861-899`, `db.ts:556-585` |
| One `AppContext` has a 40+ entry dependency array, no `React.memo` exists, every `Amount` row subscribes, and activity rows are unvirtualized | `providers.tsx:841-940`, `Amount.tsx:59`, `ActivityView.tsx:204-404` |
| Each `RelativeTime` owns a 30 s interval and builds a fresh `Intl.RelativeTimeFormat` per render | `RelativeTime.tsx:16-17`, `time.ts:25,50-65` |
| A new `HelmClient` is built at each call site; no coalescing or request cache exists | `providers.tsx:256,733,790`, `useSendDraft.ts:609,790`, `useAccountBalance.ts:261` |
| Boot blocks on `recoverAbandonedSubmissions` before setting `ready`, and reads the accounts store twice | `providers.tsx:261-275,296,318`, `service.ts:464-473` |
| The backup reminder re-decodes and re-serializes the whole vault envelope on Home mount and on every sync message | `service.ts:660-685`, `HomeView.tsx:204-238` |

## 3. Decisions

| Topic | Decision |
| --- | --- |
| Target | Mid-range mobile, 4G, CPU and network throttled. Fixes desktop for free. |
| Evidence | In-repo throttled harness only; no real-phone testing. On demand, not in CI. |
| Baseline | Measured before any change; each wave is gated against the committed previous-wave state, original retained for the program report. |
| Gate metrics | Cold start, idle resource burn, interaction smoothness. Sync lag is measured but non-blocking. |
| Change boundary | Timing and caching only, except where explicitly re-opened below. |
| Static delivery | Fix the shipped server regardless of any reverse proxy. Precompress at build; immutable cache headers for hashed assets, `no-cache` on `index.html`. |
| Code splitting | Split only heavy leaf features: lazy-load `qrcode` into Receive; `jsqr` is already lazy. Do not split every route. |
| Size gate | Dependency-free script in CI comparing emitted gzip sizes to committed thresholds. |
| Dependencies | Prefer removal; a new dependency must delete more code than it adds and have no crypto or protocol role. |
| Polling | Fast tier (10 s) for `submitted`, `submission_unknown`, `orphaned` at any age, and for `confirmed` records whose `updatedAt` is less than 5 min old. Confirmed records at least 5 min old enter a slow tier with half-open steps 60 s → 180 s → 600 s → 900 s. The minimum-delay pinning is removed. Reorg detection is preserved with up to 15 minutes of added detection latency. |
| Tip gating | Do **not** skip polling based on `tip_height`: no reorg-depth guarantee is documented, so that would trade correctness for cost. |
| Re-opened decision | Freezing settled records was initially chosen, then withdrawn when the fact-check showed confirmed → orphaned is a supported feature. Removing it would cross the semantics boundary. |
| Send path | Fee suggestion and prepare share one short-TTL sweep; the refetch-and-verify sweep before signing and broadcast stays fresh and uncached. Skip redundant IndexedDB writes when the UTXO set is unchanged. |
| Vault key | Derive once per unlock, hold the `CryptoKey` in memory for the unlocked session, drop and zeroize on lock. Iterate count and ciphertext cap unchanged. |
| Boot | Render the vault gate as soon as vault status is known; run submission recovery in parallel; keep Send disabled until recovery completes. |
| Render | Split `AppContext` into narrower contexts, memoize row components, use one shared clock and a cached `Intl.RelativeTimeFormat`, memoize derived list counts. No windowing yet. |
| Freshness UI | Show explicit last-updated time and reuse the existing header refresh control; retune the 3-minute stale threshold so a backed-off idle wallet does not look broken. Follow `ui-craft` discovery when implementing this UI, using existing project tokens. |
| Docs | This design doc plus `docs/user-guide.md`, `docs/troubleshooting.md`, and `docs/security.md` for the vault key lifetime. |
| Ship shape | Incremental waves, cheap wins first, each measured and reverted if it does not beat baseline. |

## 4. Design

### 4.1 Measurement harness

Add an on-demand script (working name `npm run test:perf`) driven by Playwright with a throttled mid-range mobile CPU and 4G network profile, using the deterministic `tests/e2e/stub-node.ts` as the node. Do not change the existing `test:e2e` configuration; this harness gets its own config and is not part of CI because timing on shared runners is noisy.

Two deterministic fixtures with fixed seeds:

- **typical** — 3 accounts, 60 UTXOs, 40 activity records (2 `submitted` at −30 s, 1 `orphaned` at −2 min, 3 `confirmed` at −1/−10/−45 min, remaining 34 `confirmed` spread from −1 h to −10 days), 0 ms injected node latency;
- **heavy** — 8 accounts with 4 derived addresses each, 2,000 UTXOs, 500 activity records (4 `submitted` at −30 s, 2 `orphaned` at −1 min, 8 `confirmed` under −5 min, 100 `confirmed` at −4 h to −14 days, remaining `confirmed` spread across the 60/180/600 s buckets), 150 ms injected latency per upstream request. The heavy fixture proves the poller, storage and list fixes; the typical fixture guards the common case.

The harness installs Playwright's virtual clock and advances it 15 minutes during the idle scenario. It asserts that the schedule contains every delay value (10,000 / 60,000 / 180,000 / 600,000 / 900,000) and that slow-tier records are actually polled at their due offsets; otherwise the idle-burn gate is invalid.

Record a baseline before any change. Each wave re-runs the harness on both fixtures and reports:

- **cold start** (gate on **typical**; heavy recorded): bytes transferred, first contentful paint, time to a usable screen (vault gate interactive), on a cold cache;
- **idle burn** (gate on **heavy**; typical recorded): requests per minute, CPU and main-thread activity over **five minutes of a visible idle tab followed by one minute hidden**;
- **interaction smoothness** (gate on **heavy**; typical recorded): long tasks and total blocking time while typing in the send view, switching tabs, and scrolling a long activity list;
- **sync lag** (measured, non-blocking, both fixtures): time from a node-side change to the UI reflecting it.

Pass rule from §1 applies to the gating fixture only.

### 4.2 Static delivery

- Add a build step that emits `.br` and `.gz` next to hashed assets; serve the right variant by `Accept-Encoding` in `server/index.ts`. Precompression keeps per-request CPU at zero on a small VPS.
- Hashed assets get long-lived immutable `Cache-Control`; `index.html` stays `no-cache` so a new build can be discovered.
- Lazy-load `qrcode` behind the Receive view. `jsqr` is already lazy.
- Add a dependency-free CI check at `scripts/check-bundle-size.mjs`. It enumerates `dist/assets/*.js` and `*.css` directly (no Vite manifest is emitted today), computes each file's gzip byte length with `node:zlib` `gzipSync(bytes, { level: 9 })`, sums per extension, and fails when either sum exceeds thresholds committed in `scripts/bundle-budget.json`. Thresholds are seeded from the measured baseline. Enumeration order is sorted by filename for deterministic output.

### 4.3 Polling and refresh

Already shipped (baseline, not new work): the poller pauses while the tab is hidden (`activity.ts:376-379,462-479`), and uses 10 s until 5 minutes after submission, then 60 s (`activity.ts:18-20,292-302`). It is also not constructed while the vault is locked (`providers.tsx:765-773`).

New work:

- Introduce one shared `HelmClient` with in-flight coalescing and a short TTL for idempotent reads (`/info`, fees), so concurrent callers share a request.
- Keep the existing 10 s fast tier, and extend the slow side from a flat 60 s to the exact steps below. Change the age basis from `createdAt` to `updatedAt` so a confirmation change restarts the fast window; this is a timing change, not a status-semantics change.
- Authoritative tier mapping for all four trackable statuses (`storage/activity.ts:21-26`), with `age = now - updatedAt` and **fast precedence** (a confirmation change restarts the fast window):
  - `submitted`, `submission_unknown`, `orphaned` → **10,000 ms at any age**;
  - `confirmed` → **10,000 ms when `age < 5 min`**, else, with half-open intervals: `5 min ≤ age < 30 min → 60,000 ms`; `30 min ≤ age < 120 min → 180,000 ms`; `120 min ≤ age < 240 min → 600,000 ms`; `age ≥ 240 min → 900,000 ms`.
- Replace the global-minimum schedule in `nextConfirmationPollDelay` (`activity.ts:304-320`) with **per-record due scheduling**. `ConfirmationSchedule` gains `dueAt` (last-checked time plus that record's delay); `ActivityPoller` keeps an in-memory `Map<recordId, dueAt>` seeded from `updatedAt` and reset on construction, unlock and node-profile change. The timer wakes at the earliest due time, and `refreshConfirmations` receives an optional due-record id set so a tick polls only records whose `dueAt <= now`. A fast record therefore no longer forces every old confirmed record to 10 s. This changes only which reads happen when, not how status results are interpreted.
- Keep polling confirmed records. The node can report confirmed → orphaned and falling counts, and the wallet deliberately surfaces a reorg warning; freezing settled records would remove that. The accepted cost is up to fifteen minutes of added detection latency on old payments.
- Add a lock check to the poller's visible-state gate so locking mid-session stops it without waiting for component teardown. Coalesce the `focus`, `pageshow` and `visibilitychange` refresh triggers so one visible transition does not trigger duplicate full effect runs.
- Render cached data immediately and revalidate in the background. Add a last-updated indicator and reuse the existing header refresh control; retune `STALE_AFTER_MS` so backoff does not produce a permanent stale badge.
- No server-side change to the API shape: there is no batch status endpoint and no since-height filter to exploit. Cost is reduced both by per-record frequency and by polling only records that are due, so a tick no longer issues one request per historical record.

### 4.4 Send path

- Scope a short-lived, in-memory sweep result to a single send draft. Fee suggestion and review prepare share it; the TTL is short (seconds) and is invalidated on profile or node change, so a plan can never be prepared against a stale node's UTXOs.
- The `refetchAndVerifyPlan` sweep immediately before signing and broadcast remains unconditional and uncached. This is a security invariant.
- Write the `utxos[]` array to IndexedDB only when the set actually changed, avoiding a full structured clone and commit on every refresh, fee suggestion, prepare, and submit.

### 4.5 Vault and crypto

- Derive the vault key once on unlock, keep the `CryptoKey` in memory while unlocked, and zeroize it on lock (including cross-tab lock). Keep 600,000 iterations, the 1 MiB ciphertext cap, and atomic revision-checked writes exactly as they are.
- Remove the redundant `serializeVault` / `normalizeEnvelope` passes in `VaultRepository.replace`.
- Make the backup-reminder check hash the stored ciphertext directly instead of decoding and re-serializing the whole envelope.
- Document the key lifetime in `docs/security.md`.

### 4.6 Boot

- Render the vault gate as soon as vault status is known; start `recoverAbandonedSubmissions` concurrently and disable Send until it completes. Recovery still runs exactly once under its Web Lock and never retries an ambiguous outcome.
- Add an injectable `recoveryGate: Promise<void>` option to `AppProviders`, defaulting to an already-resolved promise. The perf and E2E harnesses supply a deferred promise to make the boot ordering deterministic; production behaviour is unchanged.
- Remove the duplicate accounts-store read at boot.
- Leave the IndexedDB migrations unchanged; their cache-store rewrite is a one-time upgrade cost, not a steady-state one.

### 4.7 Render and storage

- Split `AppContext` into a few narrower contexts (session, profiles, balances, activity) so a balance version bump does not re-render every consumer.
- Memoize row components including `Amount` and `AddressMark`; memoize derived counts in `ActivityView`.
- Replace per-row `RelativeTime` intervals with one shared clock and one cached `Intl.RelativeTimeFormat`. Stop relative-time timers when hidden.
- Share one balance/activity snapshot across the multiple mounted `useAccountBalance` instances instead of repeating a full `activity.list()` per instance. Add and use the existing but unused IndexedDB indexes where a scoped query is sufficient; never replace a correctness-preserving full scan with an unindexed assumption.
- Do not virtualize the activity list yet. If the heavy fixture still shows long tasks while scrolling, add windowing as a later wave; it changes scroll and accessibility behaviour and should be justified by measurement.

### 4.8 User-facing changes

- Last-updated display and a manual refresh affordance, reusing the existing header refresh control and following the project's established UI patterns.
- Updated freshness language in `docs/user-guide.md` and `docs/troubleshooting.md`, including the up-to-15-minute detection delay for old confirmed payments.

### 4.9 Architecture

```
browser
  AppShell / views (narrow contexts, memoized rows)
    -> app-wide services (providers.tsx): one shared HelmClient, one activity poller
    -> workflows: confirmation (two tiers), send draft (one shared sweep), submission (unchanged)
    -> repositories (IndexedDB): shared balance snapshot, unchanged-write skip
    -> VaultService: key derived once, held until lock; encrypted envelope unchanged
  same-origin /api/helm -> server/gateway.ts -> pinned node
server/static
  dist hashed assets + .br/.gz -> static handler (Accept-Encoding, immutable cache headers)
measurement
  npm run test:perf (Playwright, throttled) + CI size gate (dependency-free script)
```

No new runtime dependency. No node connection from browser code. No change to the fixed gateway route table.

### 4.10 Components

| Component | Responsibility | Proposed path |
| --- | --- | --- |
| Perf harness | Throttled cold-start, idle and interaction measurements on typical/heavy fixtures | `tests/perf/perf.spec.ts`, `playwright.perf.config.ts`, `scripts/test-perf.mjs` |
| Size gate | Fail CI when emitted gzip chunk sizes exceed committed thresholds | `scripts/check-bundle-size.mjs` |
| Precompress step | Emit `.br`/`.gz` for hashed build assets using `node:zlib` | `scripts/precompress.mjs`, `package.json` `build` |
| Static asset handler | Serve compressed variant, set immutable/no-cache headers | `server/index.ts` |
| Receive QR loader | Lazy-load `qrcode` from Receive view | `src/features/receive/qr.ts`, `src/features/receive/ReceiveView.tsx` |
| Shared client | One `HelmClient`, in-flight coalescing, short TTL for idempotent reads | `src/app/providers.tsx`, `src/lib/helm/client.ts` |
| Two-tier poller | Fast in-flight tier, aging slow tier for confirmed records | `src/lib/workflows/activity.ts` |
| Shared sweep | Short-TTL sweep shared by fee suggestion and prepare; verify stays fresh | `src/features/send/useSendDraft.ts`, `src/lib/workflows/wallet.ts` |
| Unchanged-write skip | Avoid IDB commit when UTXO set identical | `src/lib/workflows/wallet.ts`, `src/lib/storage/db.ts` |
| Session key cache | Hold derived `CryptoKey` until lock, zeroize on lock | `src/lib/vault/crypto.ts`, `src/lib/vault/service.ts`, `src/lib/vault/lock.ts` |
| Commit-path trim | Remove redundant envelope encode/decode passes | `src/lib/storage/db.ts`, `src/lib/vault/crypto.ts` |
| Boot gate | Show vault gate before recovery finishes; disable Send until done | `src/app/providers.tsx`, `src/app/AppShell.tsx`, `src/features/send/SendView.tsx` |
| Narrow contexts | Split `AppContext` into session/profiles/balances/activity | `src/app/appContext.ts`, `src/app/providers.tsx`, consumers |
| Shared clock | One interval and one cached `Intl.RelativeTimeFormat` | `src/app/time.ts`, `src/app/RelativeTime.tsx` |
| Shared snapshot | One balance/activity read shared across hook instances | `src/features/accounts/useAccountBalance.ts`, `src/features/activity/useWalletActivity.ts` |
| Freshness UI | Last-updated display, existing refresh control, retuned stale threshold | `src/app/AppShell.tsx`, `src/features/home/HomeView.tsx` |
| Docs | User, troubleshooting, security updates | `docs/user-guide.md`, `docs/troubleshooting.md`, `docs/security.md` |

### 4.11 Data model

No IndexedDB schema version change. Existing stores and encrypted envelope format stay as-is. New state is process-local:

```ts
type PollingTier = 'fast' | 'slow'

interface ConfirmationSchedule {
  tier: PollingTier
  delayMs: number        // 10_000 | 60_000 | 180_000 | 600_000 | 900_000
  recordId: string
  ageSource: 'updatedAt' // single age basis for every tier decision
  dueAt: number          // lastCheckedAt + delayMs; earliest due drives the timer
}

interface SweepCacheEntry {
  accountId: string
  nodeProfileId: string
  fetchedAt: number
  utxos: WalletOutputEntry[]
}

interface FreshnessView {
  fetchedAt: number | null
  staleAfterMs: number
  refresh: () => void
}
```

`SweepCacheEntry` is keyed by account **and** node profile. A profile switch, node change, vault lock, or plan invalidation clears it. It is never persisted. `FreshnessView` is display-only; it never gates a security check.

### 4.12 Interfaces / API surface

Proposed signatures; exact names follow existing module style:

```ts
// src/lib/helm/client.ts — created once in providers
export function getSharedHelmClient(nodeUrl: string): HelmClient
// idempotent reads coalesced by URL+node; POST never coalesced

// src/lib/workflows/activity.ts — age basis is updatedAt everywhere
type PollRecord = Pick<ActivityRecord, 'status' | 'updatedAt'>
export function isFastTier(record: PollRecord, now?: number): boolean
export function confirmationPollDelay(record: PollRecord, now?: number): number
export function confirmationSchedule(
  records: readonly ActivityRecord[],
  lastChecked: ReadonlyMap<string, number>,
  now?: number,
): ConfirmationSchedule[]   // includes dueAt per record
export function nextConfirmationDueAt(
  schedule: readonly ConfirmationSchedule[],
): number | null   // earliest dueAt; replaces nextConfirmationPollDelay
export async function refreshConfirmations(options: {
  // ...existing fields (activity.ts:123-125)
  dueRecordIds?: ReadonlySet<string>  // when present, only these records issue status reads
}): Promise<RefreshConfirmationsResult>

// src/lib/workflows/wallet.ts — existing positional signature kept (wallet.ts:288-292);
// the cache is an additive optional argument, so all callers keep compiling
export async function readAccountBalance(
  client: Pick<WalletHelmClient, 'getAddressUtxos'>,
  addresses: readonly { address: Hex32; data: Hex32 }[],
  signal?: AbortSignal,
  options?: { sweep?: SweepCacheEntry | null; forceFresh?: boolean },
): Promise<BalanceBreakdown>
// fees.ts:116 passes no options (fresh); prepare passes { sweep };
// refetchAndVerifyPlan passes { forceFresh: true } and never reads the cache

// src/lib/vault/service.ts — key cache internal to service
// derive on unlock; drop + zeroize on lock; no public key exposure
```

Static server contract: for `dist/assets/<name>.<hash>.<ext>`, serve `.br` when `Accept-Encoding` includes `br`, else `.gz` when present, else raw. Set `Cache-Control: public, max-age=31536000, immutable` on hashed assets; `Cache-Control: no-cache` on `index.html`. API responses keep `cache-control: no-store`.

### 4.13 Error handling

| Failure | Behaviour |
| --- | --- |
| Sweep TTL cache stale after node/profile switch | Cache keyed by profile; switch clears it; prepare re-fetches. Never prepare against another profile's UTXOs. |
| Cached balance unavailable | Render no cached value; show loading; revalidate. Never invent a balance. |
| Sweep fetch fails | Propagate typed error; draft stays editable; no broadcast. |
| Rate limit during confirmation poll | Honour `Retry-After` as today; slow tier does not remove this. |
| Confirmed → orphaned or lower count detected in slow tier | Commit change under existing compare-and-put with epoch bump; reorg warning unchanged. |
| Hidden tab / locked vault | No polling; no timers; in-flight scheduled poll cancelled. |
| Recovery in parallel with user action | Send disabled until recovery completes; recovery still runs once under its Web Lock. |
| Zeroize on lock | Key cache dropped; subsequent action requires unlock. |
| Compression artifact missing | Serve raw asset; never fail static request. |
| Size gate fails | CI fails; fix or re-measure threshold with evidence, never suppress. |

## 5. Wave order

Each wave is measured against the committed state from the previous wave (Wave 0 baseline for Wave 1) and kept only if it beats it. The original baseline stays in the harness report.

0. Capture baseline; add the perf harness, typical and heavy fixtures, and the dependency-free CI size gate.
1. Server precompression and cache headers; lazy `qrcode`.
2. Shared client with coalescing, two-tier polling and backoff, hidden/locked pause, freshness UI and its docs.
3. Send-path sweep sharing and unchanged-write skip.
4. Boot gate rendering, parallel recovery, duplicate reads, shared snapshot and storage scans.
5. Vault key caching and envelope-pass removal, with `docs/security.md`.
6. Context split, memoized rows, shared clock, and measurement-led decision on windowing.

### 5.1 Testing strategy

| Level | Cases |
| --- | --- |
| Unit (`npm run test`) | Exact `confirmationPollDelay` outputs, with `now = 12:00` and `updatedAt` as the only age input: `submitted`, `orphaned`, `submission_unknown` at any age → 10,000; `confirmed` updated 11:58 (2 min) → 10,000; 11:50 (10 min) → 60,000; 11:20 (40 min) → 180,000; 09:30 (150 min) → 600,000; 08:00 (240 min) → 900,000. Boundary asserts: exactly 5 min → 60,000; exactly 30 min → 180,000; exactly 120 min → 600,000; exactly 240 min → 900,000. `confirmationSchedule` returns one entry per trackable record with `ageSource: 'updatedAt'`; a record `createdAt` 08:00 but `updatedAt` 11:58 is fast. `nextConfirmationDueAt` over 500 confirmed records updated 08:00 plus one `submitted` record updated 11:58 returns the fast record's `dueAt`; `refreshConfirmations` with that due set issues exactly one status request, not 501, and the next timer wake is the confirmed records' `dueAt`. `unknown` status never regresses an accepted record; confirmed→orphaned and a decreased count still commit with a reorg warning. Sweep cache is keyed by `(accountId, nodeProfileId)` and cleared on profile switch; `forceFresh` ignores and does not populate it; unchanged UTXO set performs zero `cache.put` calls. Key derived once across three commits and zeroized on lock; envelope passes reduced with byte-identical ciphertext. `qrcode` absent from the initial chunk; static handler serves `.br` > `.gz` > raw and sets the exact header strings. |
| Component (`npm run test`) | Narrow contexts: bumping `balanceVersion` re-renders no unrelated view; memoized rows do not re-render on unrelated context change; `RelativeTime` creates exactly one interval for N rows; freshness UI shows last-updated text and invokes the existing refresh handler; Send is disabled while `recoveryGate` is pending. |
| E2E (`npm run test:e2e`, existing config unchanged) | Inject a deferred `recoveryGate` promise into `AppProviders` in the harness; assert vault gate is interactive while the gate is unresolved, then assert Send enables after resolution. Two-tab flow broadcasts once; reorg warning still appears; locking mid-session stops polling; node switch invalidates prepared plan. |
| Perf harness (`npm run test:perf`, on demand) | Both fixtures before and after each wave; three runs per fixture, five if variance >10% (median pass rule from §1); gate metrics per §4.1; sync lag recorded only; asserts seeded statuses/ages and that all five delay values plus slow-tier due polls occur under the virtual clock. |
| CI gate | `node scripts/check-bundle-size.mjs` fails on a deliberately oversized threshold fixture and passes on the committed baseline; asserts sorted file enumeration. |

No test is skipped or suppressed to pass a check. Tests are written before implementation for each task.

## 6. Invariants preserved

- Passwords, private keys and signing stay in the browser; no key material or signed payloads in logs or activity records.
- Amounts remain `bigint` with `src/lib/helm/json.ts`; hex remains strictly validated.
- Exactly one broadcast per submission; `submitting` persisted before broadcast; ambiguous outcomes stay `submission_unknown` and are never auto-retried.
- Atomic, revision-checked vault writes and the 1 MiB ciphertext cap.
- Current-UTXO search remains the only balance source; no claim of complete chain history.
- Node labels remain user-assigned; no implied cryptographic identity.

## 7. Open unknowns

These are not design decisions; they are inputs the harness is meant to supply or facts the repo does not contain:

- Real-world UTXO counts per address and realistic activity-history length.
- Actual PBKDF2 wall time on the target device.
- Real node latency and rate limits under load.
- Browser timer throttling behaviour for hidden tabs.
- Whether the heavy fixture justifies windowing after the render changes land.

## 8. Decision log

| Decision | Options considered | Chosen | Rationale |
| --- | --- | --- | --- |
| Definition of performance | cold start, interaction, send latency, sync lag, resource burn, dev loop | cold start + interaction + resource burn + sync lag | These are user-felt; dev loop out of scope (typecheck 7.5 s, build 0.66 s). |
| Success criteria | absolute targets, relative baseline, subjective | beat measured baseline | Proves improvement without inventing absolute numbers. |
| Target device | desktop localhost, all cases, mid-range mobile 4G | mid-range mobile 4G | Worst realistic case; fixes desktop for free. |
| Change boundary | presentation only, timing/caching only, semantics allowed | timing/caching only | Protocol invariants are load-bearing. |
| Evidence | in-repo harness + real phone, harness only, real device only | harness only | Reproducible and checkable in CI-adjacent tooling. |
| Freshness | adaptive + stale-while-revalidate, fixed SWR, slower polling, manual only | adaptive + SWR | Fixes sync lag and resource burn without hiding freshness. |
| Static caching | cache headers + splitting, service worker, nothing | cache headers + splitting first | No SW update complexity for a wallet. |
| Route splitting | all non-home routes, heavy leaves only, none | heavy leaves only | qrcode is the avoidable eager cost; tab switches stay instant. |
| Server delivery | fix server, proxy handles it, compression only | fix server regardless | Shipped artifact must not depend on a proxy for 3.5x bytes. |
| Compression | precompress, on-the-fly, compression only | precompress at build | Zero per-request CPU on small VPS. |
| Size gate | dependency-free, size-limit, none | dependency-free | Matches remove-only dependency preference. |
| Dependencies | remove-only, additions pay rent, free rein | additions pay rent | Shrinks bundle without freezing design. |
| Ship shape | incremental measured, one change, plan only | incremental measured | Easy bisect, low regression risk. |
| Settled polling | freeze settled, two pollers, fix pinning only | slow tier with age-based backoff | Confirmed → orphaned is supported; freezing removes behaviour. |
| Tip gating | gate on `tip_height`, no gating | no gating | No documented reorg-depth guarantee. |
| Slow-tier delay | fixed 5 min, age-based to 15 min, focus-only | age-based to 15 min | Lowest idle cost; accepted detection latency stated in docs. |
| UTXO sweeps | share early only, skip writes only, share everything | share early, verify stays fresh | Preserves re-verify-before-broadcast invariant. |
| Vault key | cache while unlocked, cut envelope passes only, both | cache while unlocked + cut passes | Largest account-edit win; same exposure class as decrypted vault. |
| Boot | render gate early, trim reads only, defer to unlock | render gate early, recovery parallel | Faster usable screen; Send blocked until recovery done. |
| Render | split context + memo, plus windowing, cap list | split context + memo, no windowing yet | Windowing changes a11y/scroll; only if harness proves need. |
| Refresh/client | shared + backoff, shared only, backoff only | shared + backoff | Removes duplicate work and idle burn together. |
| Harness scope | two fixtures, heavy only, typical only | typical + heavy | Proves fixes without regressing common case. |
| Harness in CI | on demand, both in CI, neither | on demand; size gate in CI | Timing on shared runners is noisy. |
| Freshness UX | last-updated + manual, current stale UI, no new UI | last-updated + manual | Makes backoff honest and controllable. |
| Sync lag metric | measure non-blocking, gate, drop | measure non-blocking | Keeps gate narrow while proving symptom improved. |
| Docs | design + user + trouble + security, design only, design + user | design + user + trouble + security | Key lifetime is a vault-handling change. |
| Board tracking | gitignored, git-tracked | gitignored | Board is local working state. |
| Board scope | first sub-project, whole program | whole program (user override) | Exceeds ~15 M-task budget; tracked as explicit deviation. |

## 9. Status

Phase 2 spec written and submitted for independent review. No implementation code, configuration, or user documentation has been changed yet. Implementation requires a separate go-ahead.
