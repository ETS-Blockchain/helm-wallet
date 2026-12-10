# Pin Helm v0.2.3 and adopt the wallet API read surface

- Status: Approved — spec gate passed 2026-12-09
- Date: 2026-12-09
- Issue: [ETS-Blockchain/helm-wallet#4](https://github.com/ETS-Blockchain/helm-wallet/issues/4)
- Pinned API: Helm `v0.2.3`, commit `8b73c52b6f42b9fa6ea41b6012f209a6bda60f88`
- Working branch: `feat/mempool-activity`
- Superseded for connection and quarantine behavior by
  `docs/adr/0002-pin-helm-info-health.md` (Helm commit `6d695d0…`).

## 0. Issue amendment (required with spec approval)

Issue #4 story 8 and its integration scenario say an identical rebroadcast after
mining and confirmation must be treated as success. Pinned v0.2.3 cannot do
that: the mempool detects duplicates only while the transaction is pending.
Mining removes it and spends its inputs, so a later rebroadcast returns
`422 invalid_transaction`.

This spec amends story 8 to:

> An identical rebroadcast **while the payment is pending** is success. After
> confirmation, a rebroadcast is a definitive `422 invalid_transaction`; the
> wallet never offers it.

Approving this spec records that amendment. The issue owner should apply the
same wording to issue #4. Board A must not start until the amendment is
accepted.

Acceptance record: approved by the issue owner at the spec gate on 2026-12-09.
Issue #4 wording update is pending in GitHub; this spec is the execution
authority until the issue body is edited.

## 1. Problem

The wallet targets a pre-0.2.3 Helm node. Its reads cannot answer whether an
output is committed to a pending payment, whether a confirmed payment is still
canonical, whether the node is healthy or quarantined, or what fee the network
suggests. The wallet compensates with output search, a confirmation poll, and a
zero-fee default. That produces wrong balances, false confirmations, mislabelled
reorgs, and incorrect submission outcomes.

This change pins the wallet to Helm v0.2.3, adopts the wallet-facing read
surface, and removes the retired reads so stale assumptions cannot return. Keys,
planning, review, and signing stay in the browser.

## 2. Goals

- Balance and Spendable Balance are distinct and truthful.
- Coin selection never consumes a mempool-spent or V2/V3 output.
- Confirmation and orphan state come from the canonical status route.
- Duplicate broadcasts while pending are success; conflict and invalid
  transactions are definitive rejections; only genuinely ambiguous failures stay
  unknown.
- The bundled node is reachable only through the Compose network, accepts
  gateway traffic without spurious throttling, and relays valid zero-fee
  transactions.
- A quarantined node is a distinct state with a manual reindex path, not a
  generic error.
- The app keeps its existing UI system and accessibility bar.

## 3. Non-goals

- Node-side planning, validation, or sighash.
- Full transaction lookup, address summaries, block summaries, mempool stats,
  per-transaction mempool lookup, peer listing/dialing, OpenAPI, version gates.
- Token auth, node CORS for browsers, or exposing the node API.
- Address history, spent-output archival, UTXO reservations, block-by-height.
- Spending V2/V3 outputs or multisig flows.
- Store rollback or automatic reorg recovery.
- Automatic reindex, data deletion, fee payment, or broadcast retry.
- Key custody, signing, vault format, or transaction construction changes.

## 4. Runtime pin and node profile

### 4.1 One immutable commit

`8b73c52b6f42b9fa6ea41b6012f209a6bda60f88` is authoritative; `v0.2.3` is a
display label. Board A updates the runtime pin, oracle constants, Docker tests,
and `AGENTS.md` pins in one wave:

- `compose.yaml` node build arg and frontend build arg
- `docker/helm-node/Dockerfile` default `HELM_COMMIT`
- `docker/frontend/Dockerfile` default `HELM_COMMIT`
- static Docker tests
- the differential oracle constant in `tests/differential/helm-source.ts`
- integration constants and call sites in `tests/integration/`
- `AGENTS.md` runtime and oracle pin citations

Board B validates and repairs the differential/integration oracles against the
new commit, and updates prose documentation and historical design-doc citations.
Runtime, oracle constants, and AGENTS pins never sit at different commits once
Board A's pin task lands; `tests/docs/pin-consistency.test.ts` asserts it. Prose
docs may lag until Board B; that lag is explicit, not accidental.

The wallet assumes a node at or above v0.2.3. The node exposes `GET /version`,
but the wallet does not adopt it, gate on it, or parse it. A pre-0.2.3 node fails
at `/health` or `/addresses/.../utxos` and surfaces as incompatible, never as a
zero balance.

### 4.2 Bundled node

`compose.yaml` sets:

```yaml
environment:
  HELM_API_BIND: "0.0.0.0"
  HELM_API_CORS_ORIGINS: ""
  HELM_API_RATE_LIMIT_PER_MIN: "1200"
  HELM_MIN_RELAY_FEE_RATE: "0"
```

- The API stays on the private Compose network via `expose`, never `ports`.
- The browser has no CORS path to the node.
- The rate limit stays active with 10x headroom for the gateway's single source
  address. `0` is not used.
- The zero relay floor is product policy for a node that serves one wallet. It
  depends on the API remaining unpublished. Documentation records that
  dependency and the reindex path.
- The Compose healthcheck and the node image `HEALTHCHECK` both use `/health`
  and treat a quarantined `503` with `needs_reindex: true` as “process alive,
  degraded”, not as a failed container. `wallet` uses
  `depends_on: service_started` rather than `service_healthy`, so a quarantined
  node can start the wallet and show the reindex banner.
- The ledger volume is preserved. Quarantine never deletes data automatically.
  Recovery is documented: stop the node, delete only `index.db`, restart, and
  resync from peers.

```yaml
healthcheck:
  test:
    - CMD-SHELL
    - >
      curl --fail --silent http://127.0.0.1:3333/health >/dev/null ||
      curl --silent http://127.0.0.1:3333/health | grep -q '"needs_reindex":true'
```

The same command replaces the Dockerfile `HEALTHCHECK`; `tests/docker/images.test.mjs`
asserts both.

### 4.3 Image version

The frontend image carries:

- `ARG HELM_VERSION=0.2.3`
- `ENV HELM_VERSION`
- `org.opencontainers.image.version`
- startup display in `server/index.ts`: `Helm v0.2.3 (8b73c52…)`

The node image keeps its revision label.

## 5. Route contract

### 5.1 Adopted, kept, retired

| State | Upstream route | Gateway route |
|---|---|---|
| Adopted | `GET /health` | `/api/helm/health` |
| Adopted | `GET /addresses/{address}/utxos` | `/api/helm/addresses/{address}/utxos` |
| Adopted | `GET /transactions/{hash}/status` | `/api/helm/transactions/{hash}/status` |
| Adopted | `GET /fees` | `/api/helm/fees` |
| Kept | `GET /info` | `/api/helm/info` |
| Kept | `GET /mempool` | `/api/helm/mempool` |
| Kept | `POST /transactions` | `/api/helm/transactions` |
| Retired | `POST /outputs/search` | removed |
| Retired | `GET /transactions/{hash}/confirmations` | removed |
| Retired | `GET /transactions/{hash}/block` | removed |

Paths stay fixed. The address and hash segments must be exactly 64 lowercase hex
characters. The gateway never becomes a general proxy and never forwards
authorization or cookies.

### 5.2 Query allowlist

Only these query parameters are accepted:

| Route | Parameters |
|---|---|
| UTXOs | `limit` (integer 1–1000), `cursor` (`{64-hex}:{u8}`) |
| Fees | `tx_vsize` (unsigned decimal integer) |
| All others | none |

Rules:

- Duplicate parameter names, blank values, unknown names, invalid encodings, and
  fragments are rejected with `400`.
- Query order is canonicalized by the gateway into the upstream order:
  `limit`, `cursor`; and `tx_vsize`.
- `cursor` is opaque to the client but bounded and validated by the gateway
  before forwarding.
- Upstream response headers stay stripped except one bounded exception:
  `Retry-After` is forwarded on an upstream `429`. The value must be a decimal
  integer of seconds (1–3600); otherwise the gateway omits it and the client
  falls back to its default. This is the only forwarded upstream header.
- Body-size, redirect, timeout, Host, origin, and all other header-stripping
  rules are unchanged.

### 5.3 Health response

`GET /health` returns `200` normally, or `503` with the same structured body
when quarantined.

```json
{
  "status": "ok",
  "syncing": false,
  "needs_reindex": false,
  "tip_height": 42,
  "tip_hash": "ab..."
}
```

- `status` is `ok` or `reindex_required`.
- `tip_hash` is `null` only when there is no tip.
- `tip_height` is a `u32`.
- `/info` remains the source for public key, supply, peers, and cumulative
  difficulty.

## 6. Client contract

### 6.1 Types

Add to `src/lib/helm/types.ts`:

```ts
export type OutputVersion = 1 | 2 | 3

export interface WalletOutput {
  version: OutputVersion
  amount: Amount
  data: Hex32
  commitment: Hex32
}

export interface WalletOutputEntry {
  id: OutputId
  output: WalletOutput
  spent_in_mempool: boolean
  pending: boolean
}

export interface UtxoPage {
  items: WalletOutputEntry[]
  next_cursor: string | null
}

export type TransactionStatusCode =
  | 'pending'
  | 'confirmed'
  | 'orphaned'
  | 'unknown'

export interface TransactionStatus {
  tx_hash: Hex32
  status: TransactionStatusCode
  confirmations: bigint
  block_hash: Hex32 | null
  height: number | null
  fee: Amount | null
  vsize: bigint | null
}

export interface HealthStatus {
  status: 'ok' | 'reindex_required'
  syncing: boolean
  needs_reindex: boolean
  tip_height: number
  tip_hash: Hex32 | null
}

export interface FeeEstimate {
  mempool_size: number
  mempool_vsize: bigint
  min_fee_rate: number
  median_fee_rate: number
  max_fee_rate: number
  suggested_fee_rate: number
  suggested_fee: Amount | null
}
```

`Output` and `Transaction` stay V1-only. The wallet listing uses
`WalletOutput`; transaction construction rejects non-V1 entries before planning.

### 6.2 Client methods

`src/lib/helm/client.ts` exposes:

```ts
interface AddressUtxosQuery {
  limit?: number   // integer 1..1000
  cursor?: string  // opaque, returned by the previous page
}

getHealth(options?: HelmRequestOptions): Promise<HealthStatus>
getAddressUtxos(
  address: Hex32,
  query?: AddressUtxosQuery,
  options?: HelmRequestOptions,
): Promise<UtxoPage>
getTransactionStatus(
  hash: Hex32,
  options?: HelmRequestOptions,
): Promise<TransactionStatus>
getFeeEstimate(
  txVsize?: bigint,
  options?: HelmRequestOptions,
): Promise<FeeEstimate>
```

Retained: `getInfo`, `getMempool`, `broadcastTransaction`.

Removed: `searchOutputs`, `getConfirmations`, `getBlock`.

`getHealth` decodes the structured body on both `200` and `503`. A `503` with
`needs_reindex: true` is a resolved `HealthStatus`, not a generic HTTP error.
Other `503` bodies are HTTP errors.

Every hash/address input is validated locally before a request. Responses use
strict exact-key decoders in `src/lib/helm/schemas.ts` and
`src/lib/helm/json.ts`. Decode failures are
`HelmIncompatibleResponseError`, never silently empty data.

### 6.3 Flat error envelope

The node returns:

```json
{
  "code": "insufficient_funds",
  "message": "available 1000, required 1154",
  "details": { "available": 1000, "required": 1154 },
  "request_id": "3f2a..."
}
```

- Parse `code`, `message`, `details`, and `request_id` once.
- Classification uses `code`, never message text.
- `message` is sanitized and bounded by `sanitizeNodeErrorText`.
- `details` is stored as unknown and narrowed by the owning workflow.
- `Retry-After` is parsed into `retryAfterSeconds`, bounded to 1–3600, default 60
  when absent on a 429. The gateway forwards this header on 429 so the hint is
  reachable from the browser.
- `HelmHttpError` carries `status`, `apiCode`, `details`, and
  `retryAfterSeconds`. Read-route failures stay this class, even when
  `apiCode === 'node_requires_reindex'`.
- `HelmNodeRejectedError` covers every definitive **broadcast** rejection (`400`,
  `409 conflict`, `422`, and `503 node_requires_reindex`). It carries `status`,
  `apiCode`, `details`, and a sanitized message.
  `isHelmNodeRejectedError` is the only submission branch.
- `HelmRateLimitedError` extends `HelmHttpError` and guarantees
  `retryAfterSeconds`. `isHelmRateLimitedError` is the poller branch.
- `HelmNodeUnavailableError` covers `node_busy`, `node_unavailable`, and other
  transient `503`s. It is not a definitive rejection.
- `isNodeRequiresReindex(error)` returns true for either a read
  `HelmHttpError.apiCode` or a broadcast `HelmNodeRejectedError.apiCode` equal to
  `node_requires_reindex`. Do not branch on strings.

## 7. Balance model

### 7.1 Read

For each owned address from `accountAddresses(account)`:

1. Call `getAddressUtxos(address, { limit: 1000, cursor })`.
2. Continue until `next_cursor` is null.
3. Reject a cursor that does not advance, or a page cap of 100 pages
   (100,000 outputs per address) with
   `new WalletWorkflowError('This account has too many outputs to list safely.', 'BALANCE_TOO_LARGE')`.
   Fail closed; never show a truncated total as if complete.
4. Verify both `output.commitment === address.address` and
   `output.data === address.data`.
5. Deduplicate by `{tx_hash}:{index}` across addresses.
6. Treat the node's listing as current UTXOs, not history.

Each data-tagged address is a distinct commitment. Ownership always checks the
address and its data together.

### 7.2 Components

```ts
interface BalanceBreakdown {
  balance: bigint
  spendable: bigint
  mempoolSpent: bigint
  unsupported: bigint
  spendableUtxos: OutputEntry[]
}
```

- `spendable` = V1 outputs with `spent_in_mempool === false`.
- `mempoolSpent` = V1 outputs with `spent_in_mempool === true`.
- `unsupported` = V2/V3 outputs, regardless of mempool state.
- `balance` = `spendable + mempoolSpent + unsupported`.
- `spendableUtxos` = the V1 unspent entries, converted to `OutputEntry`.

Coin selection, Max, amount validation, and preparation consume `spendable`
only. Incoming pending funds still come from `/mempool`; the address UTXO route
does not include mempool-only outputs. When `componentsKnown` is false, no
component is authoritative: Spendable is unavailable, and selection/preparation
is blocked until a refresh.

### 7.3 Cache v4

`CachedBalance` gains explicit components:

```ts
interface CachedBalance {
  accountId: string
  nodeProfileId: string
  amount: string            // Balance
  spendableAmount: string
  mempoolSpentAmount: string
  unsupportedAmount: string
  componentsKnown: boolean  // false only for migrated pre-v4 records
  utxos: OutputEntry[]      // spendable V1 only
  fetchedAt: string
  stale: boolean
  epoch: number
}
```

Migration `WALLET_DB_VERSION = 4`:

- For every existing cache record, keep `amount` as the last known **Balance**.
- Set `spendableAmount = '0'`, `mempoolSpentAmount = '0'`, and
  `unsupportedAmount = '0'`.
- Set `componentsKnown = false`, so Home never presents the unverified old total
  as Spendable Balance.
- Set `stale = true` and clear `utxos`, so no old listing can be mistaken for
  spendable V1 outputs.
- Preserve `amount`, `fetchedAt`, and `epoch`.

New refreshes write `componentsKnown = true`. Home renders migrated Spendable as
unavailable until refresh, while the last known Balance remains visible as
stale. Existing records never become a false zero and never become a false
spendable total. Existing activity keeps its amount and status until its next
status poll. Incoming observations live separately in settings, so clearing
cached UTXOs does not erase received history.

## 8. Activity and transaction status

### 8.1 Polling

`src/lib/workflows/activity.ts` moves from confirmation lookup to
`getTransactionStatus`.

Status precedence and mapping:

| Node status | Stored status | Confirmations |
|---|---|---|
| `confirmed` | `confirmed` | response count |
| `pending` | `submitted` | 0 |
| `orphaned` | `orphaned` | 0 |
| `unknown` | keep accepted status | unchanged |

Rules:

- `confirmations` always comes from the same status response.
- `unknown` never regresses `submitted`, `confirmed`, or `orphaned`. An accepted
  payment stays pending rather than becoming unknown on a transient miss.
- `submission_unknown` stays unknown when the node says unknown.
- `rejected` is not polled.
- Confirmed → orphaned and a falling confirmation count raise the existing reorg
  warning. Orphaned is a first-class activity status with its own label and
  warning styling.
- The poller honors `Retry-After` on 429 and backs off on `node_busy`. The
  gateway forwards `Retry-After` on 429 so the hint survives the same-origin
  route. A rate limit does not mark records failed. No broadcast is retried
  automatically.
- A `node_requires_reindex` response from the status route stops the poll, raises
  the quarantine state, and leaves records unchanged.

`ActivityStatus` gains `orphaned`. Trackable statuses become `submitted`,
`confirmed`, `orphaned`, and `submission_unknown`.

### 8.2 Activity fields

`ActivityRecord` gains optional persisted failure detail:

```ts
failureCode?: string
failureMessage?: string
```

These are written only for definitive rejections and are visible after reload.
No key material, signed payload, or request body is stored.

## 9. Submission classification

`broadcastTransaction` returns:

```ts
interface BroadcastOutcome {
  hash: Hex32
  duplicate: boolean
}
```

Matrix for the adopted broadcast route:

| Response | Outcome |
|---|---|
| `201` + exactly matching hash | success |
| `409 duplicate_transaction` + matching `details.tx_hash` | success, `duplicate: true` |
| `409 duplicate_transaction` missing/mismatched hash | `submission_unknown` |
| `409 conflict` | definitive rejection, names `details.spent_by` |
| `422 invalid_transaction` | definitive rejection |
| `400 invalid_request` / `invalid_path` | definitive rejection |
| `503 node_requires_reindex` | definitive blocked rejection; payment was not accepted |
| `503 node_busy`, other `503`, `429`, `5xx` | `submission_unknown` |
| other HTTP status | `submission_unknown` |
| timeout, transport failure, unreadable body | `submission_unknown` |
| malformed `201` or mismatched hash | `submission_unknown` |

The pinned broadcast handler can only produce `409 duplicate_transaction`,
`409 conflict`, and `422 invalid_transaction` from mempool policy. Codes such as
`insufficient_funds`, `output_spent`, `output_indeterminate`,
`unsupported_input_version`, `too_many_inputs`, and `too_many_outputs` belong to
the node's planning/validation routes, which this wallet does not adopt. The
client decoder understands them for forward compatibility, but broadcast
classification does not pretend they can occur.

Typed local planning explanations stay in `payment.ts`:

- `INSUFFICIENT_FUNDS`: amount plus fee exceeds Spendable Balance.
- `UNSUPPORTED_OUTPUT_VERSION`: the selected output is not V1.
- `NON_OWNED_UTXO`: commitment/data do not match an owned address.
- `TOO_MANY_INPUTS`: local input cap exceeded.
- `DUPLICATE_UTXO`, `INVALID_UTXO`, `AGGREGATE_OVERFLOW`: actionable local
  validation messages.

Typed rejection messages for the adopted broadcast route:

- `invalid_transaction`: “The node rejected this transaction as invalid. An input
  may already be spent. Refresh the balance and review the payment again.” The
  node's sanitized detail may be appended, but classification never reads it.
  This is the spent-output path for broadcast races.
- `conflict`: names the conflicting transaction so the user can review. This is
  the direct double-spend path while the conflicting payment is pending.
- `invalid_request` / `invalid_path`: “The node rejected the request as invalid.”
- `node_requires_reindex`: “The node requires a reindex. The payment was not
  sent.”

`submission.ts` persists `submitted` and `broadcastAccepted: true` for both
created and duplicate success. It persists `rejected` plus failure fields for
definitive rejections. Everything ambiguous remains `submission_unknown` and is
never auto-retried. Startup recovery is unchanged.

### 9.1 Pinned-node duplicate limitation

Issue #4's original integration scenario said “mine, observe confirmed, then
rebroadcast the same transaction and observe submitted rather than unknown.”
That is not possible against v0.2.3. Section 0 records the amendment.

This spec implements the truthful behavior:

- Duplicate success is tested by rebroadcasting while the original is pending.
- A post-confirmation duplicate is a definitive `422 invalid_transaction`, not
  success and not unknown.
- The wallet itself never offers a rebroadcast of a confirmed payment; the
  existing fingerprint block prevents it.
- The integration oracle in Board B tests pending duplicate success and the
  post-confirmation rejection separately.

Making a confirmed transaction idempotently accepted would require a node API
change, which is out of this wallet's scope. The issue wording amendment is
recorded in §0.

Duplicate success is a client/integration-oracle seam, not a repeatable UI flow:
the wallet's existing fingerprint block already refuses to rebroadcast while a
record is `submitting`, `submitted`, `confirmed`, or `submission_unknown`.

## 10. Fees

The fee stays an absolute amount and defaults to zero.

### 10.1 Display

The Send form shows the node's `suggested_fee_rate`, with loading and error
states. If the rate is zero, the UI says the node suggests no fee and keeps the
fee field at zero.

### 10.2 Apply suggested fee

“Apply suggested fee” runs on the Send form:

1. Validate recipient and amount.
2. Require a fresh balance; if the cache is stale or migrated, refresh first.
3. Fetch fresh address UTXOs through the same paging/ownership path used by
   preparation. Never use stale or migrated cache `utxos`.
4. Dry-run local selection with those fresh Spendable V1 UTXOs at zero fee using
   the existing `planPayment` logic.
5. Compute `vsize = 81 × V1 inputs + 73 × outputs`.
6. Fetch `/fees?tx_vsize=<vsize>`.
7. Use `suggested_fee` for that vsize; if absent, use
   `ceil(suggested_fee_rate × vsize)`.
8. Recompute once if the fee changes the selected input count. Stop after two
   iterations.
9. Write the exact absolute fee into the fee field.

The review screen shows the final absolute fee before signing. The wallet never
adds a fee on the user's behalf.

## 11. Connection, sync, and quarantine

`src/features/settings/connection.ts` uses `/health` as the authority and fetches
`/info` alongside for detail.

```ts
type NodeConnectionState =
  | 'idle'
  | 'checking'
  | 'ready'
  | 'quarantined'
  | 'unreachable'
  | 'incompatible'

interface NodeConnectionResult {
  state: Exclude<NodeConnectionState, 'idle' | 'checking'>
  health: HealthStatus | null
  info: NodeInfo | null
  syncing: boolean
  error: string | null
}
```

- Health success + `needs_reindex: false` → `ready`.
- Health success + `needs_reindex: true` → `quarantined`.
- Health success + `syncing: true` → `ready`, `syncing` flag set. Reads and
  review continue; UI shows an informational banner.
- Health transport failure → `unreachable`.
- Health HTTP/schema failure → `incompatible`.
- If health is `ready` but `/info` fails, keep `ready`, set `info = null`, and
  show a detail warning. Node detail outage does not block sends.
- A missing `/health` on an old node reads as incompatible.

App context adds `nodeHealth` and `nodeSyncing`. Quarantined state:

- Home and Node screens show a distinct banner with the reindex instruction.
- Balance refresh marks the cached amount stale.
- Send and preparation are blocked with a specific reason.
- No automatic deletion or reindex is attempted.

Propagation path:

1. `checkNodeConnection` sets the app connection snapshot.
2. Home calls `checkConnection` on its 60-second refresh and on visibility, so a
   quarantine or syncing transition reaches the banners without a manual check.
3. `refreshAccount` starts with `getHealth`; `needs_reindex` or a
   `node_requires_reindex` error from UTXO reads returns
   `state: 'quarantined'` and `code: 'NODE_REQUIRES_REINDEX'`.
4. `useAccountBalance` maps that result to the app by calling
   `checkConnection(selectedProfile)` and keeps the cached amount stale.
5. The activity poller's `node_requires_reindex` error stops polling and calls
   the same connection check.
6. `useSendDraft` treats `quarantined` like `unreachable` for preparation and
   shows the reindex reason.

`RefreshResult.state` becomes `'unreachable' | 'incompatible' | 'quarantined' |
'ready'`. Flag values:

| State | reachable | compatible | ready |
|---|---|---|---|
| `ready` | true | true | true |
| `quarantined` | true | true | false |
| `incompatible` | true | false | false |
| `unreachable` | false | false | false |

`WalletWorkflowErrorCode` gains:

```ts
'BALANCE_TOO_LARGE'
'NODE_REQUIRES_REINDEX'
```

Constructor calls carry a message:

```ts
new WalletWorkflowError(
  'This account has too many outputs to list safely.',
  'BALANCE_TOO_LARGE',
)
new WalletWorkflowError(
  'The node requires a reindex before balances can be read.',
  'NODE_REQUIRES_REINDEX',
  { cause },
)
```

`RefreshResult` carries the error and the `quarantined` state. Tests cover the
flag mapping and “ready then becomes quarantined after a UTXO/status read”.

## 12. UI

The existing `.ui-craft/spec.md` system applies: narrow content column, teal
single accent, 12px minimum text, tabular amounts, visible focus, reduced motion.

### 12.1 Home

- Hero = **Spendable Balance**.
- Under it, show total **Balance** plus explicit component lines:
  - `{amount} committed to pending payments` when `mempoolSpent > 0`
  - `{amount} in outputs this wallet cannot spend` when `unsupported > 0`
- If spendable is zero but balance is positive, show the real zero and the
  component explanation, not “unavailable”.
- Migrated pre-v4 caches show Spendable as unavailable until the first refresh;
  the old total is shown only as stale Balance.
- Keep freshness, updated time, retry, Send/Receive, and recent activity.
- Quarantine and syncing banners sit above the balance.
- Health is rechecked on the existing 60-second refresh and when the tab becomes
  visible, so sync/quarantine changes are not stale.
- Unknown never renders as zero.

### 12.2 Send

- Available, Max, and amount validation use Spendable Balance.
- Fee helper shows the suggested rate and the Apply action.
- Blocked reasons add quarantine: new sends need a reindex.
- Review keeps the exact amount, fee, and total.

### 12.3 Activity and result

- Labels: Pending, Confirmed, Orphaned, Outcome unknown, Rejected.
- Orphaned uses warning styling and explains that the payment is not on the
  canonical chain.
- Rejected result shows the typed reason, including the conflicting transaction
  for `conflict`.
- Duplicate broadcast success is presented as Payment sent, not Outcome unknown.

### 12.4 Node detail

Keeps public key, available supply, peers, cumulative difficulty, tip height and
hash. Adds health status, syncing, and quarantine. Quarantine shows the manual
reindex path and a documentation link.

## 13. Storage and migration summary

- `WALLET_DB_VERSION = 4`.
- One migration adds balance components and marks cache stale.
- `ActivityStatus` gains `orphaned`.
- Optional `failureCode`/`failureMessage` need no index.
- No store or index is removed. Old records stay readable.
- Existing records reconcile on their next status poll; Orphaned appears only
  when the node reports it.

## 14. File map

### Core

- `src/lib/helm/types.ts`
- `src/lib/helm/schemas.ts`
- `src/lib/helm/json.ts`
- `src/lib/helm/errors.ts`
- `src/lib/helm/client.ts`
- `src/lib/helm/payment.ts` (V1 guard only; no construction change)
- `src/lib/helm/units.ts` (fee-rate formatting)
- `src/lib/workflows/wallet.ts`
- `src/lib/workflows/activity.ts`
- `src/lib/workflows/submission.ts`
- `src/lib/workflows/fees.ts` (new)
- `src/lib/storage/db.ts`
- `src/lib/storage/migrations.ts`
- `src/lib/storage/activity.ts`
- `server/gateway.ts`
- `server/errors.ts` (only if a new gateway code is needed)
- `server/index.ts` (version startup display)
- `src/features/settings/connection.ts`
- `src/app/providers.tsx`
- `src/app/appContext.ts`
- `src/features/accounts/useAccountBalance.ts`
- `src/features/home/HomeView.tsx`
- `src/features/send/useSendDraft.ts`
- `src/features/send/SendView.tsx`
- `src/features/send/PaymentReview.tsx`
- `src/features/send/usePaymentSubmission.ts`
- `src/features/send/SubmissionResultView.tsx`
- `src/features/activity/status.ts`
- `src/features/activity/ActivityView.tsx`
- `src/features/activity/useWalletActivity.ts`
- `src/features/activity/TransactionDetailDialog.tsx`
- `src/features/settings/ConnectionStatus.tsx`
- `src/features/settings/NodeView.tsx`
- `src/features/settings/NodeSettings.tsx`

### Runtime and docs

- `compose.yaml`
- `.env.example`
- `docker/helm-node/Dockerfile`
- `docker/frontend/Dockerfile`
- `README.md`
- `AGENTS.md` (pins in Board A; balance-source invariant in Board B)
- `docs/adr/0001-pin-helm-v0.2.3.md` (new, Board B)
- `docs/glossary.md` (new, Board B)
- `docs/security.md`
- `docs/troubleshooting.md`
- `docs/user-guide.md`
- `docs/release.md`
- `docs/plans/2026-12-01-helm-wallet-rebuild-design.md` (stale pin citations,
  Board B)

### Tests

Board A:

- `tests/helm/client.test.ts`
- `tests/helm/schemas.test.ts`
- `tests/helm/json.test.ts`
- `tests/server/gateway.test.ts`
- `tests/workflows/wallet.test.ts`
- `tests/workflows/activity.test.ts`
- `tests/workflows/submission.test.ts`
- `tests/workflows/fees.test.ts` (new)
- `tests/storage/migrations.test.ts`
- `tests/accounts/balance.test.tsx`
- `tests/home/home-view.test.tsx`
- `tests/send/send-view.test.tsx`
- `tests/send/submission-result.test.tsx`
- `tests/send/submission.test.tsx`
- `tests/activity/activity-view.test.tsx`
- `tests/settings/connection.test.ts`
- `tests/settings/node-settings.test.tsx`
- `tests/docker/images.test.mjs`
- `tests/docker/compose-config.test.mjs`
- `tests/docs/pin-consistency.test.ts` (new: AGENTS/Docker/differential pins agree)
- `tests/integration/funded-node.ts` and `tests/integration/core-flow.test.ts`
  (call-site compilation only; suites run in Board B)
- `tests/differential/helm-source.ts` (pin constant only; oracle run in Board B)

Board B:

- `tests/e2e/stub-node.ts`
- `tests/e2e/*.spec.ts`
- `tests/differential/helm-source.ts`
- `tests/differential/*`
- `tests/integration/*`
- `tests/docs/docs.test.ts`

## 15. Test strategy

Good tests assert externally visible behavior: the path and headers the browser
sends, the status code and decoded value it receives, the persisted state, and
the rendered text. They do not assert private call order.

### Board A

- Client fake fetch: new paths/query construction, strict decoding of health,
  UTXOs, status, fees, flat error envelope, retry-after, broadcast matrix,
  retired methods absent.
- Gateway fake upstream: adopted routes, query allowlist and canonicalization,
  retired-route rejection, `Retry-After` forwarding on 429, header stripping,
  size/redirect/timeout rules.
- Workflows: Balance vs Spendable derivation, mempool-spent exclusion, V2/V3
  handling, cache v4 migration, status mapping, orphaned, unknown no-regression,
  retry hint, read-route quarantine (`HelmHttpError` + apiCode), submission
  classifications and persisted failure fields.
- Components: Home hero Spendable + component lines, Send spendable validation
  and suggested fee, orphaned/result labels, quarantine/sync states.
- Pin consistency: `tests/docs/pin-consistency.test.ts` fails unless
  `AGENTS.md`, Dockerfiles, `compose.yaml`, and `tests/differential/helm-source.ts`
  all name `8b73c52…`.

Board A verification:

```bash
npm run test
npm run typecheck
npm run lint
npm run build
npm run test:secrets
npm run test:docker
```

`tsconfig.test.json` includes `tests/`, so Board A must update the integration
call sites to the new client methods even though it does not run those suites:
`searchOutputs` → paged `getAddressUtxos`, `getConfirmations` →
`getTransactionStatus`, `refreshConfirmations` → the new status workflow result,
and `broadcastTransaction`'s `BroadcastOutcome.hash` in
`broadcastZeroSelfSend`. `typecheck` and `build` stay green by construction, not
by excluding tests.

`test:e2e`, `test:differential`, and `test:integration` are intentionally
deferred to Board B because their oracles still speak the retired surface.

### Board B

- Stub node and Playwright updated to the adopted surface, including quarantine.
- Differential oracle built from the pinned commit.
- Real Compose integration: refresh Balance, send, observe pending, rebroadcast
  the identical transaction while pending, observe success, mine, observe
  confirmed. Then rebroadcast after confirmation and assert the definitive
  `422 invalid_transaction` described in §9.1. Also proves the gateway query
  path.
- Full browser matrix, full verification, release evidence.

No skipped failing tests, no type/lint suppressions, no real network in unit
tests, no secrets in snapshots.

## 16. Board split

### Board A — core implementation

Depends on this spec. Ends with unit/component/server/storage green and external
oracles explicitly deferred.

1. Pin commit in runtime, Docker, static tests, differential constant, integration
   constants, and `AGENTS.md` pins; node runtime env; image version; startup
   display.
2. Strict decoders and types.
3. Client read methods, typed errors, retire legacy methods; update integration
   call sites to compile against the new client.
4. Broadcast classification.
5. Gateway routes, query validation, Retry-After forwarding; remove retired
   routes.
6. UTXO paging, ownership, cache v4.
7. Balance components, refresh, preparation.
8. Balance hook and Home.
9. Send spendable validation and suggested fee.
10. Submission persistence and result copy.
11. Activity status workflow and retry hint.
12. Activity UI and poller.
13. Health/sync/quarantine state, propagation, and UI blocking.
14. Self-review, requirements trace, partial verification.

### Board B — oracles, docs, release

Starts only after Board A converges.

1. Stub node and Playwright.
2. Differential oracle and fixtures.
3. Integration harness and full flow.
4. ADR and glossary.
5. README, security, troubleshooting, user guide, env, manual reindex,
   stale design-doc citations. (`AGENTS.md` pins land in Board A.)
6. Full verification and release evidence.

## 17. Requirements trace

| Issue stories | Owner |
|---|---|
| 1, 30 | Board A: pin/client; Board B: oracle validation |
| 2, 3, 4, 24, 25, 26, 28, 29 | Board A: balance, cache, Home, Send |
| 5, 6, 7, 23 | Board A: status, activity, sync UI |
| 8, 9, 10, 11, 12, 38 | Board A: submission/errors + §0 amendment; story 12 is local planning types plus conflict/invalid broadcast copy, not a plan-only `output_spent` code; Board B: contract matrix in e2e |
| 13, 14, 15, 16, 17 | Board A: fees/client; Board A: node relay env |
| 18, 19, 20, 31, 36 | Board A: Compose/gateway/Retry-After forwarding; Board B: docs proof |
| 21, 22 | Board A: health/quarantine UI and propagation |
| 27 | Board A: node-detail panel |
| 32, 33, 34, 35, 37 | Board A: decoders/tests/error bounds; Board B: integration, ADR/glossary |

## 18. Decision log

| Decision | Choice | Why |
|---|---|---|
| Pin authority | Commit, not tag | Tags move; the commit is immutable and shared by runtime and tests |
| Compatibility gate | None | Adopted routes are the gate; missing routes are incompatible responses |
| Connection authority | `/health` primary, `/info` detail | Quarantine/syncing are health facts; info is panel data |
| Node bind | `0.0.0.0` inside Compose only | Gateway needs reachability; API stays unpublished |
| Node CORS | Empty | Browser never calls the node |
| Node rate limit | 1200/min | 10x headroom for gateway polling; guard stays active |
| Relay floor | 0 | Product policy for a wallet-owned node; zero-fee sends stay valid |
| Gateway query scope | Minimal allowlist | Keeps fixed-route proxy narrow |
| Balance hero | Spendable | The actionable amount leads; total Balance remains visible |
| Balance components | Spendable + mempool-spent + unsupported | Explains the difference without re-deriving it |
| Cache UTXOs | Spendable V1 only | Prevents selecting committed or unsupported outputs |
| Status route | Canonical status | Canonical confirmations and orphan state |
| `pending` mapping | `submitted` | Reuses existing Pending presentation |
| `unknown` mapping | Never regress accepted | Transient misses must not rewrite history |
| Duplicate broadcast | Success while pending | v0.2.3 detects duplicates only in the mempool; after mining the inputs are spent |
| Post-confirmation rebroadcast | Definitive `422 invalid_transaction` | Pinned node behavior; see §9.1 |
| Conflict / 422 / 400 | Definitive rejection | Node refused; user can act |
| Rate limit / 5xx / timeout | Submission Unknown | Request may have reached the node; never auto-retry |
| `503 node_requires_reindex` | Definitive blocked rejection | Node refuses before the mempool; nothing was accepted |
| Cache migration | Keep Balance, mark components unknown | Prevents old total being shown as Spendable |
| Retry hint transport | Gateway forwards bounded `Retry-After` on 429 | Otherwise the browser can never see the node's hint |
| Quarantined healthcheck | Treat `503 needs_reindex` as process-alive | Wallet must start to show the reindex banner |
| Fee UX | Apply on Send form | Exact input count available before review; review still shows final fee |
| Fee calculation | Local 81/73 vB, node suggested fee for that vsize | Keeps the signed fee exact and visible |
| Activity rejection detail | Persisted optional fields | Result stays truthful after reload without storing payloads |
| Board split | A core, B oracles/docs | Keeps one execution flow per board and preserves TDD |

## 19. Risks and mitigations

- **Node API drift.** Strict decoders fail closed as incompatible. The pin is
  shared by runtime and oracles.
- **Gateway query bypass.** Allowlist plus canonical reconstruction; retired
  paths are 404.
- **Double spend from stale cache.** Mempool-spent outputs are excluded from
  cache and selection; Send still refetches before signing.
- **False confirmation after reorg.** Status canonicality drives confirmations
  and orphan state; unknown cannot promote or regress accepted records.
- **Quarantine mistaken for zero.** Health is a distinct state; cache stays
  stale, never zeroed.
- **Quarantine blocks wallet startup.** Compose starts the wallet on
  `service_started` and the node healthcheck accepts the degraded health body.
- **Post-confirmation rebroadcast.** Pinned v0.2.3 cannot treat it as duplicate;
  §9.1 makes it a definitive rejection and prevents the wallet from offering it.
- **Zero-fee policy exposure.** The node API stays unpublished; documentation
  records the dependency on the private network.
- **External suites red during Board A.** Explicitly deferred and listed in the
  board; Board B must not start until Board A's unit/type/build gate is green.
