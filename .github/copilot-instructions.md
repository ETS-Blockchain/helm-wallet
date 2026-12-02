# Project Guidelines

## Build And Validate

- Install dependencies: `npm ci`
- Unit and component tests: `npm run test`
- Browser end-to-end tests: `npm run test:e2e`
- Protocol differential oracle: `npm run test:differential`
- Funded real-node integration: `npm run test:integration`
- Docker/Compose checks: `npm run test:docker`
- Lint: `npm run lint`
- Strict typecheck: `npm run typecheck`
- Production build: `npm run build`
- Secret checks: `npm run test:secrets`

Do not skip failing tests or add lint/type suppressions to force a pass.

## Architecture

- `src/app/`: application shell, providers, routing, theme, and shared accessible UI.
- `src/features/`: vault, accounts, send, receive, activity, and settings views.
- `src/lib/helm/`: strict Helm wire codecs, node client, Ed25519 protocol, payment planning, fingerprints, startup errors.
- `src/lib/vault/`: password-encrypted vault envelopes, account persistence, recovery, inactivity locking, one-shot signing.
- `src/lib/storage/`: versioned IndexedDB schema, repositories, cross-tab synchronization.
- `src/lib/workflows/`: cache refresh, payment preparation, persisted submission lifecycle, confirmation polling.
- `server/`: same-origin Helm gateway and production static server.
- `docker/`: frontend and pinned Helm node images.
- `docs/`: user, security, troubleshooting, and release guides plus the approved design specification.
- `tests/e2e/`: Playwright flows and the deterministic stub Helm node.

The wallet UI is fully wired to `HelmClient`, the vault service, and the workflow modules. The legacy direct-client UI path has been removed; do not reintroduce direct node URLs or build-time node configuration.

## Conventions

- Keep private keys and signing in the browser. Never send keys or signatures to the gateway or node.
- Use `bigint` for Helm amounts. Amount-bearing JSON must use `src/lib/helm/json.ts`; native `JSON.parse`/`stringify` loses precision.
- Validate user-provided hex through the strict helpers before protocol use.
- New node operations go through `HelmClient`. The gateway only accepts the fixed `/api/helm` routes.
- Vault writes must remain atomic and enforce the 1 MiB ciphertext limit.
- Submission must persist `submitting` before one broadcast and must never auto-retry an ambiguous result.
- Use typed errors from the owning module; do not match error message strings.

## Protocol And Security Gotchas

- Target Helm behavior is pinned to commit `198fbc25c2b1468e8162271528e00b5453b7714e`.
- `helm-cli` and the Rust fixture helper are differential oracles, not runtime dependencies.
- Current-UTXO search is the only supported balance source. There is no complete history API.
- Helm exposes no cryptographic network identity. Node network labels are user-assigned.
- Discovery and Docker suites are intentionally separate from the default unit suite.
- Gateway redeployments must preserve `HELM_ALLOWED_HOSTS` and `HELM_PUBLIC_ORIGIN` behind a reverse proxy.
- Never commit `.env` or generated node keys. The local `.env` file is ignored and must remain untracked.

## References

- `README.md`: run, deployment, security, and verification.
- `docs/user-guide.md`, `docs/security.md`, `docs/troubleshooting.md`, and `docs/release.md`: shipped behavior and release gates.
- `docs/plans/2026-12-01-helm-wallet-rebuild-design.md`: approved invariants and decision log.
- `tests/differential/README.md`: pinned oracle provenance and cache behavior.
