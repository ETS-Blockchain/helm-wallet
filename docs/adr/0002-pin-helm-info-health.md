# ADR 0002: Pin Helm after the `/health` merge into `/info`

- Status: Accepted
- Date: 2026-12-10
- Supersedes: ADR 0001 for the connection and quarantine endpoints

## Context

ADR 0001 pinned Helm commit
`8b73c52b6f42b9fa6ea41b6012f209a6bda60f88` (`v0.2.3`) and used `/health` as
the connection authority, with `/info` as panel detail. Both routes returned
overlapping tip data.

Upstream commit `6d695d0eb96af84a1e0346c31205b029287e8c47` removes `/health`
and merges its fields into `NodeInfo` on `/info`:

- `status` is a `NodeStatus` enum, `ok` or `quarantined`.
- `syncing` and the tip fields are part of the same body.
- `/info` returns `503` with that structured body while quarantined, and stays
  rate-limit exempt.

## Decision

Pin the runtime and every test oracle to
`6d695d0eb96af84a1e0346c31205b029287e8c47` and make `/info` the single
connection authority:

- `HelmClient.getInfo` resolves a `503` whose body decodes to
  `status: "quarantined"` instead of raising a generic HTTP error.
- `checkNodeConnection` calls only `getInfo`; `status` selects `ready` or
  `quarantined`, and `syncing` comes from the same value.
- `refreshAccount` stops on `status: "quarantined"` before reading UTXOs.
- The gateway route table drops `/api/helm/health`; the node healthcheck and
  Compose healthcheck query `/info` and treat `"status":"quarantined"` as
  process-alive.

## Consequences

- The wallet rejects a node that still exposes only the old `/health` shape;
  such a node fails `/info` decoding and surfaces as incompatible.
- Version `0.2.3` in `Cargo.toml` is unchanged at this commit, so the pin is
  the commit, not the tag. Documentation names the commit.
- Address, transaction, fee, and mempool routes are unchanged.
