# Troubleshooting

## The wallet says storage cannot be opened

The browser must allow IndexedDB for the wallet origin. Private windows, storage policies, or a full disk can block it.

- Confirm the origin is correct.
- Allow site data/IndexedDB.
- Free browser storage space.
- Reload the page.

Do not delete site data until you have an encrypted backup if the wallet contains funds.

## The password is rejected

- Confirm caps lock and keyboard layout.
- A wrong password and a damaged vault produce the same generic failure by design.
- Try another tab only if you recently changed the vault there.
- If the password is truly lost, use **Reset local wallet** and restore an encrypted backup. There is no password recovery.

## The wallet locked unexpectedly

The vault locks after fifteen minutes without user activity, after a manual lock, after another tab locks it, or after wake from sleep. Unlock again. Polling and timers do not extend the session.

## Node connection is unreachable

- Confirm the node is running.
- Check the profile URL and base path.
- Confirm the wallet gateway can reach the node address.
- For Docker, the dedicated URL is internal to the Compose network.
- Check the browser network panel for `/api/helm/*` failures.

The gateway intentionally allows private/loopback targets; an unreachable private address is usually a deployment or node problem, not a browser CORS problem.

## Node connection is incompatible

The node answered but did not return every required `/info` field, or returned an error status. Confirm the node is a compatible Helm node built from the pinned revision and that the URL points at the Helm API, not a proxy error page. A node that still serves the older `/health` route and omits the merged `/info` fields is reported as incompatible, never as a zero balance.

## The node requires a reindex

`/info` reports `status: "quarantined"` with HTTP 503. The wallet keeps cached data visible as stale, blocks sending, and never deletes node data automatically.

1. Stop the Helm node container or process.
2. Delete only the index database `index.db` inside the node data volume (`/var/lib/helm/index.db` in Compose). Keep `blocks.dat` and `secret.key`.
3. Restart the node and let it resync from peers.
4. Recheck the connection in the wallet. `/info` returns `status: "ok"` when the reindex completes.

`docker compose down -v` is not a reindex: it destroys the whole `helm-data` volume, including the node key and ledger.

## Plain HTTP warning

HTTP is unencrypted. It is acceptable only for a loopback/private test node on a trusted machine. Use HTTPS for any remote node.

## Payment preparation is disabled

Preparation is blocked when:

- the browser is offline;
- the selected node is unreachable or incompatible;
- cached node data is stale after a failed refresh;
- no account or node profile is selected.

Use the refresh button in the header, then prepare again.

## “The available UTXOs changed”

Another transaction changed the account's UTXO set between review and signing. The wallet invalidated the plan. Select **Change payment**, review the new amount/change/input set, and sign again.

## Submission outcome is unknown

The node did not return a definitive HTTP 201 with the matching local hash. The wallet never retries that signed payload automatically.

- Open **Activity** and wait for confirmation reporting.
- Do not create a duplicate payment merely because the first request timed out.
- If the transaction never appears or confirms, prepare a new payment explicitly.

## Duplicate submission blocked

A record with the same plan fingerprint is already `submitting`, `submitted`, `confirmed`, or `submission_unknown`. Open Activity. This is intentional cross-tab/duplicate protection.

## Confirmations show zero

“No confirmations reported” is deliberate. The node cannot distinguish pending from unknown transactions. A new payment may still be mined later; the wallet does not guess.

## Confirmation count decreased

A decreased count remains visible and shows a chain-reorganization warning. The wallet does not assert that a reorganization definitely occurred.

## An old payment still shows the previous status

Settled payments are checked on a slower schedule than recent ones: every 10 seconds while a payment is still pending, then about once a minute, every 3 minutes, every 10, and every 15 minutes for older history. A reorganization affecting an old payment can therefore take up to about 15 minutes to appear.

- Use the header refresh button to check immediately.
- If the node cannot be reached, the status is left unchanged rather than guessed.

## The balance says “Not updated yet” or looks amber

“Not updated yet” means no successful read exists in this browser session; it is not a zero balance.

The update time turns amber only after roughly twenty minutes without a successful read. That threshold is deliberately longer than the slowest automatic check, so an idle wallet does not report itself as stale between checks. Use the header refresh button, or check **Node** for connection problems.

## QR code will not scan

- Verify the address text instead; it is the authoritative value.
- Increase screen brightness and distance.
- Use another scanner.
- The QR encodes exactly the displayed raw payload: 64 characters for the primary address, or 128 characters (data plus address) for a derived address, with no prefix.

## Copy failed

The Clipboard API may be unavailable outside a secure context. Select the address text manually and copy it, or use HTTPS/localhost.

## Docker wallet is unreachable

- Check `WALLET_PORT` and open `http://127.0.0.1:<port>`.
- Confirm `docker compose ps` reports healthy services.
- Check `docker compose logs frontend`.
- The node API is not published; use the internal dedicated-node URL.
- Do not publish the node API to fix wallet access.

## Port 8080 is already in use

`npm run test:e2e` and `npm start` use port 8080. Stop an existing Compose wallet or change the port before running them. Playwright starts its own server and does not reuse an existing deployment.

## Docker node data disappeared

`docker compose down -v` deletes the `helm-data` volume, including the node key and ledger. Use `docker compose down` without `-v` to preserve it. Back up the volume if the node identity matters.

## Playwright cannot launch Firefox or WebKit

Install browser dependencies:

```bash
npx playwright install --with-deps chromium firefox webkit
```

On an unsupported Linux distribution, Firefox may run with `PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS=1` if its runtime libraries are present. WebKit still requires the distribution packages Playwright expects. CI installs the supported dependencies.

## Tests leave reports behind

`playwright-report/`, `test-results/`, and `coverage/` are ignored build artifacts. Remove them freely.

## Resetting a broken local state

1. Download an encrypted backup if possible.
2. **Reset local wallet** with typed `RESET`.
3. Restore the backup with its password.
4. Unlock and verify the account addresses.

Reset removes the encrypted vault, account metadata, activity, and cached node data. It does not reveal or recover secrets.
