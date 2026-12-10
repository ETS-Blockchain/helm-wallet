# Security and privacy

## Custody boundary

Private keys are generated, encrypted, decrypted, used for signing, and erased inside the browser tab.

- The node receives public addresses, current-UTXO queries, and one signed transaction when the user submits.
- The node never receives the vault password, decrypted private keys, or the encrypted vault envelope.
- The gateway is stateless. It forwards a fixed Helm route to the selected node and never stores wallet data.
- No server-side account, signing endpoint, or custodial recovery path exists.

## Vault protection

- Password-based key derivation: PBKDF2-HMAC-SHA-256, 600,000 iterations, random 128-bit salt.
- Encryption: AES-256-GCM with a random 96-bit initialization vector.
- Minimum password length: 12 characters.
- Envelope import bounds: exact version-1 parameters, a 16-byte salt, a 12-byte IV, and at most 1 MiB of ciphertext.
- The encrypted envelope is stored separately from public account metadata.
- Wrong passwords and tampered ciphertext fail authentication; no partial accounts are imported.
- The vault starts locked in every new tab/session and locks after fifteen minutes without user activity.
- The derived AES key is held in memory for the unlocked session so account edits do not repeat the 600,000-round derivation on every write. It is dropped when the session clears (manual lock, inactivity lock, cross-tab lock, storage conflict, or delete). WebCrypto `CryptoKey` objects cannot be zeroized, so releasing the only reference is the strongest guarantee available.
- Each commit still generates a fresh random 96-bit IV. The PBKDF2 salt is fixed for the lifetime of a vault, so one derivation stays valid across commits; a newly created vault still gets a fresh random salt.
- Locking clears decrypted references, zeroizes copied key arrays where practical, and cancels signing controllers. JavaScript runtimes cannot guarantee complete memory zeroization.

Generated account secrets are cleared from UI state after storage. The raw-secret reveal dialog requires the vault password, displays an explicit warning, and clears the secret when closed.

## Local data

Stored locally in IndexedDB:

- the encrypted vault;
- public account names, public keys, and addresses;
- locally submitted activity;
- cached node balances/UTXOs;
- node profiles and UI preferences.

Public metadata, activity, cache, and preferences are intentionally plaintext. They contain no private keys, passwords, or vault ciphertext outside the vault store. Browser storage is origin-scoped; clearing site data removes the wallet.

## Node trust

The pinned Helm API exposes no chain identifier. `/info` reports reachability,
sync, and reindex state, but proves nothing about chain identity. Therefore:

- network labels are user-assigned, not verified;
- `/info` proves reachability, sync, and reindex state, not chain identity;
- a malicious node can lie about balances, UTXOs, confirmations, health, fees, and mempool contents;
- a node operator can observe queried addresses and submitted transactions.

Balance and Spendable Balance are separate. The wallet treats the node listing as
current UTXOs, never as complete history, and never selects outputs marked
spent-in-mempool or V2/V3 outputs. The UI states these limits rather than
implying that browser signing makes node data trustworthy.

## Balance and quarantine

- Spendable = V1 outputs not spent in the mempool. It is the only amount used for
  selection, Max, and validation.
- Balance = Spendable + mempool-spent + unsupported outputs.
- A migrated pre-v4 cache keeps its old Balance but marks components unknown;
  Spendable is withheld until a refresh.
- `/info` reports `status: "quarantined"` with HTTP 503. A quarantined node is
  a distinct state: cached balance stays stale, sends are blocked, and the
  wallet never deletes or reindexes node data automatically.

## Submission safety

- The signed payload is held in memory only and is never persisted.
- A `submitting` record is committed under a fingerprint-scoped cross-tab Web Lock before the single broadcast.
- A matching 201, or a matching `409 duplicate_transaction` while pending, is accepted.
- `409 conflict`, `422 invalid_transaction`, `400 invalid_request`/`invalid_path`, and `503 node_requires_reindex` are definitive rejections with a persisted reason.
- Timeouts, transport failures, rate limits, `503 node_busy`/other 5xx, malformed success bodies, and mismatched hashes become `submission_unknown`.
- No ambiguous payload is retried automatically. A rejected payment may be prepared again explicitly.
- Startup converts abandoned `submitting` records to `submission_unknown` under the same lock discipline.

## Locking and cross-tab state

- The inactivity clock resets only for user pointer/keyboard activity and successful user-initiated vault actions.
- Polling, timers, and synchronization messages do not count as activity.
- Activity timestamps, lock events, account changes, and deletion propagate through `BroadcastChannel`.
- A system wake is treated as a reason to lock immediately.
- Vault deletion locks every tab and clears decrypted references.

## Gateway exposure

The gateway accepts only the six Helm routes used by the wallet. It validates Host and origin, rejects cross-site fetch metadata, strips upstream headers, disables redirects, bounds request/response sizes, and returns sanitized errors.

The gateway can reach private and loopback targets because local and Docker nodes require it. This makes deployment placement important:

- Bind the wallet to `127.0.0.1` by default.
- Do not publish the node API on the host.
- For remote access, terminate HTTPS at a reverse proxy, set `HELM_PUBLIC_ORIGIN`, list the public host in `HELM_ALLOWED_HOSTS`, and add authentication/access control.
- Treat anyone who can reach the wallet as someone who can attempt password guesses.

## Privacy

The application includes no analytics, telemetry, advertising, price feeds, third-party fonts, or CDN assets. Content Security Policy permits only same-origin scripts, styles, images, and connections.

The gateway and wallet do not send data to any host other than the selected Helm node through the same-origin gateway.

## Environment and credentials

`.env` is untracked and ignored while remaining available locally. Secret scanning runs in CI.

A credential was previously present in tracked Git history. It must be rotated/revoked by the operator before a production release. No Git history rewrite is performed as part of normal implementation or release. See [Release](release.md).
