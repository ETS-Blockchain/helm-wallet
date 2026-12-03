---
id: aw-20261203-helm-usability-core
title: "Helm Wallet truthful balance and core usability"
type: feature
status: completed
created: "2026-12-03T11:45:00Z"
updated: "2026-12-03T14:58:00Z"
git_tracked: true
evaluator_enabled: true
total_tasks: 14
completed_tasks: 14
failed_tasks: 0
current_wave: 9
total_waves: 9
---

## Intake Summary

- **Task**: Implement the T01–T09 core usability slice from the approved spec: truthful connectivity/recovery language, payment-aware balance state, revision-bound backup reminder, first-use backup, balance-first Home, clearer Send/review/result, compact Receive, honest Sent payments, deliberate account/settings management, and accessibility hardening.
- **Type**: feature
- **Complexity**: complex
- **Problem**: The wallet exposes technical evidence but not a beginner-legible primary experience. Balance freshness is owned by Send, first refresh can synthesize zero, submission does not invalidate cached balances, Home has no account balance, and several views hide or mislabel everyday actions.
- **Success Criteria**: Unknown never displays as zero; a persisted submission cannot leave a pre-payment balance looking fresh after reload or in another tab; first-use backup is revision-bound and explicit; Home leads with account and node-reported balance; Send/Receive/Sent payments/accounts/settings meet the approved labels, states, and accessibility rules; every changed flow has component and targeted browser coverage.
- **Constraints**: Browser-only custody; no protocol/gateway change; no new third-party runtime assets; no direct node requests; no skipped tests or suppressions; every changed browser helper/locator is updated in the owning task; no commit by the agent.
- **Dependencies**: Approved spec `docs/plans/2026-12-03-helm-wallet-usability-design.md`; existing completed core/UI boards archived under `.absolute-work/archive/`; React 19, TypeScript 6, Vite 8, Vitest 5, Playwright, Tailwind 4.
- **Edge Cases**: No cache plus failed first fetch; epoch advance during refresh; crash after persisted submission before broadcast; outcome-write failure after broadcast; confirmation decrease; reload/recovery; two tabs; lock/offline/hidden; profile edit during first refresh; backup changed between export and acknowledgment; 390×844 receive layout; 320px reflow; 200% zoom; reduced motion; keyboard-only review/result.
- **Spec**: `docs/plans/2026-12-03-helm-wallet-usability-design.md`
- **Board Persistence**: git-tracked
- **Session Boundary**: This board owns T01–T09 only. T10–T17 (recipients, Send all, QR scanning, filters/export, payment-note gate, documentation, final release verification) remain explicit Session B work.

## Design Decisions

- **Freshness**: Durable per account/node epoch in IndexedDB. Cache is fresh only when `epoch` matches and `stale === false`.
- **Atomicity**: `submitting` activity and epoch bump commit in one transaction before broadcast. Outcome and confirmation transitions bump again in the same transaction.
- **Unknown vs zero**: No synthetic zero. `amount: null` means unknown; `'0'` is a real successful empty-UTXO read.
- **One balance source**: `useAccountBalance` owns balance reads, refresh, pending caveats, and request races for Home and Send.
- **Profile invalidation**: Profile edit/delete/selection marks caches stale and bumps every account/node epoch for that profile, including first-ever reads with no cache.
- **Backup**: Download and acknowledgment are separate. Acknowledgment binds to the exact exported envelope revision.
- **Navigation**: “Sent payments” label keeps `#/activity` and the `activity` id.
- **Accessibility**: Field errors associated, meaningful focus moves, one polite live region, 14px guidance, 16px inputs, 44px primary touch targets, WCAG 2.2 AA.
- **Session split**: Build T01–T09 now; create a new board for T10–T17 after this board converges.
- **No auto-commit**: Execution leaves changes uncommitted; the user commits.

## Project Conventions

- **Package manager**: npm with `package-lock.json`.
- **Language/runtime**: TypeScript 6, React 19, browser ES2023, Vite 8, Node types 24.
- **Styling**: Tailwind CSS 4 through PostCSS with semantic color tokens and class-based dark theme.
- **Test runner**: Vitest 5 + jsdom + Testing Library; Playwright for browser flows.
- **Linter**: ESLint 9 flat config with typescript-eslint, React hooks, React refresh.
- **Build system**: `tsc -b && vite build`.
- **Scripts**: `npm run test`, `test:e2e`, `test:differential`, `test:integration`, `test:secrets`, `lint`, `typecheck`, `build`.
- **Directory conventions**: `src/app/` shell/shared UI; `src/features/{accounts,activity,home,receive,send,settings,vault}/`; `src/lib/{helm,storage,vault,workflows}/`; tests mirror under `tests/`.
- **Verification rule**: Run project scripts after every task. No skipped failing tests, `@ts-ignore`, or lint suppression.
- **Accessibility rule**: Every control labelled; visible focus; keyboard operation; status/error announcements; 44px primary touch targets; reduced-motion support; WCAG 2.2 AA contrast.
- **Secret rule**: No password, key, signed payload, or vault ciphertext in logs, DOM attributes, URL state, or test snapshots.

## Task Graph

### Sub-tasks

| ID | Title | Type | Size | Dependencies | Wave | Run | Status |
|----|-------|------|------|--------------|------|-----|--------|
| AW-201 | Correct trust and recovery language | code | M | - | 1 | parallel | done |
| AW-202 | Add DB v3 balance epochs, recipients store, and atomic repositories | code | M | - | 1 | seq | done |
| AW-203 | Make balance refresh and preparation epoch-aware and zero-safe | code | M | AW-202 | 2 | seq | done |
| AW-204 | Invalidate balances atomically on submission and confirmation changes | code | M | AW-202, AW-203 | 3 | seq | done |
| AW-205 | Add shared balance hook and cross-tab reconciliation | code | M | AW-202, AW-203, AW-204 | 4 | seq | done |
| AW-206 | Bind backup acknowledgment to exported revision and integrate first use | code | M | AW-201 | 4 | parallel | done |
| AW-209 | Compact Receive into one card | code | M | AW-201 | 4 | parallel | done |
| AW-210 | Present honest Sent payments records | code | M | AW-201 | 4 | parallel | done |
| AW-207 | Build the balance-first Home | code | M | AW-201, AW-205, AW-206 | 5 | parallel | done |
| AW-208 | Clarify Send form, review, and submission outcomes | code | M | AW-201, AW-203, AW-205 | 5 | parallel | done |
| AW-211 | Make accounts/settings deliberate and harden accessibility | code | M | AW-207, AW-208, AW-209, AW-210 | 6 | seq | done |
| AW-212 | Self-review and simplify all changes | test | M | AW-201, AW-202, AW-203, AW-204, AW-205, AW-206, AW-207, AW-208, AW-209, AW-210, AW-211 | 7 | seq | done |
| AW-213 | Validate every T01–T09 requirement against the spec | test | M | AW-212 | 8 | seq | done |
| AW-214 | Run full Session A verification | test | M | AW-213 | 9 | seq | done |

### Dependency Graph

```text
[W1] AW-202 DB v3 + atomic repositories   (seq — shared storage contract)
     AW-201 trust/recovery language       (parallel — disjoint UI copy/tests)
        │
        ├──> [W2] AW-203 epoch-aware wallet workflows
        │             │
        │             └──> [W3] AW-204 atomic submission/confirmation invalidation
        │                           │
        │                           └──> [W4] AW-205 shared balance hook + cross-tab reconciliation
        │                                      │
        │                                      ├──> [W5] AW-207 balance-first Home ──┐
        │                                      └──> [W5] AW-208 Send/review/result ──┤
        │                                                                              │
        ├──> [W4] AW-206 backup revision + first use ──────────────────────────────────┤
        ├──> [W4] AW-209 compact Receive ──────────────────────────────────────────────┤
        └──> [W4] AW-210 Sent payments records ────────────────────────────────────────┤
                                                                                       v
                                                                             [W6] AW-211 accounts/settings + a11y
                                                                                       │
                                                                             [W7] AW-212 self-review
                                                                                       │
                                                                             [W8] AW-213 requirements validation
                                                                                       │
                                                                             [W9] AW-214 full verification
```

### Wave Assignments

- **Wave 1 (2 tasks)**: AW-202 [seq — DB/migration blocker], AW-201 [parallel-safe — AppShell/VaultGate copy, disjoint from storage].
- **Wave 2 (1 task)**: AW-203 [seq — depends on DB contract].
- **Wave 3 (1 task)**: AW-204 [seq — depends on epoch-aware workflows].
- **Wave 4 (4 tasks)**: AW-205 [seq — shared provider/context], AW-206 [parallel — vault/backup files], AW-209 [parallel — receive files], AW-210 [parallel — activity/router files]. AW-205 touches providers/context; AW-210 touches AppShell nav; disjoint.
- **Wave 5 (2 tasks)**: AW-207 [parallel — HomeView], AW-208 [parallel — SendView/PaymentReview/useSendDraft]. Both depend on AW-205; disjoint files.
- **Wave 6 (1 task)**: AW-211 [seq — cross-cutting accessibility and settings].
- **Wave 7 (1 task)**: AW-212 [seq — review all changes].
- **Wave 8 (1 task)**: AW-213 [seq — requirements traceability].
- **Wave 9 (1 task)**: AW-214 [seq — full verification].

## Tasks

### AW-201: Correct trust and recovery language

- **Type**: code
- **Size**: M
- **Dependencies**: none
- **Wave**: 1  **Run**: parallel
- **Status**: done
- **Description**: Replace the header “Online/Offline” network claim with a browser connectivity hint, keep node compatibility and user-assigned network identity separate, and make every backup surface state that the encrypted file plus its password are both required.

#### Research Notes
- Key files: `src/app/AppShell.tsx` (header badges and offline banner), `src/features/vault/VaultGate.tsx` (creation success copy), `src/features/home/HomeView.tsx` (offline notice), `src/features/send/useSendDraft.ts` and `src/features/send/SendView.tsx` (offline copy), `src/features/vault/BackupView.tsx`.
- Reusable code: `Badge`, `InlineNotice`, `Icon`, existing lock/node status components.
- Risks: replacing one overclaim with another; conflating browser connectivity with node reachability; leaving tests that assert only label presence; accidentally implying backup recovers a forgotten password.

#### Execution Plan
- Files to create/modify: `src/app/AppShell.tsx`, `src/features/vault/VaultGate.tsx`, `src/features/home/HomeView.tsx`, `src/features/send/SendView.tsx`, `src/features/send/useSendDraft.ts`, `src/features/vault/BackupView.tsx`.
- Test files: `tests/app/shell.test.tsx`, `tests/vault/vault-gate.test.tsx`, `tests/home/home-view.test.tsx`, `tests/send/send-view.test.tsx`.
- Approach: Header shows “Network hint: online/offline” (compact “Online hint”/“Offline hint”) with accessible description that it does not prove Internet or node reachability. Offline banner says the browser reports no connection and node work stays disabled; it does not claim the node is unreachable. Keep node compatibility (`Ready`/`Unreachable`/`Incompatible`) and the user-assigned network label visually separate. Backup copy states: encrypted backup requires both file and password; there is no separate recovery key; a forgotten password cannot be recovered from the backup alone.
- Acceptance criteria:
  - [ ] No header badge asserts Internet or node reachability from `navigator.onLine`.
  - [ ] Node compatibility remains distinct from browser connectivity and network label.
  - [ ] All backup surfaces use the file-plus-password meaning.
  - [ ] Tests assert the meanings, not just the new labels.
- Test cases: online/offline hint copy and description; node-ready plus browser-offline combination; backup creation success, settings backup, and restore copy; no forgotten-password recovery promise.

#### Verification
- Signals: PASS
- Tests: 487/487 full unit/component; targeted shell/Home/vault/backup 37/37; Playwright resilience 2/2 Chromium.
- Lint: clean   Type Check: pass   Build: pass
- Copy: state-dependent online/offline hints, network hint distinct from node compatibility, file+password wording on VaultGate/Backup/Restore/delete/reset.
- Evaluator Score: 4.6/5.0 final (2.5/5.0 initial)
- Verdict: PASS  Iteration: 2/5

### AW-202: Add DB v3 balance epochs, recipients store, and atomic repositories

- **Type**: code
- **Size**: M
- **Dependencies**: none
- **Wave**: 1  **Run**: seq
- **Status**: done
- **Description**: Add the version-3 IndexedDB schema, balance reconciliation repository, atomic activity-plus-epoch transitions, recipients store, sync message types, and reset semantics required by the usability spec.

#### Research Notes
- Key files: `src/lib/storage/db.ts`, `src/lib/storage/migrations.ts`, `src/lib/storage/sync.ts`, `src/lib/storage/activity.ts`, `src/lib/vault/service.ts` (`clearVaultData` caller).
- Reusable code: `requestResult`, `transactionComplete`, `abortQuietly`, `createRepositories`, existing activity/settings/cache repositories.
- Risks: migration leaving old cache fresh; creating synthetic cache rows; non-atomic activity/epoch writes; reset preserving financial metadata; new store names drifting from the spec.

#### Execution Plan
- Files to create/modify: `src/lib/storage/db.ts`, `src/lib/storage/migrations.ts`, `src/lib/storage/sync.ts`, `src/lib/workflows/submission.ts` and `src/lib/workflows/activity.ts` only if repository signatures require it (prefer interface additions here, behavior in AW-204).
- Test files: `tests/storage/migrations.test.ts`, `tests/workflows/submission.test.ts` (repository atomicity cases), `tests/app/providers.test.tsx` only if reset wiring needs coverage.
- Approach: Bump `WALLET_DB_VERSION` to 3. Add `BALANCE_EPOCH_STORE = 'balanceEpochs'` with key path `['accountId','nodeProfileId']` and `RECIPIENTS_STORE = 'recipients'` with key path `id`, unique `address` index, `createdAt` index. Migration marks every old cache record `{ stale: true, epoch: 0 }`. Add `CachedBalance.epoch`, `BalanceEpoch`, `BalanceInvalidationReason`, `BalanceReconciliationRepository` with `get`, `bump`, `bumpForNode`. Add `createWithBalanceInvalidation`, `putWithBalanceInvalidation`, `compareAndPutWithBalanceInvalidation` using one transaction over activity + epochs. Extend `VaultSyncMessage` with `balance` and `recipients`. Extend `clearVaultData` to clear recipients/epochs and delete the backup reminder key while preserving theme/profiles.
- Acceptance criteria:
  - [ ] v2→v3 creates both stores and marks all old cache rows stale with epoch 0.
  - [ ] `bump` and `bumpForNode` serialize and create epochs even when no cache row exists.
  - [ ] Activity/epoch atomic methods abort together and never leave a fresh cache.
  - [ ] Reset clears recipients/epochs/reminder but keeps unrelated settings.
- Test cases: migration field/index assertions; old cache stale; bump concurrency; profile bump with no cache; atomic write failure; reset retention; sync message validation.

#### Verification
- Signals: PASS
- Tests: 487/487 full unit/component; 19/19 targeted storage + sync.
- Lint: clean   Type Check: pass   Build: pass
- Storage: DB v3 stores/indexes; legacy cache stale+epoch 0; atomic activity/epoch transitions; concurrency, mismatch, and rollback coverage; reset retention.
- Evaluator Score: 4.30/5.0
- Verdict: PASS  Iteration: 1/5

### AW-203: Make balance refresh and preparation epoch-aware and zero-safe

- **Type**: code
- **Size**: M
- **Dependencies**: AW-202
- **Wave**: 2  **Run**: seq
- **Status**: done
- **Description**: Remove the synthetic stale zero, stamp every cache write with the captured epoch, expose invalidated-read state, and carry the epoch through preparation and plan refetch.

#### Research Notes
- Key files: `src/lib/workflows/wallet.ts`, `src/lib/storage/db.ts`, `tests/workflows/wallet.test.ts`, `tests/workflows/fixtures.ts`.
- Reusable code: `refreshAccount`, `storeStale`, `fetchFreshUtxos`, `preparePayment`, `refetchAndVerifyPlan`, `isPreparationEnabled`, `WalletWorkflowError`.
- Risks: late response overwriting freshness; cache write without epoch; preparation returning a review based on an invalidated read; breaking existing callers/tests.

#### Execution Plan
- Files to create/modify: `src/lib/workflows/wallet.ts`.
- Test files: `tests/workflows/wallet.test.ts`, `tests/workflows/fixtures.ts`.
- Approach: `storeStale` returns the previous stale record or `undefined`, never creates zero. Add `reconciliation` to refresh/prepare/refetch inputs. Capture epoch before node work, write every cache record with it, re-read after write, and return `invalidatedDuringRead` or throw `BALANCE_INVALIDATED`. Add `PreparedPayment.epoch`. `isPreparationEnabled(cache, epoch)` requires epoch match and not stale. Update `WalletWorkflowErrorCode` and messages.
- Acceptance criteria:
  - [ ] Failed first fetch produces no cache row and unknown state.
  - [ ] Successful empty UTXO read produces `'0'` only with matching epoch and `stale: false`.
  - [ ] Late reads cannot publish freshness after an epoch advance.
  - [ ] Prepared payments carry the epoch used for their cache write.
- Test cases: no-cache failure; empty success; stale retention; epoch advance during read; cache-write failure; preparation invalidated; exact large amounts.

#### Verification
- Signals: PASS
- Tests: 495/495 full unit/component; 24/24 wallet workflow.
- Lint: clean   Type Check: pass   Build: pass
- Behavior: no synthetic zero; real empty UTXO read is `'0'`; epoch captured/stamped; invalidated reads repair persisted cache to stale; `PreparedPayment.epoch`; `BALANCE_INVALIDATED`; strict `isPreparationEnabled(cache, epoch)`; refreshNode does not claim success on invalidated/storage-failed reads.
- Tests added: empty UTXO, no-cache failure, refresh epoch advance, repair-write failure, prepare invalidation, refetch invalidation, refetch without reconciliation, cache epoch mismatch.
- Evaluator Score: 4.00/5.0 final (3.20/5.0 initial)
- Verdict: PASS  Iteration: 2/5

### AW-204: Invalidate balances atomically on submission and confirmation changes

- **Type**: code
- **Size**: M
- **Dependencies**: AW-202, AW-203
- **Wave**: 3  **Run**: seq
- **Status**: done
- **Description**: Persist the submitting record plus epoch bump before broadcast, bump again on outcome, bump on every confirmation/status change, and preserve unknown outcomes when post-broadcast persistence fails.

#### Research Notes
- Key files: `src/lib/workflows/submission.ts`, `src/lib/workflows/activity.ts`, `src/lib/storage/db.ts`, `src/lib/storage/activity.ts`, `tests/workflows/submission.test.ts`, `tests/workflows/activity.test.ts`.
- Reusable code: `submitPayment`, `recoverAbandonedSubmissions`, `refreshConfirmations`, `compareAndPut`, `isBlockingActivityStatus`, `hasBroadcastAcceptance`.
- Risks: broadcast before durable invalidation; generic error after broadcast inviting retry; confirmation update without epoch bump; recovery leaving pre-payment cache fresh.

#### Execution Plan
- Files to create/modify: `src/lib/workflows/submission.ts`, `src/lib/workflows/activity.ts`, `src/lib/storage/activity.ts`.
- Test files: `tests/workflows/submission.test.ts`, `tests/workflows/activity.test.ts`.
- Approach: Replace activity create/put/compare calls with the atomic invalidation methods. Submission: verify plan, sign once, commit `submitting` + epoch, broadcast once, commit outcome + epoch. If the outcome commit fails, return `submission_unknown` with `persistenceWarning` and keep the durable `submitting` record. Recovery: every `submitting`→`submission_unknown` commits with an epoch bump. Confirmation changes and decreases use `compareAndPutWithBalanceInvalidation`.
- Acceptance criteria:
  - [ ] `submitting` and epoch commit before broadcast; transaction failure prevents broadcast.
  - [ ] Outcome commit bumps again; failure returns unknown, not a generic retryable error.
  - [ ] Recovery and every changed confirmation/status bump the epoch.
  - [ ] No automatic rebroadcast or local debit inference.
- Test cases: atomic create failure; crash after persistence before broadcast; outcome-write failure; submitted/rejected/unknown; confirmation increase/decrease; rejected no debit; duplicate fingerprint still blocked.

#### Verification
- Signals: PASS
- Tests: 498/498 full unit/component; 42/42 targeted workflow; 2/2 result-view copy.
- Lint: clean   Type Check: pass   Build: pass
- Atomicity: `submitting`+epoch before broadcast; outcome+epoch after; post-broadcast write failure returns unknown with warning and leaves durable `submitting`; recovery/confirmation use atomic compare-and-put.
- UI: persistence warning replaces the false no-201 claim on that path.
- Evaluator Score: 4.50/5.0
- Verdict: PASS  Iteration: 1/5

### AW-205: Add shared balance hook and cross-tab reconciliation

- **Type**: code
- **Size**: M
- **Dependencies**: AW-202, AW-203, AW-204
- **Wave**: 4  **Run**: seq
- **Status**: done
- **Description**: Extract the shared balance lifecycle into `useAccountBalance`, run startup recovery before ready, expose pending caveats, and reconcile durable state on sync/focus/visibility/pageshow/unlock without switching the selected account or node.

#### Research Notes
- Key files: `src/app/providers.tsx`, `src/app/appContext.ts`, `src/lib/storage/sync.ts`, `src/lib/workflows/submission.ts`, `src/features/send/useSendDraft.ts`.
- Reusable code: `refreshAccount`, `isPreparationEnabled`, `recoverAbandonedSubmissions`, `createVaultSync`, `reconciliation` repository.
- Risks: duplicate refresh logic; stale startup cache; missed cross-tab messages; reconciliation changing selection; hook re-reading on every activity heartbeat.

#### Execution Plan
- Files to create/modify: `src/features/accounts/useAccountBalance.ts` (new), `src/app/providers.tsx`, `src/app/appContext.ts`, `src/features/send/useSendDraft.ts` (consume hook), `src/lib/storage/sync.ts` only if AW-202 left gaps.
- Test files: `tests/accounts/balance.test.tsx` (new), `tests/app/providers.test.tsx`, `tests/send/send-view.test.tsx`.
- Approach: Create one sync bus, pass it to `VaultService.open`, expose `services.sync`. Boot awaits recovery before `ready`; track `reconciliationReady`/`reconciliationError` and retry on unlock/focus/pageshow/manual action. Hook keyed by account/profile/profileVersion, reads cache+epoch+activity, aborts superseded reads, returns `unknown|loading|fresh|stale`, `amount: null` for unknown, pending caveats, `refresh()` returning a valid cache or `undefined`. Subscribe to `balance`/`activity`/`accounts` messages and focus/visibility; increment revisions without selection changes.
- Acceptance criteria:
  - [ ] Home and Send consume one balance state, not two.
  - [ ] Recovery completes before caches can display fresh.
  - [ ] Missed cross-tab messages recover on focus/visibility/pageshow/unlock.
  - [ ] Reconciliation never changes selected account/profile.
  - [ ] Pending caveats survive navigation/reload.
- Test cases: no-cache failure unknown; late response ignored; two tabs; missed message; lock/offline deferral; focus/unlock retry; recovery failure fail-closed; no selection switch.

#### Verification
- Signals: PASS
- Tests: 506/506 full unit/component; 8/8 balance hook.
- Lint: clean   Type Check: pass   Build: pass
- Hook: keyed snapshot, recovery fail-closed, unknown/fresh/stale, pending caveats across remount, account-switch no leak, cross-account prep block.
- Reconciliation: sync/focus/visibility/pageshow/unlock, balance message on refresh, recovery broadcast, superseded token handling.
- Evaluator Score: 4.15/5.0 final (2.63/5.0 initial)
- Verdict: PASS  Iteration: 3/5

### AW-206: Bind backup acknowledgment to exported revision and integrate first use

- **Type**: code
- **Size**: M
- **Dependencies**: AW-201
- **Wave**: 4  **Run**: parallel
- **Status**: done
- **Description**: Export the vault with a revision hash, separate download from explicit acknowledgment, refuse stale acknowledgments, renew reminders on account changes, and integrate backup plus deferral into the creation-success step with inline unlock.

#### Research Notes
- Key files: `src/lib/vault/service.ts` (`exportBackup`), `src/features/vault/BackupView.tsx`, `src/features/vault/VaultGate.tsx`, `src/features/vault/UnlockView.tsx`, `src/features/vault/backupReminder.ts` (new), `src/lib/storage/db.ts` settings repo.
- Reusable code: `exportBackup`, `serializeVault`, `settings.get/put`, `InlineNotice`, `Button`.
- Risks: treating download as proof; acknowledging a newer unexported revision; stale cross-tab reminder; extending encrypted backup format with local metadata; blocking unlock.

#### Execution Plan
- Files to create/modify: `src/lib/vault/service.ts` (`exportBackupWithRevision`, `currentBackupRevision`), `src/features/vault/backupReminder.ts` (new), `src/features/vault/BackupView.tsx`, `src/features/vault/VaultGate.tsx`.
- Test files: `tests/vault/backup.test.tsx`, `tests/vault/vault-gate.test.tsx`, `tests/e2e/helpers.ts`, `tests/e2e/vault.spec.ts`.
- Approach: Hash the exact serialized envelope with SHA-256. Download captures the revision; “I saved this backup” re-reads current revision and stores `helm.backupReminder.v1` only on match. Download failure shows an error and no acknowledgment. Account add/rename changes the envelope revision and renews the reminder; cross-tab `accounts` refreshes it. Creation success shows the backup panel, explicit “I’ll do this later”, and the unlock form inline; remove the intermediate Unlock button. Preserve restore validation, password clearing, and cross-tab lock.
- Acceptance criteria:
  - [ ] Download alone never acknowledges.
  - [ ] Matching revision acknowledges; changed revision refuses and requires re-export.
  - [ ] Failed download does not acknowledge.
  - [ ] Creation success supports backup, deferral, and inline unlock without changing lock semantics.
  - [ ] Browser helpers no longer click the removed intermediate button.
- Test cases: download-only; ack match/mismatch; failed download; account add between export/ack; reload reminder; creation defer/unlock; cross-tab account change.

#### Verification
- Signals: PASS
- Tests: 524/524 full unit; 99/99 vault targeted; vault Chromium E2E pass.
- Lint: clean   Type Check: pass   Build: pass
- Backup: SHA-256 revision binding; download separated from acknowledgment; stale revision refused; failed download never acknowledges; reminder renews on account/cross-tab changes.
- First use: creation success shows backup panel, explicit deferral, inline unlock; intermediate Unlock button removed; helper/scenarios updated.
- Follow-up fixed: deferred state is keyed to created account, so reset + new vault does not inherit deferral.
- Evaluator Score: 4.50/5.0
- Verdict: PASS  Iteration: 1/5

### AW-209: Compact Receive into one card

- **Type**: code
- **Size**: M
- **Dependencies**: AW-201
- **Wave**: 4  **Run**: parallel
- **Status**: done
- **Description**: Put account identity, QR, exact address, copy action, and copy feedback in one receiving card, with QR and copy visible at 390×844 and privacy text after the action.

#### Research Notes
- Key files: `src/features/receive/ReceiveView.tsx`, `src/features/receive/QrCode.tsx`, `src/features/receive/copyAddress.ts`, `tests/receive/receive-view.test.tsx`, `tests/e2e/qr.spec.ts`.
- Reusable code: `QrCode`, `copyAddress`, `AddressMark`, `Button`, `InlineNotice`.
- Risks: shrinking QR below scan reliability; moving raw address off-screen; adding prefix/checksum; losing copy-failure feedback; layout regressions at 320px.

#### Execution Plan
- Files to create/modify: `src/features/receive/ReceiveView.tsx`, `src/features/receive/QrCode.tsx`.
- Test files: `tests/receive/receive-view.test.tsx`, `tests/e2e/qr.spec.ts`.
- Approach: One card with compact header, selectable address, QR around 176–192px on narrow screens, Copy address immediately after, success/failure feedback. Put privacy/network explanation below the card. Preserve exact raw-address payload. Verify element bounds at 390×844 and 320px reflow.
- Acceptance criteria:
  - [ ] QR and copy control are visible without scrolling at 390×844 in the standard state.
  - [ ] Address is selectable and copy reports success/failure.
  - [ ] QR payload remains the exact raw address.
  - [ ] Privacy/network explanation follows the action.
- Test cases: visible bounds at 390×844; 320px reflow; copy success/failure; QR decode exact; no account state.

#### Verification
- Signals: PASS
- Tests: 524/524 full unit; receive 10/10; QR Chromium 3/3 (390×844 fold, 320px reflow).
- Lint: clean   Type Check: pass   Build: pass
- Receive: one card; QR 192px at 390×844, 176px below 360px; copy/feedback in card; privacy after action; exact raw payload.
- Evaluator Score: 4.90/5.0
- Verdict: PASS  Iteration: 1/5

### AW-210: Present honest Sent payments records

- **Type**: code
- **Size**: M
- **Dependencies**: AW-201
- **Wave**: 4  **Run**: parallel
- **Status**: done
- **Description**: Rename Activity to Sent payments while preserving `#/activity`, show amount/recipient/friendly date/status first, expand diagnostics, and retain local-only scope, empty state, and outcome warnings.

#### Research Notes
- Key files: `src/features/activity/ActivityView.tsx`, `src/app/router.ts`, `src/app/AppShell.tsx` (nav labels), `tests/activity/activity-view.test.tsx`, `tests/app/router.test.ts`, `tests/e2e/send.spec.ts`.
- Reusable code: existing status labels/tones, `Badge`, `InlineNotice`, `formatUnits`.
- Risks: changing route/id; hiding diagnostics; losing unknown/rejected/reorg warnings; stale E2E locators; claiming complete history.

#### Execution Plan
- Files to create/modify: `src/features/activity/ActivityView.tsx`, `src/app/router.ts` (label/title only), `src/app/AppShell.tsx` (nav label if not driven by router).
- Test files: `tests/activity/activity-view.test.tsx`, `tests/app/router.test.ts`, `tests/app/shell.test.tsx`, `tests/e2e/send.spec.ts`.
- Approach: Set label/title to “Sent payments”, keep `id: activity` and path `#/activity`. Primary row shows amount, recipient, friendly date, precise status. Expand for hash, node/profile, exact ISO timestamp. Empty state explains local outgoing-only scope. Preserve confirmation polling, recovered attempts, decreased-count warnings, and unknown duplicate guidance.
- Acceptance criteria:
  - [ ] Navigation label is “Sent payments”; route and view id unchanged.
  - [ ] Primary record information is readable before diagnostics.
  - [ ] Exact timestamp/hash remain accessible.
  - [ ] Local-only and unknown/rejected/reorg guidance remain.
- Test cases: route round-trip; heading/nav; empty state; friendly date plus ISO; expanded details; unknown/rejected/reorg; no complete-history claim.

#### Verification
- Signals: PASS
- Tests: 524/524 full unit; activity/router/shell 23/23; targeted Chromium 20/20 then affected a11y/send/recovery 11/11 after nav polish.
- Lint: clean   Type Check: pass   Build: pass
- Sent payments: label/title updated, route/id preserved; primary row + details disclosure; empty/local-only warnings; polling/recovery/reorg/unknown guidance retained.
- Mobile: activity nav uses visible “Sent” below `sm` with full accessible name “Sent payments”, removing 320px cell crowding.
- Evaluator Score: 4.85/5.0
- Verdict: PASS  Iteration: 1/5

### AW-207: Build the balance-first Home

- **Type**: code
- **Size**: M
- **Dependencies**: AW-201, AW-205, AW-206
- **Wave**: 5  **Run**: parallel
- **Status**: done
- **Description**: Lead Home with account selector, node-reported balance, freshness, last refresh, Send/Receive, pending caveats, and backup reminder; move diagnostics behind disclosure and remove supply plus duplicated status cards.

#### Research Notes
- Key files: `src/features/home/HomeView.tsx`, `src/features/accounts/useAccountBalance.ts`, `src/features/vault/backupReminder.ts`, `tests/home/home-view.test.tsx`, `tests/e2e/send.spec.ts`.
- Reusable code: `useAccountBalance`, `formatUnits`, `AddressMark`, `Badge`, `ButtonLink`, `InlineNotice`.
- Risks: showing pre-payment amount as fresh; labeling UTXO total spendable; zero for unknown; losing node diagnostics; duplicate account/vault cards; inaccessible disclosure.

#### Execution Plan
- Files to create/modify: `src/features/home/HomeView.tsx`.
- Test files: `tests/home/home-view.test.tsx`, `tests/e2e/send.spec.ts`.
- Approach: Account selector and identity, “Node-reported balance”, freshness/unknown/stale state, last successful refresh, refresh action, Send/Receive, pending caveats, backup reminder. Remove available-supply from primary summary and duplicate account/unlocked cards. Put node URL/tip/peers/vault/encryption/auto-lock/count behind accessible “Technical details”. Handle first-use, no-node, offline-hint, stale, storage-error.
- Acceptance criteria:
  - [ ] Balance is first, unknown never renders as zero, stale shows last amount/time.
  - [ ] Send → Home never presents pre-payment balance as fresh, including reload/other tab.
  - [ ] Pending/unknown caveats visible.
  - [ ] Diagnostics preserved behind disclosure; supply and duplicate cards removed.
- Test cases: loading/unknown/fresh/stale/error; empty UTXO zero; submitted → Home stale; reload unknown; confirmation refresh; other-tab submission; backup reminder; disclosure keyboard.

#### Verification
- Signals: PASS
- Tests: 545/545 full unit; Home 15/15; targeted Chromium 15/15.
- Lint: clean   Type Check: pass   Build: pass
- Home: balance-first, account selector, state labels, pending caveats, backup reminder, technical disclosure, supply/duplicate cards removed.
- Follow-ups fixed: refresh now re-checks node badge; loading no longer flickers unknown; cache/epoch double-read narrows invalidation race.
- Evaluator Score: 4.65/5.0
- Verdict: PASS  Iteration: 1/5

### AW-208: Clarify Send form, review, and submission outcomes

- **Type**: code
- **Size**: M
- **Dependencies**: AW-201, AW-203, AW-205
- **Wave**: 5  **Run**: parallel
- **Status**: done
- **Description**: Put source/balance/node context before fields, use plain labels and field errors, move diagnostics behind disclosure, and make review/result outcomes precise, especially unknown submissions.

#### Research Notes
- Key files: `src/features/send/SendView.tsx`, `src/features/send/useSendDraft.ts`, `src/features/send/PaymentReview.tsx`, `src/features/send/SubmissionResultView.tsx`, `src/features/send/usePaymentSubmission.ts`, `tests/send/send-view.test.tsx`, `tests/send/submission.test.tsx`, `tests/e2e/send.spec.ts`, `tests/e2e/helpers.ts`.
- Reusable code: `useAccountBalance`, `formatUnits`, `PaymentReview` rows, `SubmissionResult` outcomes, `sendErrorMessage`, `submissionErrorMessage`.
- Risks: hidden safety fields; weak review invalidation; unknown looks like failure; duplicate payment encouragement; stale helpers; errors not associated.

#### Execution Plan
- Files to create/modify: `src/features/send/SendView.tsx`, `src/features/send/useSendDraft.ts`, `src/features/send/PaymentReview.tsx`, `src/features/send/SubmissionResultView.tsx`, `src/features/send/usePaymentSubmission.ts`.
- Test files: `tests/send/send-view.test.tsx`, `tests/send/submission.test.tsx`, `tests/e2e/helpers.ts`, `tests/e2e/send.spec.ts`.
- Approach: Show source account, balance freshness, pending caveats, compact node context before recipient/amount. Labels “Recipient address”, “Amount (Helm units)”, “Review payment”, “Confirm and send”. Errors use `aria-invalid`/`aria-describedby` and focus first invalid. Group input count/change/fingerprints/node URL/policy under “Technical details”. Review keeps source, exact recipient, amount, fee, network-label caveat, irreversible guidance visible. Unknown result primary action “View sent payments”; secondary “Prepare another payment” with duplicate warning. Update browser helpers/locators in this task.
- Acceptance criteria:
  - [ ] Source/balance/node context precedes fields on desktop and mobile.
  - [ ] Field errors are associated and focus moves to first invalid.
  - [ ] Review shows all safety-critical fields; diagnostics disclosed.
  - [ ] Unknown outcome is not presented as failure and does not encourage immediate duplicate.
  - [ ] Existing stale-review and duplicate-prevention behavior preserved.
- Test cases: labels; invalid recipient/amount focus; stale review; submitted/rejected/unknown; unknown primary action; double-click; changed plan/source; helper updates.

#### Verification
- Signals: PASS
- Tests: 545/545 full unit; send 21/21; send Chromium 8/8; combined affected E2E 15/15.
- Lint: clean   Type Check: pass   Build: pass
- Send: source/balance/node before fields; labels; field errors/focus; technical details; precise outcomes; unknown primary View sent payments; helpers updated.
- Follow-ups fixed: disabled-reason copy distinguishes checking vs failed reconciliation; amount fallback never prints zero for unknown; dead `cachedBalance` surface removed.
- Evaluator Score: 4.35/5.0
- Verdict: PASS  Iteration: 1/5

### AW-211: Make accounts/settings deliberate and harden accessibility

- **Type**: code
- **Size**: M
- **Dependencies**: AW-207, AW-208, AW-209, AW-210
- **Wave**: 6  **Run**: seq
- **Status**: done
- **Description**: Move private-key and account removal behind labelled management disclosures, reorganize Settings recovery-first with a distinct danger area, and apply the remaining accessibility contract across changed flows.

#### Research Notes
- Key files: `src/features/accounts/AccountsView.tsx`, `src/features/accounts/RevealSecretDialog.tsx`, `src/features/settings/SettingsView.tsx`, `src/features/settings/NodeSettings.tsx`, `src/features/vault/VaultSettings.tsx`, `src/app/ui.tsx`, `src/index.css`, `tests/accounts/accounts-view.test.tsx`, `tests/settings/settings-view.test.tsx`, `tests/a11y/*`, `tests/e2e/a11y.spec.ts`.
- Reusable code: `RevealSecretDialog`, `Card`, `Button`, `InlineNotice`, existing dialog focus trap, semantic tokens.
- Risks: ambiguous “Reveal”; password safeguards weakened; focus lost after dialogs; destructive default focus; diagnostics moved into danger; 14/16/44px regressions; duplicate live announcements.

#### Execution Plan
- Files to create/modify: `src/features/accounts/AccountsView.tsx`, `src/features/accounts/RevealSecretDialog.tsx`, `src/features/settings/SettingsView.tsx`, `src/features/settings/NodeSettings.tsx`, `src/features/vault/VaultSettings.tsx`, `src/app/ui.tsx`, `src/index.css`.
- Test files: `tests/accounts/accounts-view.test.tsx`, `tests/settings/settings-view.test.tsx`, `tests/a11y/contrast.test.ts`, `tests/a11y/dialog.test.tsx`, `tests/e2e/a11y.spec.ts`.
- Approach: Per-account “Account management” disclosure with “Show private key” and “Remove account”. Show key uses password-checked dialog, clears on close, returns focus. Remove names account, states irreversibility, preserves safeguards, returns focus. Settings order: Recovery and backup, Appearance (theme), Connection details, Danger zone. Apply accessibility: errors associated, first-invalid focus, review/result heading focus, disclosure keyboard, one polite live region, 14px guidance, 16px inputs, 44px primary targets, 320px/200%/contrast/reduced motion.
- Acceptance criteria:
  - [ ] No ambiguous “Reveal” control; private key/removal are behind management.
  - [ ] Password gate and focus return work.
  - [ ] Settings order and danger separation match spec.
  - [ ] Changed flows meet the accessibility contract and tests.
- Test cases: disclosure keyboard; show key cancel/wrong password/success; remove confirm; focus return; settings order; danger separation; field error association; live-region count; 320/200/reduced motion; contrast.

#### Verification
- Signals: PASS
- Tests: 559/559 full unit; 61/61 targeted accounts/settings/a11y; Chromium a11y+accounts 6/6.
- Lint: clean   Type Check: pass   Build: pass
- Accounts: management disclosure, Show private key, Remove account, focus return, live removal warning.
- Settings: Recovery → Appearance → Connection details → Danger zone; diagnostics separated.
- Accessibility: error association/first-invalid focus, disclosures, one dynamic live notice, 14/16/44, 320/200/contrast/reduced motion.
- Follow-ups fixed: reveal-success focus, removal announcement, rename completion/cancel focus.
- Evaluator Score: 4.15/5.0
- Verdict: PASS  Iteration: 1/5

### AW-212: Self-review and simplify all changes

- **Type**: test
- **Size**: M
- **Dependencies**: AW-201, AW-202, AW-203, AW-204, AW-205, AW-206, AW-207, AW-208, AW-209, AW-210, AW-211
- **Wave**: 7  **Run**: seq
- **Status**: done
- **Description**: Independently review the Session A diff for security, correctness, performance, design, readability, convention, and testing. Run the simplify workflow, fix major findings, and document minor findings.

#### Research Notes
- Key files: all changes since rollback point; approved spec; this board.
- Reusable code: `absolute-simplify` workflow and independent evaluator.
- Risks: cross-module invariants invisible to task tests; accidental scope creep; test-only confidence; hidden duplicate refresh paths.

#### Execution Plan
- Files to create/modify: only files with justified review findings; board evidence.
- Test files: regression tests for every corrected defect.
- Approach: Review pyramid bottom-up. Run `/absolute simplify` on working changes. Fix all major findings and reasonable minor ones. Re-run targeted plus combined checks.
- Acceptance criteria:
  - [ ] Zero major findings remain.
  - [ ] Every minor finding fixed or explicitly deferred with rationale.
  - [ ] Review fixes have regression coverage.
  - [ ] Combined test/lint/typecheck/build pass.
- Test cases: secret scan; balance invariant audit; submission atomicity; cross-tab; accessibility; import cycles; dead code.

#### Verification
- Signals: PASS
- Tests: 561/561 full unit; typecheck, lint, build pass; targeted Chromium 19/19.
- Review: 4 majors fixed — passive backup revision no longer extends lock; submission start broadcasts before slow/hung broadcast; profile changes post sync and invalidate before publish; Change payment/Prepare another focus returns.
- Minor triage: abort no longer marks cache stale; sync bus closed on teardown; provider splits payment sync from lock heartbeat; confirmation updates broadcast; follow-up tests added.
- Remaining minor/deferred items documented below.
- Evaluator Score: N/A (independent self-review)
- Verdict: PASS  Iteration: 1/5

### AW-213: Validate every T01–T09 requirement against the spec

- **Type**: test
- **Size**: M
- **Dependencies**: AW-212
- **Wave**: 8  **Run**: seq
- **Status**: done
- **Description**: Map every T01–T09 requirement and Session A checkpoint to concrete code/test/browser evidence. Send any gap back to execution as a visible task before closure.

#### Research Notes
- Key files: approved spec T01–T09, this board, all changed source/tests/docs.
- Reusable code: acceptance criteria and test cases from AW-201–AW-211.
- Risks: task-level passes missing a cross-cutting requirement; browser helpers updated late; accessibility claimed without evidence.

#### Execution Plan
- Files to create/modify: board requirements matrix; regression artifacts only when a gap is found.
- Test files: requirement-linked existing tests; new tests for gaps.
- Approach: Build a traceability matrix for T01–T09: connectivity/recovery copy, balance epochs, atomic invalidation, cross-tab, backup, Home, Send/review/result, Receive, Sent payments, accounts/settings, accessibility. Verify checkpoints A0/A/B evidence. Record any gap.
- Acceptance criteria:
  - [ ] Every T01–T09 requirement has evidence.
  - [ ] Checkpoint A0/A/B evidence is recorded.
  - [ ] No known broken browser helper/locator remains.
  - [ ] Any gap is a visible task or fixed with regression coverage.
- Test cases: traceability matrix; checkpoint audit; helper inventory; scope audit.

#### Verification
- Signals: PASS
- Traceability: T01–T09 checked against code, unit/component, Chromium, and mobile Chrome evidence; Checkpoints A0/A MET; Checkpoint B automated journey MET, human review deferred.
- Fixed gaps: mobile connectivity hint, Home select 16px + guidance 14px, submission live region, storage-error copy, reset-cancel keeps creation screen.
- Accepted/deferred: some danger notices remain `role="alert"`; direct provider focus/visibility tests and committed cross-tab Home e2e remain follow-ups.
- Tests: 561/561 unit; typecheck, lint, build; Chromium a11y+vault 8/8.
- Evaluator Score: N/A (traceability audit)
- Verdict: PASS with accepted minor follow-ups  Iteration: 1/5

### AW-214: Run full Session A verification

- **Type**: test
- **Size**: M
- **Dependencies**: AW-213
- **Wave**: 9  **Run**: seq
- **Status**: done
- **Description**: Execute the complete configured verification for Session A, record exact results, and leave the board ready for convergence without claiming Session B or release completion.

#### Research Notes
- Key files: `package.json`, `playwright.config.ts`, all changed source/tests, board.
- Reusable code: project scripts and prior verification evidence.
- Risks: clean combined run exposing order/cleanup issues; browser projects unavailable locally; claiming full release before Session B.

#### Execution Plan
- Files to create/modify: board verification evidence; fixes only for discovered failures with regression tests.
- Test files: complete configured suite.
- Approach: Run `npm run test`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run test:e2e`, `npm run test:secrets`. Run differential/integration if affected by workflow changes or available. Record exact counts and any environment limitation. Confirm no skipped failing tests/suppressions.
- Acceptance criteria:
  - [ ] All available Session A signals pass.
  - [ ] Browser coverage includes changed journeys on configured projects or records an explicit environment limitation.
  - [ ] Exact commands/results recorded.
  - [ ] Board does not claim T10–T17 or release completion.
- Test cases: unit/component; typecheck; lint; build; e2e; secrets; differential/integration when applicable.

#### Verification
- Signals: PASS
- Tests: 561/561 unit/component in 55 files.
- Lint: clean   Type Check: pass   Build: pass   Secrets: pass.
- E2E: 72/72 Chromium + Firefox + mobile Chrome (24 journeys each).
- Environment limitation: WebKit/mobile Safari configured but cannot launch on this Fedora host (missing `libicu74`/`libjpeg-turbo8`); CI with `--with-deps` is authoritative.
- Scope: differential/integration not rerun because Session A did not change protocol serialization, signing, or deployment behavior; they remain Session B/release gates.
- Board: no skipped/only tests, suppressions, secrets, or uncommitted generated artifacts.
- Evaluator Score: N/A (final verification task)
- Verdict: PASS  Iteration: 1/5

## Rollback Point

- **Pre-execution commit**: `603297b955d9a2a542eeb13ddf09aeb1cb338837`
- **Recorded**: 2026-12-03T11:56:00Z, with clean working tree confirmed.
- **Working tree note**: planning artifacts committed at `603297b`; no untracked or modified user work at snapshot time.

## Execution Log

### Planning — 2026-12-03T11:45:00Z
- Spec approved by independent review at 4.4/5.0 and by the user for decomposition.
- Old completed board archived to `.absolute-work/archive/2026-12-01-aw-20261201-helm-ui-board.md`.
- Scope split: Session A = T01–T09; Session B = T10–T17.
- 14 tasks planned across 9 waves. No implementation started.

### Wave 1 — 2026-12-03T11:56:00Z
- Task graph approved by user; clean rollback point recorded at `603297b955d9a2a542eeb13ddf09aeb1cb338837`.
- AW-202 [seq — storage/migration blocker] implemented DB v3, reconciliation repository, atomic activity/epoch transitions, sync messages, and reset semantics.
- AW-201 [parallel — trust/recovery language] implemented state-dependent connectivity hints and file+password backup copy across VaultGate/Backup/Restore/delete/reset.
- Evaluators: AW-202 PASS 4.30/5.0; AW-201 PASS 4.60/5.0 after fixing 2.5/5.0 findings.
- Signals: 487/487 unit, typecheck, lint, build, resilience E2E 2/2 Chromium.
- Wave 1 complete at 2026-12-03T11:56:30Z with no file conflicts.

### Wave 2 — 2026-12-03T12:04:00Z
- AW-203 implemented epoch capture/stamping, no synthetic zero, invalidated-read detection, `PreparedPayment.epoch`, `BALANCE_INVALIDATED`, and epoch-aware preparation checks.
- Fixed a pre-existing fixed-delay flake in `tests/workflows/activity.test.ts` with `vi.waitFor`.
- Signals: 495/495 unit, typecheck, lint, build pass.
- Evaluator: PASS 4.00/5.0 final (3.20/5.0 initial) after repair-write, strict epoch, UI failure, and optional-reconciliation fixes.
- Wave 2 complete at 2026-12-03T12:12:30Z.

### Wave 3 — 2026-12-03T12:17:30Z
- AW-204 wired atomic activity+epoch writes into submission, outcome, recovery, and confirmation transitions.
- Post-broadcast outcome persistence failure now returns `submission_unknown` with `persistenceWarning`; durable row stays `submitting`.
- UI shows persistence warning.
- Signals: 498/498 unit, typecheck, lint, build pass.
- Evaluator: PASS 4.50/5.0. Fixed contradictory unknown copy and added result-view tests.
- Wave 3 complete at 2026-12-03T12:23:00Z.

### Wave 4 — 2026-12-03T12:28:30Z
- AW-205 added shared `useAccountBalance`, startup recovery before ready, sync/focus/visibility reconciliation, profile epoch bumps, and `useSendDraft` consumption.
- AW-205 evaluator: PASS 4.15/5.0 final (2.63/5.0 initial) after snapshot keying, request tokens, superseded handling, and cross-tab broadcasting.
- AW-206: PASS 4.50/5.0. Revision-bound backup, inline first-use unlock, reminder renewal; fixed account-keyed deferral reset.
- AW-209: PASS 4.90/5.0. One-card Receive, responsive 176/192px QR, 390×844 + 320px e2e.
- AW-210: PASS 4.85/5.0. Sent payments label/details/empty state; mobile “Sent” nav label removes 320px crowding.
- Combined signals: 524/524 unit, typecheck, lint, build; targeted Chromium 20/20 plus 11/11 affected rerun.
- Wave 4 complete at 2026-12-03T13:10:00Z with no file conflicts.

### Wave 5 — 2026-12-03T13:11:00Z
- AW-207: PASS 4.65/5.0. Balance-first Home; fixed refresh badge, loading flicker, cache/epoch re-read.
- AW-208: PASS 4.35/5.0. Source context, errors, technical details, precise outcomes; fixed disabled reasons, zero fallback, dead surface.
- Combined signals: 545/545 unit, typecheck, lint, build; targeted Chromium 15/15.
- Wave 5 complete at 2026-12-03T13:36:00Z.

### Wave 6 — 2026-12-03T13:37:00Z
- AW-211: PASS 4.15/5.0. Accounts management disclosure, recovery-first settings, danger zone, a11y hardening.
- Follow-ups fixed: reveal-success focus, removal announcement, rename focus.
- Signals: 559/559 unit, typecheck, lint, build; Chromium a11y+accounts 6/6.
- Wave 6 complete at 2026-12-03T14:02:00Z.

### Wave 7 — 2026-12-03T14:03:00Z
- AW-212 reviewed `603297b..HEAD`; found 4 majors and multiple minors.
- Fixed majors: backup revision lock extension, pre-broadcast cross-tab notification, profile cross-tab invalidation/sync order, and Change payment/Prepare another focus return.
- Minor fixes: abort does not stale cache; sync bus teardown; payment sync separated from lock heartbeat; confirmation updates broadcast; added service/submission tests.
- Signals: 561/561 unit, typecheck, lint, build; targeted Chromium 19/19.
- Wave 7 complete at 2026-12-03T14:29:00Z.

### Wave 8 — 2026-12-03T14:30:00Z
- AW-213 traceability: no major gaps; minor T01/T02a/T03/T09 gaps fixed (mobile hint, typography, live region, storage copy, reset-cancel).
- Checkpoints A0/A MET; Checkpoint B automated MET, human review deferred to release.
- Signals: 561/561 unit, typecheck, lint, build; Chromium a11y+vault 8/8.
- AW-213 complete at 2026-12-03T14:51:00Z.

### Wave 9 — 2026-12-03T14:52:00Z
- AW-214 PASS: 561/561 unit, typecheck, lint, build, secrets; 72/72 Chromium/Firefox/mobile Chrome E2E.
- WebKit/mobile Safari host limitation recorded; differential/integration deferred as unaffected by Session A.
- Session A board complete at 2026-12-03T14:58:00Z.

## Deferred Work

### Session B: practical power, notes, documentation, release (T10–T17)

- Versioned saved-recipient store and picker.
- Protocol-safe Send all.
- Local QR scanning with manual fallback and track cleanup.
- Sent-payment filters and formula-safe CSV export.
- Payment-note decision document and explicit transport approval; no implementation from an unresolved generic task.
- Documentation updates and final release verification, including differential/integration/docker/secrets and beginner sessions.
- Add `RecipientsRepository` behavior and UI tests; AW-202 creates the store/index only.
- Final release may require external evidence: real-node/differential runs, browser engines unavailable locally, and beginner/experienced-user sessions.

### AW-212/AW-213 accepted follow-ups

- Some non-action danger notices still use `role="alert"`; revisit announcement semantics during documentation/release polish.
- Provider-level focus/visibility/pageshow/unlock and recovery-failure tests remain follow-ups; current evidence is hook coverage plus ad-hoc two-tab checks.
- Commit a cross-tab “submission in tab B → Home stale in tab A” browser regression in Session B/AW-214 if time permits.
- Consolidate duplicated `shortAddress`/connection-label helpers; no behavior drift observed.
- WebKit/mobile Safari automation requires Ubuntu runtime libraries; CI is authoritative. Record this limitation in release evidence.
- Checkpoint B beginner/screen-reader/experienced-user sessions remain release-gate work.

## Convergence Summary

### Files Changed

- 72 files across `603297b..HEAD` (~6.1k insertions / ~1.2k deletions before final AW-214 E2E test tweak).
- Core: DB v3 schema/repositories, epoch-aware wallet workflows, atomic submission/activity transitions, shared `useAccountBalance`, provider sync/recovery, backup revision reminder, Home/Send/Receive/Sent payments/Accounts/Settings UI, accessibility primitives.
- Tests: 55 unit/component files; new balance, backup reminder, settings/accounts a11y, submission result suites; expanded E2E helpers/specs.

### Tests Added

- 561 unit/component tests total.
- 72 Playwright journeys across Chromium, Firefox, mobile Chrome.
- New coverage: epoch races, no synthetic zero, atomic submission transitions, cross-tab invalidation, backup revision binding, responsive Receive, Sent payments details, accounts/settings a11y, Send field focus/outcomes.

### Key Decisions

- Durable per-account/node epoch is the freshness source; unknown is never zero.
- Submission start and outcome bump epochs atomically; cross-tab notification fires before broadcast.
- One shared balance hook gates Home/Send and blocks preparation while reconciliation is not ready.
- Backup acknowledgment binds to the exact exported envelope revision; first use offers backup/deferral/inline unlock.
- Sent payments keeps `#/activity`; Receive uses a compact 176/192px QR.
- Accounts/settings use deliberate management disclosures and recovery-first ordering.
- Accessibility: associated errors/first-invalid focus, keyboard disclosures, polite outcome live region, 14/16/44 sizing, reduced motion.

### Deferred Work

- Session B T10–T17: recipients, Send all, QR scanner, filters/export, notes gate, docs/release.
- Human beginner/experienced-user sessions and manual screen-reader/device checks.
- WebKit/mobile Safari CI run.
- Accepted AW-212/AW-213 minors: some danger-notice alert semantics, direct provider focus/visibility tests, committed cross-tab Home e2e, helper consolidation.

### Remaining Release Blockers

- Session B features and final release evidence are not implemented.
- Checkpoint B human review is not performed.
- Payment notes remain gated/deferred.

### Manual Test Steps

```bash
npm ci
npm run test
npm run typecheck
npm run lint
npm run build
npm run test:secrets
npm run test:e2e -- --project=chromium --project=firefox --project=mobile-chrome
```

Then open the app with `docker compose up --build` (or `npm run dev:server` + `npm run dev`) and check:
1. Create/unlock → creation screen offers backup, deferral, inline unlock.
2. Home shows account selector, node-reported balance/freshness, Send/Receive; unknown is not `0`.
3. Send: source context before fields; invalid input focuses/announces error; review → confirm; unknown result primary is Sent payments.
4. Receive at 390×844: QR and Copy visible without scrolling.
5. Sent payments: details disclosure shows hash/node/exact timestamp.
6. Accounts: management disclosure → Show private key / Remove account; Settings order Recovery → Appearance → Connection → Danger.

### Suggested Commit Message

```text
feat(wallet): complete usable core wallet flows

- add truthful balance epochs and payment-aware reconciliation
- add revision-bound backup and first-use flow
- add balance-first Home, clearer Send, compact Receive
- rename Activity to Sent payments
- harden accounts/settings and accessibility
- add component, accessibility, and browser coverage
```
