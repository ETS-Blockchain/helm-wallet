# Helm Wallet Usability and Power-User Design Spec

**A beginner-legible wallet without removing technical evidence or existing controls**

| | |
|---|---|
| **Status** | Draft for review; no implementation authorized |
| **Owner** | Helm Wallet maintainers |
| **Scope** | Balance truthfulness, first-use backup, Home, Send, Receive, Sent payments, account/settings safety, saved recipients, Send all, QR scanning, local export, payment-note decision gate, documentation, and release verification |
| **Related** | `docs/plans/2026-12-01-helm-wallet-rebuild-design.md`, `README.md`, `docs/user-guide.md`, `docs/security.md`, `docs/troubleshooting.md`, `docs/release.md` |
| **Audience** | Developers implementing or reviewing the usability programme |

## Summary

Make the primary wallet experience understandable to someone new to crypto while preserving exact addresses, node diagnostics, raw-key recovery, transaction inspection, and existing power-user controls. The programme adds truthful payment-aware balance state, a balance-first Home, clearer Send/Receive/Sent-payment flows, revision-bound backup reminders, saved recipients, a protocol-safe Send all, local QR scanning, and safe local export.

Payment notes are intentionally excluded from implementation. A separate evidence-backed decision gate must select a transport model before any note feature is specified or built.

### Non-goals

- No change to vault cryptography, key custody, address derivation, payment serialization, or gateway routes.
- No claim that a node balance is immediately spendable, chain-verified, or complete history.
- No global beginner/expert mode; use progressive disclosure within each task.
- No verified-contact badge, address checksum, payment URI, or address normalization invention.
- No new primary navigation destination for recipients or notes.
- No server-side QR decoding, export generation, or plaintext metadata upload.
- No payment-note implementation until the decision gate in this spec is approved.

## Context

This spec supersedes the earlier `tasks/plan.md` and `tasks/todo.md` working drafts. It keeps their programme scope and checkpoints but makes the design, contracts, and acceptance criteria reviewable in one document.

The wallet already has a strict Helm protocol module, encrypted browser vault, one-shot submission workflow, local activity tracking, confirmation polling, and extensive unit/browser/differential/integration suites. The usability gap is primarily presentation and state truthfulness, not missing protocol capability.

Current facts that constrain the design:

- `src/features/home/HomeView.tsx` shows vault details and node statistics but no account balance.
- `src/features/send/useSendDraft.ts` owns balance refresh/cache state today. Home must reuse a shared workflow rather than duplicate refresh logic.
- `src/lib/storage/db.ts` defines `CachedBalance` with `amount`, `fetchedAt`, and `stale`, but no payment-invalidation generation.
- `src/lib/workflows/wallet.ts` `storeStale()` creates a synthetic `amount: '0'` record when a first refresh fails. Unknown must never render as zero.
- `src/lib/workflows/submission.ts` persists a `submitting` activity record before broadcast, then updates it after the broadcast outcome. It does not invalidate the cached balance.
- `src/app/providers.tsx` recovers abandoned submissions after the app becomes ready, so a stale pre-payment snapshot can briefly appear fresh.
- `src/app/useOnlineStatus.ts` uses `navigator.onLine`, which is a hint and not proof of Internet or node reachability.
- `src/features/receive/ReceiveView.tsx` places the QR in a separate card below warnings on mobile.
- `src/features/activity/ActivityView.tsx` presents local outgoing attempts, not complete history, but does not expose filters or export.
- `src/lib/helm/payment.ts` validates ownership, preserves node-returned input order, limits input count to `MAX_PAYMENT_INPUTS = 255`, enforces `MAX_U64`, and requires zero-data UTXOs.
- `src/lib/helm/types.ts` has `Transaction.inputs` and `Transaction.outputs` but no text memo field. Output `data` is protocol data, not a note transport.
- `src/features/vault/BackupView.tsx` initiates a download but has no notion of the exported vault revision or user acknowledgment.
- Existing suites already cover unit, browser, accessibility, differential, integration, documentation, and secrets checks.

The working tree contains unrelated UI edits. This spec defines behavior and boundaries; it does not require reverting or preserving specific markup.

## Design

### Architecture

```text
React views
  HomeView / SendView / PaymentReview
        |
        v
  useAccountBalance(account, profile, profileVersion)
        |                         \
        |                          v
        |                  refreshAccount / preparePayment
        |                          |
        |                          v
        |                     HelmClient ---> same-origin /api/helm/*
        |
        +---- durable reads ----+
                                |
                                v
IndexedDB (helm-wallet, version 3)
  vault
  accounts
  activity          <- one-shot submission records
  cache             <- last successfully observed UTXOs + epoch
  balanceEpochs     <- per account/node invalidation generation
  recipients        <- local public labels and canonical addresses
  settings          <- preferences, selected ids, backup reminder

Submission path
  verify plan -> sign -> IDB transaction [activity(submitting) + balanceEpochs++] -> broadcast
                      -> IDB transaction [activity(outcome) + balanceEpochs++] -> sync

Confirmation path
  ActivityPoller -> compare-and-put [activity(confirmation) + balanceEpochs++] -> sync

Feature paths
  saved recipients -> recipients store -> SendView picker
  QR scan -> getUserMedia -> BarcodeDetector or jsQR -> strict raw address -> SendView
  filters/export -> local activity records -> formula-safe CSV
```

The central rule is: a cached balance is fresh only when its epoch equals the current durable epoch for that account and node profile. Any payment transition, confirmation change, recovery, or profile change bumps the epoch before the cache can be trusted again. This makes freshness independent of component remounts, request timing, and cross-tab message delivery.

### Trust and recovery language

`src/app/AppShell.tsx` must stop presenting “Online”/“Offline” as a network fact. The header badge reads “Network hint: online” or “Network hint: offline”, with the compact forms “Online hint”/“Offline hint” at narrow widths. Its accessible description is: “The browser reports a network connection. This is only a hint and does not prove Internet access or that the selected Helm node is reachable.” The offline banner says the browser reports no connection and that node work stays disabled until it returns; it must not claim the node is unreachable.

Node compatibility remains a separate state (`Ready`, `Unreachable`, `Incompatible`) from the user-assigned network label. The Home and Send surfaces keep the node profile, the label’s user-assigned status, and the compatibility result visibly distinct.

`src/features/vault/VaultGate.tsx` and every backup surface must state: “The encrypted backup requires both the backup file and its password. There is no separate recovery key; a forgotten password cannot be recovered from the backup alone.” Remove copy implying that a backup recovers a forgotten password. Creation success, restore, Settings, and vault errors use the same meaning.

Tests assert exact meanings, not only label presence: browser connectivity hint versus node reachability, backup file plus password, and no password-recovery promise.

### Components

| Component | Responsibility | File path |
|---|---|---|
| `useAccountBalance` | Shared account/profile-scoped balance state, refresh scheduling, pending caveats, and request-race handling | `src/features/accounts/useAccountBalance.ts` (new) |
| Balance reconciliation repository | Read and atomically bump per account/node epochs | `src/lib/storage/db.ts`, `src/lib/storage/migrations.ts` |
| Balance read helpers | No synthetic zero; epoch-stamped cache writes; invalidated-read detection | `src/lib/workflows/wallet.ts` |
| Submission transitions | Atomic activity plus epoch bump before broadcast and after outcome | `src/lib/workflows/submission.ts` |
| Confirmation transitions | Atomic activity plus epoch bump on changed confirmation/status | `src/lib/workflows/activity.ts` |
| App providers | Startup recovery before ready, sync subscription, focus/visibility reconciliation | `src/app/providers.tsx` |
| Home | Balance-first summary, account selector, state labels, backup reminder, collapsed diagnostics | `src/features/home/HomeView.tsx` |
| Send form | Source/balance/node context first, labels, field errors, saved picker, scan, Send all | `src/features/send/SendView.tsx`, `src/features/send/useSendDraft.ts` |
| Review and result | Exact source/recipient/amount/fee/caveat, technical disclosure, outcome guidance | `src/features/send/PaymentReview.tsx`, `src/features/send/SubmissionResultView.tsx` |
| Receive | One card with account, QR, address, copy feedback, compact mobile layout | `src/features/receive/ReceiveView.tsx`, `src/features/receive/QrCode.tsx` |
| Sent payments | Renamed navigation label, readable records, filters, export | `src/features/activity/ActivityView.tsx`, `src/app/router.ts` |
| Accounts/settings | Management disclosures, recovery-first settings, danger area | `src/features/accounts/AccountsView.tsx`, `src/features/settings/SettingsView.tsx`, `src/features/vault/VaultSettings.tsx` |
| Backup reminder | Revision-bound acknowledgment and cross-tab renewal | `src/features/vault/backupReminder.ts` (new), `src/features/vault/BackupView.tsx` |
| First use | Creation success offers backup, deferral, and inline unlock | `src/features/vault/VaultGate.tsx`, `src/features/vault/UnlockView.tsx` |
| Recipient store | Versioned local recipient persistence and conflict handling | `src/features/accounts/recipientStore.ts` (new) |
| Recipient picker | Accessible select/create/edit/remove near Send | `src/features/send/RecipientPicker.tsx` (new) |
| Send all | Protocol-safe maximum calculation | `src/lib/helm/payment.ts`, `src/features/send/useSendDraft.ts` |
| QR scanner | User-initiated camera dialog with manual fallback | `src/features/send/ScanAddressDialog.tsx` (new) |
| Strict scan validator | Reject non-raw QR payloads without trim/`0x` leniency | `src/features/send/scanAddress.ts` (new) |
| CSV export | Filtered local-only formula-safe export | `src/features/activity/exportPayments.ts` (new) |

### Data Model

Database version 3 adds two stores. Existing records are migrated conservatively: cached balances become stale, and unresolved activity remains unresolved.

```typescript
export const WALLET_DB_VERSION = 3
export const BALANCE_EPOCH_STORE = 'balanceEpochs'
export const RECIPIENTS_STORE = 'recipients'

export type BalanceInvalidationReason =
  | 'submission'
  | 'outcome'
  | 'confirmation'
  | 'recovery'
  | 'profile'

export interface BalanceEpoch {
  accountId: string
  nodeProfileId: string
  epoch: number
  updatedAt: string
  reason: BalanceInvalidationReason
}

export interface CachedBalance {
  accountId: string
  nodeProfileId: string
  amount: string
  utxos: OutputEntry[]
  fetchedAt: string
  stale: boolean
  epoch: number
}

export interface RecipientRecord {
  id: string
  label: string
  address: Hex32
  revision: number
  createdAt: string
  updatedAt: string
}

export interface BackupReminder {
  version: 1
  vaultRevision: Hex32
  acknowledgedAt: string
}

export const BACKUP_REMINDER_KEY = 'helm.backupReminder.v1'
```

`BalanceEpoch` uses key path `['accountId', 'nodeProfileId']`. `RecipientRecord` uses key path `id`, with a unique index on `address` and a non-unique index on `createdAt`.

`BackupReminder` is stored in the existing `settings` store under `BACKUP_REMINDER_KEY`, not in `localStorage`. Vault delete/reset clears this key, `recipients`, and `balanceEpochs` while preserving unrelated preferences such as theme and node profiles. Adding or renaming an account changes the envelope revision and therefore renews the reminder without an extra reminder-specific write.

`CachedBalance.amount` remains an exact decimal string. `useAccountBalance` exposes `null`, not `'0'`, when no successful read exists. A real node read that returns no UTXOs produces `'0'` with `stale: false` and a matching epoch.

Pending-payment caveats are derived from activity, not copied into the cache. A record with status `submitting`, `submitted`, or `submission_unknown` for the same account and node profile is an unresolved caveat. `confirmed` and `rejected` are not pending; both still bump the epoch so the cache is refreshed.

### Interfaces / API Surface

#### Balance reconciliation

`WalletRepositories` gains `reconciliation: BalanceReconciliationRepository`.

```typescript
export interface BalanceReconciliationRepository {
  get(
    accountId: string,
    nodeProfileId: string,
  ): Promise<BalanceEpoch | undefined>
  bump(
    accountId: string,
    nodeProfileId: string,
    reason: BalanceInvalidationReason,
    now: () => number,
  ): Promise<BalanceEpoch>
  bumpForNode(
    nodeProfileId: string,
    reason: BalanceInvalidationReason,
    now: () => number,
  ): Promise<void>
}
```

`bump` runs in a readwrite transaction, reads the current epoch (default `0`), increments it, and writes the new record. Two concurrent bumps serialize through IndexedDB and produce distinct epochs. `bumpForNode` enumerates every account in the accounts store and creates or increments that account/node epoch, even when no cache row exists. This closes the first-ever-refresh race: a read that captured epoch `0` before a profile edit cannot publish freshness after the edit creates epoch `1`, even if it had no prior cache to mark stale.

Activity transitions that must be atomic with a bump use one of these repository methods:

```typescript
export interface ActivityInvalidationContext {
  reason: BalanceInvalidationReason
  now: () => number
}

export interface ActivityRepository {
  // existing methods unchanged
  createWithBalanceInvalidation(
    record: ActivityRecord,
    context: ActivityInvalidationContext,
  ): Promise<void>
  putWithBalanceInvalidation(
    record: ActivityRecord,
    context: ActivityInvalidationContext,
  ): Promise<void>
  compareAndPutWithBalanceInvalidation(
    expected: ActivityRecord,
    next: ActivityRecord,
    context: ActivityInvalidationContext,
  ): Promise<boolean>
}
```

`createWithBalanceInvalidation` uses one transaction over `activity` and `balanceEpochs`. If either write fails, both abort and the caller must not broadcast. `putWithBalanceInvalidation` and `compareAndPutWithBalanceInvalidation` use the same transaction shape.

`SubmissionResult` gains an optional persistence warning:

```typescript
export interface SubmissionResult {
  record: ActivityRecord
  outcome: SubmissionOutcome
  transactionHash: Hex32
  persistenceWarning?: string | null
}
```

#### Balance refresh and preparation

```typescript
export interface RefreshAccountOptions {
  client: WalletHelmClient
  cache: CacheRepository
  reconciliation: BalanceReconciliationRepository
  now?: () => number
  signal?: AbortSignal
}

export interface RefreshResult {
  state: NodeConnectionState
  reachable: boolean
  compatible: boolean
  ready: boolean
  cache?: CachedBalance
  invalidatedDuringRead: boolean
  error?: WalletWorkflowError
}
```

Both `refreshAccount` and `preparePayment` capture the current epoch before node work and write the resulting cache with that epoch. The existing preparation inputs gain the repository they need to do this:

```typescript
export interface PreparePaymentInput {
  // existing fields unchanged
  cache?: CacheRepository
  reconciliation?: BalanceReconciliationRepository
}

export interface RefetchPlanOptions {
  // existing fields unchanged
  cache?: CacheRepository
  reconciliation?: BalanceReconciliationRepository
}

export interface PreparedPayment {
  // existing fields unchanged
  epoch: number
}
```

`reconciliation` is required whenever `cache` is provided; callers that intentionally omit caching may omit both. `fetchFreshUtxos` accepts the captured epoch and writes every cache record with it. `useSendDraft` must stop constructing an epoch-less `CachedBalance` after preparation; it uses the epoch returned by `preparePayment`. Every cache write, including stale marking and the optimistic write after preparation, carries an epoch.

After the write they re-read the epoch. If it advanced, they return or throw an invalidated/stale result; the cache may remain on disk with the old epoch but must not be presented as fresh. Add `'BALANCE_INVALIDATED'` to `WalletWorkflowErrorCode` with the message “The balance changed while node data was loading. Review the payment again.”; `sendErrorMessage` maps it to that text.

`storeStale` returns the previous record marked stale, or `undefined` when no record exists. It never creates a zero record.

`isPreparationEnabled(cache, epoch)` returns true only when a cache exists, `cache.stale === false`, and `cache.epoch === epoch`. Preparation still fetches fresh UTXOs; the cache check prevents a known-stale snapshot from silently becoming the basis of a new review.

#### Shared balance hook

```typescript
export type BalanceFreshness = 'unknown' | 'loading' | 'fresh' | 'stale'

export interface PendingPaymentCaveat {
  activityId: string
  status: 'submitting' | 'submitted' | 'submission_unknown'
  amount: string
  recipient: Hex32
  createdAt: string
}

export interface AccountBalance {
  freshness: BalanceFreshness
  amount: string | null
  fetchedAt: string | null
  pending: PendingPaymentCaveat[]
  error: string | null
  refreshing: boolean
  canPrepare: boolean
  refresh: () => Promise<CachedBalance | undefined>
}

export function useAccountBalance(
  account: AccountRecord | null,
  profile: NodeProfile | null,
  profileVersion: number,
): AccountBalance
```

The hook is keyed by `accountId`, `profileId`, and `profileVersion`; superseded reads are aborted or ignored. It re-reads durable state when `activityVersion`, `balanceVersion`, `vaultStatus.locked`, or profile selection changes. While `reconciliationReady` is false, it reports `unknown` regardless of cache contents. It never changes the selected account or node to reconcile a background record. `refresh()` resolves with the cache written by that refresh only when it is still fresh after the epoch re-check; otherwise it resolves `undefined`. `useSendDraft` uses that result for Send all instead of maintaining a second cache.

#### Backup revision

```typescript
export interface BackupExport {
  serialized: string
  revision: Hex32 // SHA-256 of the exact serialized envelope bytes
}

export interface VaultService {
  // existing methods unchanged
  exportBackupWithRevision(): Promise<BackupExport>
  currentBackupRevision(): Promise<Hex32>
}
```

`exportBackup()` remains for compatibility. The reminder is acknowledged only when `currentBackupRevision()` still equals the revision captured at download time. A changed vault between export and acknowledgment blocks the acknowledgment and requires a new export.

#### Recipient store

```typescript
export interface RecipientInput {
  label: string
  address: string
}

export interface RecipientsRepository {
  list(): Promise<RecipientRecord[]>
  get(id: string): Promise<RecipientRecord | undefined>
  create(input: RecipientInput): Promise<RecipientRecord>
  update(
    id: string,
    expectedRevision: number,
    input: RecipientInput,
  ): Promise<RecipientRecord>
  remove(id: string, expectedRevision: number): Promise<boolean>
  clear(): Promise<void>
}

export type RecipientErrorCode =
  | 'INVALID_LABEL'
  | 'INVALID_ADDRESS'
  | 'DUPLICATE_ADDRESS'
  | 'CONFLICT'
  | 'STORAGE_FAILURE'
```

Labels are trimmed, non-empty, and limited to 80 Unicode code points. Addresses use `assertHex(address, 32, 'recipient')`. Duplicate canonical addresses are rejected. Duplicate labels are allowed. A revision mismatch throws `CONFLICT`; the picker reloads and asks the user to retry. `clear()` is part of vault reset/deletion and does not remove unrelated preferences.

#### Send all

```typescript
export interface MaximumPayment {
  amount: Amount | null
  selectedUtxos: OutputEntry[]
  limitedBy: 'utxos' | 'input-limit' | 'u64' | null // null only when amount is null
}

export function computeMaximumPayment(
  utxos: OutputEntry[],
  senderAddress: Hex32,
): MaximumPayment
```

The calculation uses the same normalization and node-returned order as `planPayment`: owned UTXOs only, standard version 1 zero-data outputs, unique outpoints, at most `MAX_PAYMENT_INPUTS = 255`, and a `u64` aggregate. It returns the total of the longest valid prefix. It returns `amount: null` when no positive amount is payable. A result is valid only if `planPayment` with the same UTXOs and returned amount succeeds; the implementation must share normalization rather than duplicate it.

#### Sync messages

`src/lib/storage/sync.ts` adds:

```typescript
export type VaultSyncMessage =
  | { type: 'activity'; at: number }
  | { type: 'balance'; at: number; accountId: string; nodeProfileId: string }
  | { type: 'recipients'; at: number }
  | { type: 'lock'; at: number; reason: VaultLockReason }
  | { type: 'accounts'; at: number }
  | { type: 'deleted'; at: number }
  | { type: 'sync'; at: number }
```

The app creates exactly one `VaultSyncBus` per tab, passes it to `VaultService.open({ sync })`, and exposes the same instance as `WalletServices.sync`:

```typescript
export interface WalletServices {
  db: IDBDatabase
  repos: WalletRepositories
  vault: VaultService
  sync: VaultSyncBus
}
```

Submission, confirmation changes, recovery, recipients, and profile edits post the relevant message through `services.sync`. The app subscribes once in `providers.tsx`, increments `balanceVersion` for `balance`/`activity`/`accounts`/`sync` messages, and `recipientsVersion` for `recipients`. `AppContextValue` exposes `balanceVersion`, `recipientsVersion`, `reconciliationReady`, and `reconciliationError`. The hook also re-reads durable state on window focus, `visibilitychange` to visible, `pageshow`, and unlock, so a missed message cannot preserve false freshness.

### Data Flow

#### Startup and recovery

1. Open IndexedDB version 3. Migration marks every pre-existing cached balance stale and gives it epoch `0`; existing activity, vault, accounts, and settings are preserved.
2. Initialize `reconciliationReady: false`. Run `recoverAbandonedSubmissions` before setting app status to `ready`. Each `submitting` record becomes `submission_unknown` in an atomic transaction that also bumps its account/node epoch.
3. After recovery succeeds, set `reconciliationReady: true` and clear `reconciliationError`. If recovery fails, keep `reconciliationReady: false`, expose `reconciliationError`, and treat every balance as unknown/stale. Do not present a cache as fresh merely because the UI opened.
4. Retry recovery on the next unlock, focus, `pageshow`, or explicit “Retry reconciliation” action in Home technical details. A successful retry sets `reconciliationReady: true`; a failed retry leaves it false and preserves the error.
5. `useAccountBalance` reads cache, epoch, and activity. `fresh` requires `reconciliationReady`, a cache row, `stale === false`, and `cache.epoch === epoch`. No cache or not-ready reconciliation means `unknown`.

#### Refresh

1. Capture `epochBefore`.
2. Abort or ignore any earlier refresh for a different account/profile/revision.
3. Call `HelmClient.getInfo()` and `searchOutputs(account.address)` through `refreshAccount`.
4. On success, write `{ amount, utxos, fetchedAt, stale: false, epoch: epochBefore }`.
5. Re-read the epoch. If it advanced, return `invalidatedDuringRead: true` and expose stale/unknown state. A late response cannot clear a newer invalidation.
6. On failure, retain the previous amount as stale. If there was no previous record, return `cache: undefined` and `unknown`; never synthesize zero.
7. Cache-write failure is visible as a storage error and does not publish an unpersisted snapshot as fresh.

#### Profile changes

1. Editing a profile keeps its id but may change its URL, name, or label. Deleting a profile removes it; selecting a different profile changes the active key.
2. For edit, delete, or selection, call the existing `invalidateNodeCaches(cache, profileId)` and `reconciliation.bumpForNode(profileId, 'profile', now)` for each affected profile. This marks every cached row stale and advances the epoch for every account on that node before any in-flight refresh can finish, including a first refresh that had no cache row when it started.
3. Increment `profileVersion`. The UI key changes, `useAccountBalance` aborts superseded work, and the selected account is never changed merely to reconcile a background profile.
4. A new profile starts with no cache, so its state is unknown until a successful refresh. Returning to a previous profile starts stale and refreshes on demand.

#### Submission

1. Verify the reviewed plan again with `refetchAndVerifyPlan`.
2. Sign once.
3. In one transaction, create the `submitting` activity record and bump the originating account/node epoch. If this transaction fails, abort before broadcast and show a storage error. No signed payload is broadcast.
4. Broadcast exactly once. No automatic retry.
5. In one transaction, write `submitted`, `rejected`, or `submission_unknown` and bump the epoch again. The second bump covers a refresh that raced the broadcast.
6. If the outcome write fails after broadcast, keep the durable `submitting` record, return a result whose outcome is `submission_unknown` with `persistenceWarning: string | null` set, and tell the user not to retry. Startup recovery will convert the record to `submission_unknown`.
7. Notify local state and cross-tab listeners. Home and Send must see the pre-payment cache as stale immediately, including after reload or another tab's submission.

#### Confirmation changes

1. The existing visible-tab poller fetches confirmation counts.
2. On any status or confirmation change, use `compareAndPutWithBalanceInvalidation`.
3. A decreased count still commits the decrease and bumps the epoch; the UI warns that the node reported fewer confirmations without asserting a chain reorganization.
4. A definitive rejection does not imply a debit; the next refresh reconciles against node UTXOs.
5. Unresolved `submitted` or `submission_unknown` records keep their caveats even when a fresh read returns unchanged UTXOs.

#### First use and backup

1. Creation remains locked initially. The success screen shows the account, an encrypted-backup panel, an explicit “I’ll do this later” action, and the unlock form inline. Remove the intermediate button that merely reveals the unlock form.
2. Reuse the existing backup export, restore validation, password clearing, and cross-tab lock behavior. Do not change vault lock semantics to save a UI step.
3. Downloading exports the envelope and captures its revision. Download alone is not acknowledgment.
4. The user explicitly confirms saving the file. Acknowledgment is stored only if the current revision still matches the exported revision.
5. If the vault changed between export and acknowledgment, the acknowledgment is refused and a fresh export is required.
6. Adding or renaming an account changes the envelope revision and renews the reminder. Cross-tab account changes re-check the reminder.
7. Deferral leaves the reminder active. No copy claims the browser can prove the file was stored safely or that a restore was validated.

#### Home

1. Show the account selector, account identity, node-reported balance, freshness, last successful refresh, Send, and Receive first.
2. Show pending/unknown payment caveats adjacent to the balance.
3. Show a compact node context and a backup reminder when appropriate.
4. Put node URL, tip hash, peers, vault details, encryption, auto-lock, and account count behind an accessible technical disclosure.
5. Remove network-wide available supply from the primary summary. Remove the duplicated account-count and unlocked-state cards; keep one vault summary inside technical details.
6. Distinguish loading, unknown, fresh, stale, offline-hint, no-node, and storage-error states with text, not color alone. Label the amount “Node-reported balance”, never “available” or “immediately spendable”. Show the last successful refresh time and mark stale values explicitly.

#### Send, review, and result

1. Place source account, balance freshness, pending caveats, and compact node context before recipient and amount, including on mobile.
2. Label fields “Recipient address”, “Amount (Helm units)”; primary actions “Review payment” and “Confirm and send”. Guidance explains that Helm amounts are whole units, decimals are unsupported, the fee is zero, and a submitted payment is irreversible.
3. Show address and amount errors beside their fields with `aria-invalid` and `aria-describedby`; focus the first invalid field. Show relevant connection failures near the blocked action and explain why it is disabled.
4. Group input count, change, fingerprints, node URL, and selection policy under “Technical details”. Keep source, recipient, amount, fee, irreversible consequences, and ambiguous-submission guidance visible without opening a disclosure.
5. Review always shows source name and address, exact recipient, amount, fee, network label caveat, and irreversible-action guidance.
6. Result states are precise:
   - `submitted`: accepted by the node, not confirmed; check Sent payments.
   - `rejected`: definitively rejected; prepare a new payment only if appropriate.
   - `submission_unknown`: may have been accepted; do not retry the signed payload, do not create an immediate duplicate, and check Sent payments for confirmations.
7. For `submission_unknown`, the primary action is “View sent payments”; “Prepare another payment” is secondary and carries the duplicate warning.

#### Receive

1. Render one receiving card containing account identity, QR, exact selectable address, Copy address, and copy feedback.
2. At `390x844`, the full QR and copy control are visible without scrolling in the normal selected-account state. Use a compact QR around 176–192 CSS px on narrow screens, not a full-width card that pushes the action below the fold.
3. Put privacy and network explanations after the action, not between the user and the QR.
4. Preserve the QR payload as the exact raw address. Do not add a checksum, prefix, payment URI, or normalization.

#### Saved recipients

1. The Send recipient area offers an accessible “Saved recipients” picker with create, edit, and remove controls. It does not add a primary navigation destination.
2. Selecting a recipient fills the address field. Editing a recipient that is currently selected clears the prepared review. Any address change invalidates review through the existing draft key.
3. The review always shows the full recipient address. Labels never imply address verification.
4. Send and review remain functional with no saved recipients, failed persistence, long labels, keyboard-only input, and duplicate labels.

#### Send all

1. “Send all” calls `useAccountBalance.refresh()` first and computes the validated maximum from the cache it returns. If refresh returns `undefined` because the epoch advanced during the read, show “The balance changed while loading. Try again.” and leave the amount untouched.
2. If refresh fails, is invalidated, or yields no positive amount, show why and leave the amount untouched.
3. Fill the amount only. Do not prepare, sign, or bypass review.
4. Explain that the value is the maximum for one payment under the node’s current input order and protocol limits, not necessarily every unit in the displayed balance.
5. Preserve pending/unknown caveats. Never subtract an ambiguous submitted amount locally.
6. If the balance changes before review, the normal refetch and fingerprint checks apply.

#### QR scanning

1. Scanning is user-initiated from the recipient area.
2. Request the rear camera through `navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } })`.
3. Prefer the native `BarcodeDetector` when it supports `qr_code`; otherwise lazily load `jsqr`. `jsqr` moves from `devDependencies` to `dependencies` if it is bundled.
4. Accept only a payload that is exactly 64 hexadecimal characters representing one raw address. Do not pass scanned text through `assertHex`: that helper trims whitespace and strips `0x`, which is too lenient for scanning. Add a separate strict validator in `src/features/send/scanAddress.ts`:

```typescript
export function assertScannedAddress(value: string): Hex32 {
  if (!/^[0-9a-fA-F]{64}$/.test(value)) {
    throw new Error('The QR code must contain one 64-character raw address.')
  }
  return value.toLowerCase()
}
```

Reject `helm:` URIs, URLs, whitespace-padded values, `0x` prefixes, multiple unrelated fields, and non-address content rather than guessing.
5. On success, stop all tracks, close the dialog, fill the recipient, and invalidate any prepared review. Never prepare or sign automatically.
6. On denied permission, missing camera, missing decoder, cancellation, or device error, show a specific error and keep paste/manual entry available.
7. Stop tracks on close, navigation, unmount, and vault lock. No camera stream survives the dialog or a lock.

#### Sent payments, filters, and export

1. Rename the navigation label to “Sent payments”; keep `#/activity` and the `activity` view id unchanged.
2. Show amount, recipient, friendly date, and precise status first. Expand for transaction hash, node/profile details, and exact timestamp. Keep the exact ISO timestamp available through a `<time dateTime>` element.
3. Provide an informative empty state: no payments submitted from this browser profile, what will appear here, and that local-only records do not reconstruct incoming history. Retain the warning that incoming history and payments from other browser profiles are unavailable.
4. Filters cover source account, node profile, and status. Show active filters, a reset control, and a distinct no-matches state.
5. Export the currently filtered scope only. CSV is UTF-8 with stable columns: `createdAt`, `status`, `confirmations`, `amount`, `fee`, `recipient`, `transactionHash`, `accountId`, `accountName`, `nodeProfileId`, `nodeName`, `networkLabel`, `updatedAt`.
6. Amounts and fees remain exact decimal strings. Quote and escape commas, quotes, CR/LF, and line breaks. Prefix user-controlled text beginning with `=`, `+`, `-`, `@`, tab, or carriage return with an apostrophe to prevent spreadsheet formula injection.
7. Never include secret keys, signatures, signed payloads, or note bodies. Disclose that the export is plaintext financial metadata. State that spreadsheet software may reformat numbers even though the CSV text stays exact.
8. Use the filename `helm-sent-payments-YYYY-MM-DD.csv`. Downloading the filtered scope does not change records, filters, or status.

### Accounts and settings

1. Keep account selection and rename immediately accessible. Each account gets a keyboard-accessible “Account management” disclosure. Its contents are “Show private key” and “Remove account”, not the ambiguous label “Reveal”.
2. Opening “Show private key” uses the existing password-checked `RevealSecretDialog`. The key is not rendered before password verification, and closing the dialog clears it from view. Focus returns to the disclosure trigger on close.
3. “Remove account” opens a confirmation that names the account and states that the key is unrecoverable without a backup. Preserve the existing password/confirmation safeguards; do not weaken or silently replace them. Focus returns to the account row or management trigger after cancel or completion.
4. Settings order is: “Recovery and backup” first, then “Appearance”, then “Connection details”, then a visually distinct “Danger zone”. Recovery contains the encrypted-backup panel and reminder; appearance contains the existing theme control; connection details contain node profiles and diagnostics; danger contains vault delete and local reset.
5. Node compatibility, the user-assigned network label, and routine preferences remain visually distinct. Diagnostic detail does not move into the danger area.
6. Destructive actions use existing typed confirmations (`DELETE`, `RESET`) and keep focus inside the dialog until it closes. No destructive control is the default focus target.

### Accessibility contract

1. Recipient and amount fields set `aria-invalid` and reference their error text through `aria-describedby`. Preparing with invalid input focuses the first invalid field and explains the blocked action in text.
2. Review and result transitions focus their new heading, not the first input, and do not steal focus during background balance refresh. “Change payment” returns focus to the review trigger or recipient field. Route changes continue to focus the view heading.
3. Disclosures use native `<details>` or a button with `aria-expanded` and `aria-controls`, work with Enter/Space, and preserve focus when expanded or collapsed.
4. One polite live region announces copy success, submission outcome changes, and confirmation status changes. Do not duplicate the same outcome in multiple live regions or announce every polling tick. Errors use `role="alert"` only when they appear in response to a user action.
5. Guidance text is at least 14 CSS px; form fields are at least 16 CSS px. Primary touch controls target at least 44×44 CSS px. Existing semantic color tokens, account identicons, palette, and reduced-motion behavior are preserved.
6. Changed flows meet WCAG 2.2 AA: at least 4.5:1 for normal text and 3:1 for large text and controls as applicable, 320px reflow, 200% zoom, keyboard-only operation, and visible focus. Motion respects `prefers-reduced-motion`.

### Payment-note decision gate

Payment notes are research and design only. The gate must produce `docs/plans/2026-12-03-payment-notes-design.md` and an explicit product/transport approval before any implementation slice exists.

The decision must distinguish three options rather than defaulting to one:

1. **Local-only annotation.** Stored as local metadata and explicitly not delivered to the recipient. The decision must still define privacy, backup/restore behavior, and whether the recipient ever sees it.
2. **Shareable off-chain note.** Requires an explicit delivery, privacy, authentication, retention, recovery, and hosting model, plus a new trust boundary.
3. **On-chain note.** Allowed only if reproduced against the pinned Helm protocol and proven compatible with standard recipient spendability, address derivation, and oracle behavior through a fixture or differential proof.

The decision matrix must cover: recipient discovery, whether the recipient sees the note, privacy, who can alter it, authentication, transaction binding, maximum UTF-8 length, retention, recovery, availability, ambiguous payment or note delivery, infrastructure cost, and dependency/license cost.

The design must answer what survives backup/restore, what happens when submission or note delivery is ambiguous, and how editing a reviewed note invalidates its review binding. It must never repurpose standard output `data`, reuse signing keys for encryption, add a messaging gateway route, or claim delivery without an approved design and evidence.

Acceptance is a reviewed document plus explicit approval. If no option is compatible, record that finding; do not silently substitute local annotations for delivered messages. Only after approval may the chosen model be split into small acceptance-tested implementation tasks.

### Documentation and release

The documentation slice updates these files against the delivered interface:

- `README.md`: first-use steps, backup file-plus-password limits, no seed phrase, Saved recipients as local metadata, Send all limits, QR permission/fallback, export privacy, and the forward-only database migration.
- `docs/user-guide.md`: everyday flows before protocol terminology; Sent payments local-only scope; unknown/rejected/confirmed guidance; recipient labels are not verification; filters/export; camera fallback.
- `docs/security.md`: local plaintext metadata, camera processing, CSV plaintext risk, node trust limits, and that notes are not delivered unless the gate approves a transport.
- `docs/troubleshooting.md`: backup/password recovery limits, failed download, node failure, QR permission/decoder failure, unknown outcomes, and reload recovery.
- `docs/release.md`: delivered/deferred scope, the note decision, the version-3 migration, and the release evidence summary.

Record the amendment to the original rebuild’s contacts/QR non-goals. Recovery and troubleshooting must never promise seed phrases, complete incoming history, verified network identity, or undelivered payment notes.

Release verification runs `npm run test`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run test:e2e`, `npm run test:differential`, `npm run test:integration`, and `npm run test:secrets`. Run `npm run test:docker` only if deployment behavior changed, and `npm audit` as recorded in `README.md`. The final report separates automated results from manual screen-reader, mobile, beginner, and experienced-user observations, and records notes as delivered only if their gate and implementation tasks were approved and completed.

## Error Handling

| Failure | Required behavior |
|---|---|
| First balance fetch fails with no cache | State is unknown, amount is `null`; never render zero |
| Refresh fails with an existing cache | Show last successful amount as stale with its timestamp and the error; keep pending caveats |
| Cache write fails after a successful read | Surface a storage error; do not present the unpersisted snapshot as fresh |
| Epoch advances during a refresh | Ignore the late response for freshness; keep stale/unknown and allow another refresh |
| Initial submission transaction fails after signing | Do not broadcast; discard the signed payload, persist nothing, and show a storage error |
| Broadcast succeeds but outcome persistence fails | Surface unknown with the hash and a do-not-retry warning; retain the durable `submitting` record |
| Crash after persisted submission before broadcast | Startup recovery changes it to `submission_unknown`; never rebroadcast |
| Unknown outcome or recovered attempt | Keep caveat across navigation/reload; permit read-only reconciliation; never infer a debit or acceptance from balance |
| Definitive rejection | Reconcile with a fresh node read; do not imply a debit |
| Confirmation count decreases | Commit the decrease, invalidate/refresh balance, warn without asserting a reorg |
| Offline, hidden, or locked | Retain last known values and caveats; defer automatic node work until eligible |
| Cross-tab message missed | Re-read durable state on focus/visibility/unlock; no false fresh state |
| Backup download fails | Show the error; do not set acknowledgment |
| Vault changes between export and acknowledgment | Refuse acknowledgment; require a new export |
| Recipient storage fails | Keep manual address entry usable; show the persistence error |
| Duplicate recipient address | Reject with a clear message; do not overwrite the existing record |
| Recipient revision conflict | Reload the list and ask the user to retry |
| Send all cannot produce a positive amount | Explain zero funds, invalid UTXOs, input limit, or overflow; leave amount unchanged |
| QR permission/camera/decoder unavailable | Specific error plus permanent paste/manual fallback |
| Scanned payload is not one raw address | Reject it; do not guess or partially accept |
| Export contains formula-like text | Prefix with apostrophe before CSV quoting |
| Activity storage read fails | Show a local-read error; keep the rest of the wallet usable |

## Testing Strategy

Tests extend the existing suites. UI-changing slices update affected browser helpers and locators in the same slice.

### Unit and component

| Area | Cases |
|---|---|
| Migration v2→v3 | New stores exist; old cache records become stale with epoch 0; vault/accounts/activity/settings survive; reset clears recipients and balance epochs but keeps preferences |
| Balance state | No cache + failed fetch → unknown, not zero; real empty UTXO set → fresh zero; stale retains last amount; epoch mismatch → stale; late response after bump ignored; cache-write failure surfaced; account/profile switch ignores superseded results |
| Submission atomicity | Persisted `submitting` before broadcast; transaction failure prevents broadcast; crash after persistence before broadcast recovers to unknown; outcome write failure returns unknown; no automatic retry; duplicate fingerprint still blocked |
| Confirmation transitions | Status and count changes bump epoch; decreased count commits and warns; rejected does not imply debit; unresolved caveats survive a fresh unchanged-UTXO read |
| Cross-tab | Two stores, missed `balance` message, focus/unlock re-read, no selected-account/profile switch during reconciliation |
| Profile changes | Edit/delete/selection marks caches stale and bumps every account/node epoch; profile edit during a first-ever refresh with no cache row still invalidates that read |
| Startup recovery | `reconciliationReady` starts false, becomes true only after successful recovery, returns false on failure, and retry success/failure transitions are explicit |
| Backup reminder | Download alone does not acknowledge; matching revision acknowledges; account addition between export and ack refuses; failed download shows error; reload keeps reminder |
| Home | Submitted payment → Home stale; unknown after reload shows caveat; confirmation update refreshes; no cache → unknown; no supply in primary summary |
| Send/review/result | Labels; field errors; focus first invalid; technical details; exact review fields; unknown result primary action; duplicate prevention |
| Receive | QR and copy within 390×844 bounds; raw payload unchanged |
| Recipients | Malformed record, duplicate address, concurrent revision conflict, long labels, keyboard-only flow, persistence failure fallback, no verification badge |
| Send all | Zero UTXOs, exact maximum, more than 255 inputs, invalid UTXOs, aggregate overflow, values above `Number.MAX_SAFE_INTEGER`, `refresh()` returning `undefined` after epoch invalidation, balance change after fill |
| QR | Valid raw address; uppercase normalized; `0x`/URI/URL rejected; permission denied; missing camera; decoder failure; tracks stopped on close/unmount/lock |
| Export | Large values, quotes, commas, line breaks, formula prefixes, missing profile/account, empty scope, exact amount strings, no keys/signatures/payloads |
| Trust wording | Header says network hint, not Internet/node fact; node compatibility stays separate; backup copy requires file and password; no forgotten-password recovery promise |
| Accounts/settings | “Account management” disclosure; “Show private key” label; password gate; remove confirmation; focus return; recovery-first settings order; danger-zone separation |
| Accessibility | Field `aria-invalid`/`aria-describedby`; first-invalid focus; review/result heading focus; disclosure keyboard operation; one polite live region; 14px/16px/44px/contrast/reduced-motion rules |
| Payment-note gate | Decision document exists; matrix includes all required rows; each option distinguished; approval recorded; no implementation task before approval |
| Documentation | README/user guide/security/troubleshooting/release describe delivered behavior; links and npm scripts resolve; no seed-phrase, history, network-verification, or undelivered-note claims |
| Release | All required gates recorded; differential/integration evidence where applicable; delivered/deferred scope truthful |

#### Fixed fixtures for Send all and export

`computeMaximumPayment` uses these exact fixtures:

Amounts are `bigint` values; the UI converts the result to an exact decimal string.

```text
utxos [5n, 7n, 9n]               -> amount 21n,    selected 3,   limitedBy 'utxos'
utxos [1n × 300]                 -> amount 255n,   selected 255, limitedBy 'input-limit'
utxos [MAX_U64, 1n]              -> amount MAX_U64, selected 1,  limitedBy 'u64'
utxos []                         -> amount null,   selected 0,   limitedBy null
utxos [9007199254740993n]        -> amount 9007199254740993n; UI string "9007199254740993"
utxos [nonzero data]             -> throws INVALID_UTXO; never returns a partial maximum
```

CSV fixtures use these exact expected cells. `accountName`, `nodeName`, and `networkLabel` are the exported user-controlled text columns:

```text
accountName "=SUM(A1:A2)"        -> "'=SUM(A1:A2)"
nodeName "a,b"                   -> "\"a,b\""
networkLabel "a\"b"              -> "\"a\"\"b\""
accountName "a\nb"               -> "\"a\nb\""
amount "9007199254740993"        -> 9007199254740993 (unchanged)
empty filtered scope             -> header row only
missing profile                  -> nodeProfileId plus an empty nodeName/networkLabel, never a fabricated profile
```

Named new test files:

- `tests/accounts/balance.test.tsx`
- `tests/accounts/recipient-store.test.ts`
- `tests/send/recipient-picker.test.tsx`
- `tests/send/scan-address.test.tsx`
- `tests/activity/export-payments.test.ts`

Existing files to extend include `tests/workflows/wallet.test.ts`, `tests/workflows/submission.test.ts`, `tests/workflows/activity.test.ts`, `tests/storage/migrations.test.ts`, `tests/vault/backup.test.tsx`, `tests/vault/vault-gate.test.tsx`, `tests/home/home-view.test.tsx`, `tests/send/send-view.test.tsx`, `tests/receive/receive-view.test.tsx`, `tests/activity/activity-view.test.tsx`, `tests/accounts/accounts-view.test.tsx`, `tests/settings/settings-view.test.tsx`, `tests/app/providers.test.tsx`, `tests/app/router.test.ts`, `tests/app/shell.test.tsx`, `tests/e2e/a11y.spec.ts`, and `tests/docs/docs.test.ts`.

### Browser and accessibility

Playwright scenarios cover desktop Chromium, Firefox, WebKit, mobile Chrome, and mobile Safari where configured. Update `tests/e2e/helpers.ts`, `tests/e2e/send.spec.ts`, `tests/e2e/vault.spec.ts`, `tests/e2e/qr.spec.ts`, `tests/e2e/a11y.spec.ts`, and `tests/e2e/recovery.spec.ts` in the slices that change their controls.

Required journeys:

- Create → defer or save backup → unlock → Home → Send → review → confirm → Sent payments.
- Submitted/pending, confirmed, rejected, and unknown outcomes, including reload after unknown.
- Home balance after a submission from another tab.
- Saved recipient selection and address change invalidating review.
- Send all at the protocol maximum and after a balance change.
- QR permission denial and manual fallback; camera tracks stopped after lock/navigation.
- Filters and CSV download with formula-like labels.
- Keyboard-only review/result/disclosures; 200% zoom; 320px reflow; light/dark contrast.

### Manual verification

- Beginner sessions with at least five crypto beginners using only the deterministic local stub and disposable accounts. At least four must independently find a balance, share an address, review the correct payment, explicitly confirm sending, and find its status without protocol explanations.
- Every participant must choose the safe next action for submitted-zero-confirmation, later-confirmed, definitively rejected, and unknown-after-reload outcomes. Any unsafe recovery or duplicate-send misunderstanding blocks release and requires a fix plus a repeated affected scenario.
- At least two experienced users confirm node switching, raw-key recovery, transaction inspection, and exports remain discoverable.
- Screen-reader checks cover field errors, disclosures, copy feedback, node failures, and confirmation changes without excessive announcements.

### Release gates

The documentation and release slice is complete only when the recorded evidence includes:

- `npm run test`, `npm run typecheck`, `npm run lint`, `npm run build`.
- `npm run test:e2e` across the configured desktop and mobile projects.
- `npm run test:differential` for planner/serialization changes and `npm run test:integration` for signed payment behavior.
- `npm run test:secrets`; `npm run test:docker` only when deployment behavior changed.
- `npm run test -- tests/docs` after documentation updates.
- The payment-note decision document and explicit approval, or an explicit deferred record.
- Beginner and experienced-user observations recorded separately from automated results, including every unsafe recovery or duplicate-send finding and its repeat outcome.
- A truthful delivered/deferred scope statement; unresolved notes are not reported as a completed messaging feature.

## Migration Path

1. Bump `WALLET_DB_VERSION` to `3` and add migration `3`.
2. Create `balanceEpochs` and `recipients`.
3. Iterate existing `cache` records and rewrite them as `{ ...record, stale: true, epoch: 0 }`. Do not create balance records that did not exist.
4. Leave vault, accounts, activity, and settings unchanged. Existing unresolved activity remains unresolved and is handled by startup recovery.
5. On first boot after upgrade, recovery runs before `ready`. Existing caches are stale until a successful refresh.
6. Existing encrypted backups remain valid and unchanged. Recipients and the backup reminder are local public metadata and are not added to the encrypted backup format.
7. Extend `clearVaultData` to include `RECIPIENTS_STORE` and `BALANCE_EPOCH_STORE` in the same readwrite transaction, and delete `BACKUP_REMINDER_KEY` from `settings`. Theme, node profiles, selected ids, and other unrelated preferences remain. Account deletion that does not delete the vault naturally renews the backup reminder through the changed envelope revision.
8. The schema upgrade is forward-only. An older build opening the version-3 database will fail; users should download a backup before upgrading if they may downgrade. The release notes must state this.

### Delivery sequence

Each slice leaves the app usable, updates its own browser helpers, and passes its targeted tests before the next checkpoint. The release slice consolidates cross-feature evidence; it is not the first repair of a renamed or removed control.

| Slice | Outcome | Gate |
|---|---|---|
| 1. Truthful foundations | Recovery/connectivity wording; shared balance hook; durable epoch invalidation; cross-tab reconciliation | Checkpoint A0: pre-payment snapshots cannot remain fresh; unknown never displays as zero |
| 2. First use | Revision-bound backup reminder; creation-success backup/deferral/inline unlock | Checkpoint A: custody and lock semantics unchanged; onboarding browser tests updated |
| 3. Everyday payments | Balance-first Home; Send/review/results; compact Receive | Checkpoint B: desktop/mobile core journey reviewed with beginners |
| 4. Management and clarity | Sent payments, account management disclosures, settings grouping, accessibility | Checkpoint C: core critique resolved without removing technical controls |
| 5. Practical power | Saved recipients, Send all | Checkpoint D: recipient integrity and protocol maximum proven |
| 6. Capture and records | QR scanning with fallback; filters and safe export | Checkpoint E: supported-browser and local-metadata privacy reviewed |
| 7. Payment notes | Evidence-backed transport decision only | Separate explicit product/transport approval before implementation |
| 8. Documentation and release | Accurate help, regression evidence, usability acceptance | Final approval gate: all release gates and human review pass |

If no note transport is approved, notes remain explicitly deferred and the full requested scope is not reported as complete.

## Open Questions

| Question | Owner | Resolution point |
|---|---|---|
| Which payment-note transport, if any, is acceptable? | Product + protocol maintainers | After the separate decision gate; no implementation task exists before approval |
| Does native `BarcodeDetector` cover the supported browser set well enough to avoid bundling `jsqr`? | Frontend | During the QR slice, before changing dependency manifests |

## Risks and Mitigations

| Risk | Mitigation |
|---|---|
| Stale or synthetic zero shown as real funds | Explicit unknown state; no zero record on failed first fetch; epoch match required |
| Refresh races show the wrong account/node balance | Key by account/profile/revision; abort or ignore superseded work; epoch re-check |
| Profile edit or delete leaves an in-flight read fresh | Mark affected caches stale and bump every cached account/node epoch |
| Cross-tab balance message is missed | Re-read durable epoch/activity on focus, visibility, pageshow, and unlock |
| Pre-payment balance remains fresh after sending | Atomic submission + epoch bump; second bump after outcome; startup/cross-tab reconciliation |
| Convenience features weaken review or duplicate protection | Reuse one-shot submission; stale-review and unknown-outcome regressions; no auto-prepare |
| QR decoder or camera unavailable | Capability errors and permanent manual fallback |
| Contact label creates false trust | Full address always on review; no verified badge |
| Download receipt overstates backup safety | Separate download, acknowledgment, and revision check |
| Export leaks metadata or injects formulas | Local-only scope, formula-safe escaping, no keys/signatures/payloads |
| Note transport breaks protocol or trust | Decision gate; ship independent improvements separately |
| Old build opens version-3 database | Document forward-only migration and backup-before-upgrade |

## Decision Log

| Decision | Options considered | Chosen | Rationale |
|---|---|---|---|
| Beginner/expert handling | Global mode switch; per-task disclosure | Progressive disclosure | Avoids maintaining two interfaces and keeps evidence available in context |
| Balance invalidation source | Derive from activity timestamps; durable epoch marker | Durable epoch marker | Survives reload, late responses, and cross-tab delivery; explicit rather than inferred |
| Atomicity boundary | Separate activity and marker writes; one transaction | One IndexedDB transaction | A crash cannot leave a fresh cache after a persisted submission |
| First-fetch failure | Synthetic stale zero; unknown | Unknown with `amount: null` | Zero is a factual claim the wallet cannot make without a successful read |
| Cache freshness | Timestamp comparison; epoch equality | Epoch equality plus `stale` flag | Request start time, not response time, decides whether a read may publish freshness |
| Balance for Home and Send | Duplicate refresh logic; shared hook | Shared `useAccountBalance` | One source of truth for states, races, caveats, and scheduling |
| Recipient persistence | Settings key; dedicated object store | Dedicated `recipients` store | Unique address index, conflict handling, and clean reset semantics |
| Navigation naming | Rename route; keep route and change label | Label “Sent payments”, route `#/activity` | Preserves bookmarks and tests while making the scope understandable |
| Send all definition | Full displayed balance; validated prefix maximum | Validated prefix maximum | Matches node-ordered selection, 255-input limit, and `u64` aggregate |
| QR decoder | Native only; bundled `jsqr`; server decode | Native with local `jsqr` fallback | Local-only decoding, broad coverage, manual fallback always present |
| QR payload validation | Reuse `assertHex`; separate strict validator | Separate strict raw-address validator | `assertHex` trims and strips `0x`, which would accept values the scanner must reject |
| Backup acknowledgment | Download event; explicit confirmation | Explicit confirmation bound to exported revision | A download does not prove the file was saved, and a changed vault must not inherit an old acknowledgment |
| Export safety | Raw CSV; formula-safe CSV | Formula-safe CSV | Prevents spreadsheet execution while preserving exact amount strings |
| Sync ownership | Private vault methods; one shared bus; per-feature channels | One `WalletServices.sync` bus | One subscription and one message shape across payment, profile, and recipient changes |
| Profile invalidation | Rely only on `profileVersion`; bump epochs for affected pairs | Mark stale and bump affected pairs | In-flight refreshes cannot publish freshness across a profile edit or deletion |
| Payment notes | Generic “add notes” task; gated decision | Gated decision, no implementation | Transport, privacy, delivery, and protocol compatibility are unresolved |
| Migration strategy | Avoid schema change; add stores | Version 3 stores, forward-only | Clean atomicity and reset behavior; rollback limitation documented |

## Approval Boundaries

This spec is a draft, not approval to build. Review the proposed information hierarchy, backup deferral behavior, local-metadata policy, and convenience-feature scope before implementation. Payment-note transport and its implementation require a separate explicit decision after the note gate. Human review must approve the spec before any implementation slice starts.
