# Release and upgrade guide

## Release gates

Do not publish a production release until all of the following are true:

1. `npm ci` completes from the committed lockfile.
2. `npm run test`, `npm run test:e2e`, `npm run test:differential`, `npm run test:docker`, and `npm run test:integration` pass.
3. `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test:secrets`, and `npm audit` pass.
4. Playwright passes on Chromium, Firefox, WebKit, mobile Chrome, and mobile Safari, or documented manual checks cover any unavailable host.
5. Manual release checks cover current stable Chromium, Firefox, Safari, and Edge on available desktop/mobile devices.
6. Node recreation preserves the node key, block file, index, and a funded UTXO.
7. The historical credential found in Git history has been rotated or revoked. Record the operator's confirmation.
8. No Git history rewrite is performed unless separately approved. A normal release does not rewrite history.
9. `git ls-files --error-unmatch .env` fails, `git check-ignore .env` succeeds, and the local `.env` checksum is unchanged from the operator's file.

## Versioning

Use semantic versions and annotated tags:

```bash
git tag -a v0.1.0 -m "Helm Wallet 0.1.0"
git push origin v0.1.0
```

The optional GHCR workflow publishes versioned frontend and node images. Pinning by digest is safer than pinning by tag.

## Publishing images

The `Publish images` workflow runs on `v*` tags or explicit manual dispatch. It publishes `linux/amd64` images with version and commit tags, provenance, and SBOM data. It does not publish on branches, pull requests, or every commit, and it does not add a `latest` tag.

To publish manually, run the workflow with a version such as `v0.1.0`. To publish a tagged release:

```bash
git tag -a v0.1.0 -m "Helm Wallet 0.1.0"
git push origin v0.1.0
```

The workflow requires `contents: read` and `packages: write` and logs in with `GITHUB_TOKEN`. Review the published digests before pinning a deployment.

## Images

- Frontend/gateway: `ghcr.io/<owner>/helm-wallet-frontend`
- Dedicated node: `ghcr.io/<owner>/helm-wallet-node`

Each image receives a version tag and a commit tag. Multi-architecture publishing is not assumed; use the platform the node image actually builds for.

For a reproducible deployment, replace `build:` in a Compose override with the published image digest:

```yaml
services:
  frontend:
    image: ghcr.io/<owner>/helm-wallet-frontend@sha256:<digest>
  helm-node:
    image: ghcr.io/<owner>/helm-wallet-node@sha256:<digest>
```

## Upgrade

1. Read the release notes and back up the encrypted vault.
2. Back up the `helm-data` volume if node identity matters.
3. Pull/rebuild the new frontend and node images.
4. Run `docker compose up -d`.
5. Confirm `/healthz` returns `{"status":"ok"}`.
6. Unlock the wallet, verify accounts/balances, and confirm the node `/info` public key and tip height are expected.
7. Submit a small payment only after the connection and review are verified.

Vault schema changes must remain backward-compatible or include a tested migration. Restore is allowed only into empty local storage.

## Rollback

1. Stop the stack.
2. Restore the previous image digests or rebuild the previous tag.
3. Keep the same `helm-data` volume unless the release notes require a migration.
4. Confirm node identity and tip height.
5. Unlock the wallet and verify addresses. If the vault schema changed, restore the encrypted backup taken before the upgrade.

Do not delete the volume during a rollback unless its data is expendable.

## Manual browser checks

Automated Playwright projects cover Chromium, Firefox, WebKit, mobile Chrome, and mobile Safari, including QR decoding and axe scans. On available desktop/mobile devices, manually verify current stable Safari and Edge:

- create, lock, reload, and unlock a vault;
- receive and scan the QR, comparing the raw address;
- prepare, review, submit, and confirm a small payment;
- download a backup, delete, restore, and verify the address;
- keyboard navigation, visible focus, and 200% zoom without horizontal overflow.

Record the device, browser version, and result in the release notes. This manual step supplements, and does not replace, the automated matrix.

## Credential revocation

A credential was previously present in tracked Git history. The operator must rotate/revoke it at the issuing service before release. Do not assume that untracking `.env` or adding `.gitignore` removes the historical exposure.

No history rewrite is part of normal release work. If a rewrite is ever desired, treat it as a separate, explicitly approved operation with a fresh clone, coordinated force-push, and credential rotation.

## Post-release verification

- The published image digests match the build provenance.
- The wallet is reachable only through the intended host and HTTPS configuration.
- `HELM_ALLOWED_HOSTS` and `HELM_PUBLIC_ORIGIN` match the public origin.
- The node API is not published on the host.
- No analytics, telemetry, third-party asset requests, or unexpected hosts appear in the browser network panel.
- A signed payment receives HTTP 201 and later shows a reported confirmation.
- Activity remains local and does not claim complete chain history.
