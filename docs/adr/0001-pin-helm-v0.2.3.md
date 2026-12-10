# ADR 0001: Pin Helm v0.2.3 and adopt the wallet read API

- Status: Accepted
- Date: 2026-12-09
- Supersedes: the pre-0.2.3 pin documented in
  `docs/plans/2026-12-01-helm-wallet-rebuild-design.md`

## Context

The wallet targeted a pre-0.2.3 Helm node. Its reads could not tell whether an
output was committed to a pending payment, whether a confirmed payment was
still canonical, whether the node was healthy, or what fee the node suggested.
The wallet compensated with output search, a confirmation poll, and a zero-fee
default, which produced wrong balances, false confirmations, and mislabelled
submissions.

Helm v0.2.3 adds the wallet-facing read surface: `/health`,
`/addresses/{address}/utxos`, `/transactions/{hash}/status`, and `/fees`. It
also retires `/outputs/search`, `/transactions/{hash}/confirmations`, and
`/transactions/{hash}/block`.

## Decision

Pin the runtime and every test oracle to the immutable commit
`8b73c52b6f42b9fa6ea41b6012f209a6bda60f88` (`v0.2.3`) and adopt only the
wallet read surface:

- Balance and Spendable Balance are separate. Spendable is V1 outputs with
  `spent_in_mempool === false`; the total adds mempool-spent and V2/V3
  outputs, which are never selected.
- `/transactions/{hash}/status` is the canonical source for confirmations and
  orphan state. `unknown` never regresses an accepted payment.
- Broadcast classification is code-driven: matching 201 and matching pending
  duplicate are success; conflict, `422 invalid_transaction`, invalid request,
  and reindex are definitive rejections; busy, rate limit, 5xx, transport, and
  malformed responses are `submission_unknown`.
- `/health` is the connection authority. A `503 needs_reindex` is a distinct
  quarantined state with a manual reindex path, not a generic error.
- A quarantined node is process-alive: Compose starts the wallet on
  `service_started` and the node healthcheck accepts the degraded body.

## Consequences

- A node older than v0.2.3 fails at `/health` or the UTXO route and surfaces as
  incompatible, never as a zero balance.
- Duplicate success is limited to the pending window. A rebroadcast after
  mining is a definitive `422 invalid_transaction`; the wallet never offers it.
- The node API stays unpublished on the private Compose network. The gateway
  keeps a fixed route table and forwards only a bounded `Retry-After` on 429.
- Documentation and external oracles must stay on the pinned commit. The pin
  consistency test fails if Compose, Dockerfiles, AGENTS, differential, or
  integration constants drift.
