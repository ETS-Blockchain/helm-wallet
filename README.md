<p align="center">
  <img src="public/logo-tile.svg" width="96" height="96" alt="Helm Wallet" />
</p>

# Helm Wallet

Non-custodial browser wallet for Helm nodes. Account keys are generated and used entirely in the browser, encrypted with a password, and never sent to the node or gateway.

The wallet talks only to same-origin `/api/*` routes served by a restricted gateway. It can select the dedicated Compose node or any compatible Helm node at runtime without rebuilding the frontend. It requires Helm commit `6d695d0eb96af84a1e0346c31205b029287e8c47` or a compatible node. That revision merges node health into the single `/info` route.

## Features

- Independent Ed25519 accounts generated locally; optional raw-secret import.
- Multiple receiving addresses per account, derived from the same key using a vault-stored seed and one-based index; one balance across all addresses.
- Password-encrypted IndexedDB vault with encrypted whole-vault backups.
- Fifteen-minute inactivity lock with cross-tab lock and deletion propagation.
- Current-UTXO balance refresh with separate Spendable Balance and total Balance components (committed to pending payments, unsupported outputs), optional-fee payment planning, and explicit review.
- Node-suggested fee helper that applies an exact absolute fee only on request.
- Canonical transaction status with confirmed, pending, orphaned, and unknown states; an accepted payment never regresses on a transient miss.
- Health-driven connection state with syncing and reindex-required (quarantined) handling; sending is blocked until a manual reindex completes.
- One-shot signed submission with persisted crash recovery and duplicate prevention.
- Local activity for sent payments, observed incoming outputs, and wallet-relevant transactions still in the node mempool, with full transaction details and visible-tab confirmation polling (`10s`, then `60s` after five minutes).
- Strict same-origin gateway with Host/origin checks, bounded responses, and fixed Helm routes.
- Locally generated raw-address QR code and copy action.
- Helm or micro-helm display and entry, selectable per device.
- WCAG-oriented keyboard, focus, contrast, reduced-motion, and mobile behavior.
- No analytics, telemetry, third-party fonts, price feeds, or CDN assets.

## Quick start with Docker

```bash
test -f .env || cp .env.example .env
docker compose up --build
```

Open `http://127.0.0.1:8080`.

The stack starts one pinned Helm node and publishes only the loopback wallet port and Helm peer-to-peer port. The node API stays on the private Compose network. Mining is off by default, including in the development override. Set `HELM_MINING_DIFFICULTY` to enable it. The development override serves the wallet from the mounted source tree, so edits under `src/` reload in the browser without rebuilding the image:

```bash
docker compose -f compose.yaml -f compose.dev.yaml up --build
```

The first start still builds the image and installs dependencies. After that, code changes are picked up automatically; re-run with `--build` only when `package.json` or `package-lock.json` changes.

## Local development

Run the gateway and Vite in two terminals:

```bash
npm ci
npm run dev:server
```

```bash
npm run dev
```

Open the Vite URL (usually `http://127.0.0.1:5173`). Vite proxies `/api` to `http://127.0.0.1:8080`.

To run the built production server:

```bash
npm run build
npm start
```

## First use

1. Create a wallet with a password of at least 12 characters.
2. Unlock it, then download an encrypted backup from Settings.
3. Select the dedicated node or add a custom node profile.
4. Create or select an account and share its address from Receive.
5. Prepare a payment, review every field, then sign and submit.

The node cannot recover a forgotten password. Delete requires the password and typed `DELETE`; Reset removes local data without the password and requires typed `RESET`.

## Node profiles

The dedicated profile comes from `GET /api/config`. Custom profiles are stored in local settings and selected at runtime.

- Use a full `http://` or `https://` URL; base paths are allowed.
- Credentials, query strings, fragments, encoded separators, and dot segments are rejected.
- The network label is user-assigned. The pinned Helm API exposes no chain identifier, so the wallet does not claim network verification.
- Plain HTTP shows a warning; use HTTPS for any node that is not local.

## Security model

Private keys and signing stay in the browser. The vault is encrypted with PBKDF2-SHA-256 (600,000 iterations) and AES-256-GCM. Non-key metadata is intentionally local plaintext. The gateway is stateless and never receives passwords, keys, or signed payloads outside the exact broadcast request.

A malicious node can lie about balances, confirmations, UTXO spend state, health, and mempool contents, and can observe queried addresses and submitted transactions. Balance and Spendable Balance are split because a node listing can mark outputs as committed to pending payments; the wallet never selects those or V2/V3 outputs. Activity contains payments submitted through this browser profile plus wallet-relevant mempool entries; Helm exposes current UTXOs, not complete history.

The gateway can reach private addresses for local and container nodes. Keep the wallet bound to localhost. Non-local exposure requires HTTPS, a reverse proxy, a matching `HELM_PUBLIC_ORIGIN`, an explicit `HELM_ALLOWED_HOSTS`, and access control in front of the wallet. See [Security](docs/security.md).

## Configuration

| Variable | Purpose |
|---|---|
| `WALLET_PORT` | Loopback host port for the wallet |
| `HELM_P2P_PORT` | Published Helm peer-to-peer port |
| `HELM_NETWORK_NAME` | Node network and gossip label |
| `HELM_BOOTSTRAP_MULTIADDR` | Optional peer bootstrap address |
| `HELM_MINING_DIFFICULTY` | Optional mining difficulty |
| `HELM_SECRET_KEY` | Optional explicit node key; use the generated volume key by default |
| `HELM_ALLOWED_HOSTS` | Bare Host names accepted by the gateway |
| `HELM_PUBLIC_ORIGIN` | Exact external HTTPS origin behind a reverse proxy |
| `HELM_DEDICATED_NODE_URL` | Internal node URL preconfigured in the wallet |
| `HELM_DEDICATED_NETWORK_LABEL` | User-visible label for that node |

A generated node key is stored in the `helm-data` volume with mode `0600`. `docker compose down -v` deletes the node key and ledger. Back up the volume before removing it.

## Verification

```bash
npm ci
npm run test
npm run test:e2e
npm run test:differential
npm run test:docker
npm run test:integration
npm run lint
npm run typecheck
npm run build
npm run test:secrets
npm audit
```

`npm run test:e2e` builds the frontend, starts the production server and gateway, and drives Chromium, Firefox, WebKit, mobile Chrome, and mobile Safari projects against a deterministic local stub Helm node. Install browsers once with `npx playwright install --with-deps chromium firefox webkit`.

`npm run test:differential` builds the pinned Helm CLI and Rust fixture helper. `npm run test:integration` starts the real Compose node, mines bootstrap blocks, submits a payment, verifies pending-duplicate success and post-confirmation `422 invalid_transaction`, and checks node identity and chain state across recreation. Differential and integration tests need network/Rust or Docker access and can take several minutes.

## Documentation

- [User guide](docs/user-guide.md)
- [Security and privacy](docs/security.md)
- [Troubleshooting](docs/troubleshooting.md)
- [Release and upgrade guide](docs/release.md)
- [Approved design spec](docs/plans/2026-12-01-helm-wallet-rebuild-design.md)

## Project layout

- `src/app/`: shell, providers, routing, theme, shared UI.
- `src/features/`: vault, accounts, send, receive, activity, settings.
- `src/lib/helm/`: protocol, API client, payment planning, fingerprints.
- `src/lib/vault/`: encrypted vault, account helpers, inactivity locking.
- `src/lib/storage/`: IndexedDB persistence, activity, cache, settings.
- `src/lib/workflows/`: refresh, preparation, submission, confirmation lifecycle.
- `server/`: same-origin gateway and production static server.
- `docker/`: frontend and pinned Helm node images.
- `tests/e2e/`: Playwright flows and deterministic stub node.

## Release status

Implementation and automated verification are complete. The operator confirmed that the credential previously found in Git history was rotated/revoked. No history rewrite was performed. See [Release and upgrade guide](docs/release.md).
