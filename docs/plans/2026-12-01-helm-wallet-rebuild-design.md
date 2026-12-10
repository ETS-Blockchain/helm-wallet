# Helm Wallet rebuild design spec

> **Historical document.** This spec describes the pre-v0.2.3 rebuild and pins
> Helm `198fbc25…`. The current runtime and API decisions are
> `docs/plans/2026-12-09-helm-v023-wallet-api-design.md` at commit
> `8b73c52b6f42b9fa6ea41b6012f209a6bda60f88`; see also
> `docs/adr/0001-pin-helm-v0.2.3.md`.

**A browser-signing wallet for arbitrary compatible Helm nodes, with a dedicated-node Compose deployment**

| | |
|---|---|
| **Status** | Draft for review |
| **Owner** | Helm Wallet maintainers |
| **Scope** | Frontend, browser vault, Helm protocol client, restricted API gateway, Docker deployment, tests, and user documentation |
| **Related** | [Helm source at `198fbc25`](https://github.com/snakedye/helm/tree/198fbc25c2b1468e8162271528e00b5453b7714e), `README.md`, `src/lib/wallet.ts`, `src/lib/helmApi.ts` |
| **Audience** | Developers implementing or reviewing the rebuild |

## 1. Summary

This spec proposes a rebuild of Helm Wallet around browser-held Ed25519 keys, a tested TypeScript protocol module, and a stateless same-origin API gateway. The application will support multiple accounts, encrypted key backups, integer-unit payments, receive QR codes, and local submission tracking.

The Compose deployment will build a pinned Helm node and preconfigure its internal API as a wallet node profile. The standalone deployment will ask the user for a compatible node URL.

### 1.1 Goals

- Keep private keys and transaction signing in the browser.
- Support arbitrary reachable deployments of the tested Helm API.
- Make the dedicated-node stack start with one Compose command.
- Match pinned Helm behavior through CLI differential tests.
- Show submitted and confirmed states without implying that HTTP 201 confirms a transaction.
- Preserve encrypted keys across upgrades through versioned storage and migrations.
- Meet WCAG 2.2 AA contrast and keyboard requirements in core flows.

### 1.2 Non-goals

The rebuild excludes legacy-state migration, multisig, contacts, QR scanning, fiat prices, swaps, native applications, browser extensions, and node lifecycle controls. It also excludes complete chain history, custom node authentication, mnemonic standards, HD derivation, and changes to the upstream Helm API.

## 2. Grounding

### 2.1 Current wallet facts

The current application is a React 19 and TypeScript single-page app. `src/App.tsx` owns the complete wallet flow. `src/lib/wallet.ts` derives addresses and signs transactions. `src/lib/helmApi.ts` searches outputs and broadcasts transactions.

The repository has no test runner, Dockerfile, Compose file, or CI workflow. `package.json` exposes only development, build, lint, and preview scripts. `tsconfig.app.json` does not enable `strict`.

The current README describes a Save Key action that the current UI does not expose. The tracked `.env` contains unrelated credential material in Git history. Credential rotation is an immediate user action. Repository cleanup does not include an implicit history rewrite.

### 2.2 Helm source facts

The following claims were checked against Helm commit `198fbc25c2b1468e8162271528e00b5453b7714e` on 2026-12-01.

| Fact | Primary source |
|---|---|
| `helm-cli` is a native Rust HTTP client. It derives and signs locally, then submits to a node. | [`helm-cli/src/main.rs`](https://github.com/snakedye/helm/blob/198fbc25c2b1468e8162271528e00b5453b7714e/helm-cli/src/main.rs#L16-L25) |
| A standard wallet address is BLAKE2s-256 over an Ed25519 public key followed by 32 zero bytes. | [`helm-core/src/lib.rs`](https://github.com/snakedye/helm/blob/198fbc25c2b1468e8162271528e00b5453b7714e/helm-core/src/lib.rs#L59-L72) |
| Helm has no mnemonic or HD recovery standard. The same raw 32-byte secret restores the same standard address. | [`helm-cli/src/main.rs`](https://github.com/snakedye/helm/blob/198fbc25c2b1468e8162271528e00b5453b7714e/helm-cli/src/main.rs#L216-L226) |
| `/outputs/search` returns unspent outputs. It does not return complete transaction history. | [`helm-core/src/ledger/query.rs`](https://github.com/snakedye/helm/blob/198fbc25c2b1468e8162271528e00b5453b7714e/helm-core/src/ledger/query.rs#L5-L34) |
| The reference CLI uses zero fees and spends up to 255 fetched UTXOs. | [`helm-cli/src/main.rs`](https://github.com/snakedye/helm/blob/198fbc25c2b1468e8162271528e00b5453b7714e/helm-cli/src/main.rs#L228-L277) |
| `POST /transactions` returns HTTP 201 after mempool acceptance. Confirmation requires separate polling. | [`src/api.rs`](https://github.com/snakedye/helm/blob/198fbc25c2b1468e8162271528e00b5453b7714e/src/api.rs#L78-L127) |
| The native node has no API authentication, TLS listener, or CORS middleware. | [`src/api.rs`](https://github.com/snakedye/helm/blob/198fbc25c2b1468e8162271528e00b5453b7714e/src/api.rs#L43-L58), [`src/main.rs`](https://github.com/snakedye/helm/blob/198fbc25c2b1468e8162271528e00b5453b7714e/src/main.rs#L77-L99) |
| `HELM_NETWORK_NAME` is not returned by `/info`. Transactions and sighashes have no chain identifier. | [`helm-net/src/config.rs`](https://github.com/snakedye/helm/blob/198fbc25c2b1468e8162271528e00b5453b7714e/helm-net/src/config.rs#L91-L100), [`helm-core/src/transaction.rs`](https://github.com/snakedye/helm/blob/198fbc25c2b1468e8162271528e00b5453b7714e/helm-core/src/transaction.rs#L623-L648) |
| The node supports file-backed block and index storage through environment variables. | [`helm-net/src/config.rs`](https://github.com/snakedye/helm/blob/198fbc25c2b1468e8162271528e00b5453b7714e/helm-net/src/config.rs#L118-L200) |

### 2.3 Definitions

- **Account:** One independently generated Ed25519 key and its standard zero-data Helm address.
- **Vault:** The encrypted collection of account secrets and backup metadata.
- **Node profile:** A user-named API base URL and user-assigned network label.
- **Compatible node:** A reachable deployment whose `/info` and selected-account output responses pass the schemas tested against x86_64 Helm `0.2.1` at the pinned commit. Compatibility does not prove chain identity or synchronization.
- **Submitted:** The node returned HTTP 201 for a signed transaction. Block inclusion is unknown at this point.
- **Confirmed:** The confirmations endpoint reports at least one containing block.
- **Stale:** Cached node data predates a failed refresh or a node-profile change.
- **Activity:** Transactions submitted through this browser profile. The term excludes discovered incoming history.

## 3. Architecture

```text
Browser
  React views and feature controllers
          |
          +---- Protocol module: addresses, UTXO selection, sighash, signing
          |
          +---- Vault module: encrypted secrets, backups, lock state
          |
          +---- Local stores: plaintext public state, activity, settings
          |
          +---- Same-origin Helm client
                    |
                    HTTP /api/helm/* + X-Helm-Node-URL
                    v
Frontend container
  Static asset server ---- Restricted stateless gateway ---- Configured Helm node
                                                             HTTP or HTTPS

Compose-only path:
  Gateway ---- http://helm-node:3333 ---- Dedicated pinned Helm node
                                             |
                                             +---- Persistent block and index data
                                             +---- Separate generated node key

Development and CI:
  Pinned helm-cli ---- Differential fixtures ---- TypeScript protocol module
```

### 3.1 Browser signing and CLI tests

> **Why & What - Keep secrets in the browser**
>
> **What:** The TypeScript protocol module will sign transactions, while tests will compare its results with pinned `helm-cli` behavior.
>
> **Why:** The native CLI cannot run as a browser process. A server-side CLI would receive private keys and change the approved custody model. This choice still requires maintaining a small protocol implementation.
>
> **Alternatives considered:**
> - *Server-side CLI:* Reuses the reference implementation directly, but gives a backend custody of signing secrets.
> - *WASM packaging:* Could share Rust code if upstream adds browser-compatible packaging. The pinned CLI currently provides no such package.
>
> **Fallback:** Keep CLI usage in tests and container operations. Treat every TypeScript serialization rule as a compatibility-tested boundary.

### 3.2 Restricted same-origin gateway

> **Why & What - Proxy only Helm routes**
>
> **What:** The frontend container will serve static assets and forward a fixed set of Helm endpoints to the node URL supplied in each request.
>
> **Why:** Native nodes do not provide browser CORS or TLS. The gateway avoids those browser restrictions without storing keys or wallet state. It does not prove that a node is honest.
>
> **Alternatives considered:**
> - *Direct browser requests:* Removes the gateway, but fails for ordinary cross-origin native nodes.
> - *General reverse proxy:* Requires less route code, but exposes methods and resources that the wallet does not need.
>
> **Fallback:** A user can place an equivalent restricted proxy in front of the standalone static frontend. The documented Compose path remains the tested configuration.

### 3.3 Independent account keys

> **Why & What - Use native Helm recovery**
>
> **What:** Each account will have a random 32-byte secret, with encrypted vault export and explicit raw-secret export.
>
> **Why:** This matches Helm address derivation and avoids defining a new mnemonic standard. Users must protect a 64-character hexadecimal secret for each account they export individually.
>
> **Alternatives considered:**
> - *Mnemonic wrapper:* Improves transcription, but creates a wallet-specific recovery format outside Helm.
> - *HD derivation:* Reduces backup count, but has no source-defined Helm derivation standard.
>
> **Fallback:** The encrypted whole-vault file restores all accounts in one operation.

### 3.4 Plaintext non-key storage

> **Why & What - Separate keys from public state**
>
> **What:** Only vault secrets and exported vault files will be encrypted. Browser-stored account names, balances, UTXOs, activity, settings, and node profiles will be plaintext.
>
> **Why:** This follows the approved local-storage boundary and avoids password prompts for public cached state. Anyone with access to the browser profile can read financial metadata.
>
> **Alternatives considered:**
> - *Encrypt all wallet state:* Hides local financial metadata, but adds decryption dependencies to every read.
>
> **Fallback:** Users can delete site data through the wallet or browser. The privacy notice will state the exposure.

## 4. Components

| Component | Responsibility | Proposed path |
|---|---|---|
| Application shell | Navigation, lock state, node status, and accessible view switching | `src/app/App.tsx` |
| Accounts | Create, import, rename, select, export, and delete accounts | `src/features/accounts/` |
| Send | Prepare, review, sign, submit, and invalidate drafts | `src/features/send/` |
| Receive | Copy address and render raw-address QR code | `src/features/receive/` |
| Activity | List local submissions and refresh confirmations | `src/features/activity/` |
| Settings | Manage node profiles, theme, backup, restore, and deletion | `src/features/settings/` |
| Protocol | Validate addresses, select UTXOs, hash, serialize, and sign | `src/lib/helm/` |
| API client | Encode requests and strictly decode node responses | `src/lib/helm/client.ts` |
| Vault cryptography | Derive encryption keys and authenticate vault ciphertext | `src/lib/vault/crypto.ts` |
| Vault service | Create, decrypt, lock, backup, restore, and erase secrets | `src/lib/vault/service.ts` |
| Local stores | Persist public account state, activity, cache, and settings | `src/lib/storage/` |
| Cross-tab state | Propagate lock and account changes through `BroadcastChannel` | `src/lib/storage/sync.ts` |
| Gateway | Validate targets and forward exact Helm routes | `server/gateway.ts` |
| Production server | Serve assets, runtime config, health, and gateway routes | `server/index.ts` |
| Frontend image | Build and run frontend plus gateway as a non-root user | `docker/frontend/Dockerfile` |
| Node image | Build pinned Helm and generate a separate persistent node key | `docker/helm-node/` |
| Compose deployment | Connect services, volumes, health checks, and host ports | `compose.yaml`, `compose.dev.yaml` |

The UI will use React contexts and reducers for shared state. Feature code will call services through explicit interfaces. React components will not contain serialization, encryption, or fetch decoding logic.

## 5. Data model

### 5.1 Protocol values

All amount calculations will use `bigint`. A lossless JSON codec will preserve the complete unsigned 64-bit range at API boundaries. The UI will reject zero, fractional, negative, and greater-than-`u64` payment amounts.

```typescript
type Hex32 = string
type Amount = bigint

interface OutputId {
  tx_hash: Hex32
  index: number
}

interface Output {
  version: 1
  amount: Amount
  data: Hex32
  commitment: Hex32
}

interface OutputEntry {
  id: OutputId
  output: Output
}

interface Input {
  output_id: OutputId
  public_key: Hex32
  witness: string
  signature: string
}

interface Transaction {
  inputs: Input[]
  outputs: Output[]
}

interface TransactionPlan {
  accountId: string
  nodeProfile: NodeProfile
  recipient: Hex32
  amount: Amount
  fee: 0n
  selectedUtxos: OutputEntry[]
  outputs: Output[]
  sighash: Uint8Array
  fingerprint: Hex32
}

interface SignedTransaction {
  hash: Hex32
  payload: Transaction
}
```

On the JSON wire, `Output.version` and `OutputId.index` are unsigned JSON numbers. `Output.amount` is an unsigned 64-bit JSON integer token, which the lossless codec converts to and from `bigint`. `OutputEntry` uses an object with `id` and `output` fields. Hashes, public keys, commitments, and data are unprefixed lowercase hexadecimal strings. A signature contains 128 hexadecimal characters, and the standard payment witness is the empty string. [Wire type sources](https://github.com/snakedye/helm/blob/198fbc25c2b1468e8162271528e00b5453b7714e/helm-core/src/transaction.rs#L116-L139) and [output entry source](https://github.com/snakedye/helm/blob/198fbc25c2b1468e8162271528e00b5453b7714e/helm-core/src/ledger/query.rs#L29-L34) define these shapes.

The protocol module will accept an optional `0x` prefix on user-entered addresses and normalize to lowercase hexadecimal. Receive QR codes will contain the raw 64-character address because Helm defines no payment URI standard.

### 5.2 Vault and account records

```typescript
interface VaultPlaintext {
  version: 1
  accounts: Array<{
    id: string
    name: string
    secretKeyHex: string
    publicKeyHex: Hex32
    address: Hex32
    createdAt: string
  }>
}

interface VaultEnvelope {
  version: 1
  kdf: {
    name: 'PBKDF2-HMAC-SHA-256'
    iterations: number
    saltBase64: string
  }
  cipher: {
    name: 'AES-256-GCM'
    ivBase64: string
    ciphertextBase64: string
  }
}

interface AccountRecord {
  id: string
  name: string
  publicKeyHex: Hex32
  address: Hex32
  createdAt: string
}
```

Vault creation will require a password of at least 12 characters. The crypto module will use Web Crypto with a random 128-bit salt, a random 96-bit initialization vector, and an initial PBKDF2 count of 600,000 iterations. The envelope carries its parameters for later migrations.

Version-1 import will accept exactly 600,000 PBKDF2 iterations, a 16-byte salt, a 12-byte initialization vector, and at most 1 MiB of ciphertext. Other versions and parameters will be rejected before key derivation. A future migration must define its own accepted bounds.

Every vault creation, addition, import, or metadata update will enforce the same 1 MiB decoded-ciphertext ceiling before its atomic write. An overflowing operation will be rejected while preserving the previous valid vault. This bound applies to ciphertext bytes, not Base64 characters.

The same encrypted envelope will be exported as a `.helm-wallet.json` file. Raw-secret export will require the vault password and an explicit reveal action. Restore into an existing vault will be rejected. The user must remove that vault explicitly before restoring another one.

Two removal flows will exist. **Delete vault** requires the password and typed `DELETE` confirmation. **Reset local wallet** is available from the locked screen without the forgotten password. It requires typed `RESET` and warnings that local keys will be unrecoverable without a backup. Reset removes local ciphertext and cached state without revealing secrets.

### 5.3 Node profiles and cached state

```typescript
interface NodeProfile {
  id: string
  name: string
  baseUrl: string
  networkLabel: string
  dedicated: boolean
}

interface CachedBalance {
  accountId: string
  nodeProfileId: string
  amount: string
  utxos: OutputEntry[]
  fetchedAt: string
  stale: boolean
}

type ActivityStatus =
  | 'submitting'
  | 'submitted'
  | 'confirmed'
  | 'submission_unknown'
  | 'rejected'

interface ActivityRecord {
  id: string
  planFingerprint: Hex32
  transactionHash: Hex32
  accountId: string
  nodeProfileId: string
  recipient: Hex32
  amount: string
  fee: '0'
  status: ActivityStatus
  confirmations: string
  createdAt: string
  updatedAt: string
}
```

IndexedDB will hold the encrypted vault, public account records, activity, and cached node data. Local storage will hold theme and selected-view preferences. The storage schema will carry a version and run migrations before reads.

### 5.4 Lock and cross-tab state

Private keys will exist only in decrypted in-memory vault state. A new browser session starts locked. The inactivity clock starts after vault decryption and resets only on a user `pointerdown`, `keydown`, or successful user-initiated vault action. One tab broadcasts that user-activity timestamp, which resets the other tabs' clocks. Automatic refreshes, confirmation polling, timers, and ordinary state-synchronization messages do not count as user activity.

Fifteen elapsed minutes locks every tab, including immediately after wake from system sleep. Explicit lock, account changes, and vault deletion also propagate through `BroadcastChannel`. Locking overwrites decrypted key arrays where practical, releases vault references, and cancels signing controllers. The design does not claim guaranteed memory zeroization by the JavaScript runtime.

## 6. Interfaces and API surface

### 6.1 Protocol functions

```typescript
function generateAccount(name: string): Promise<VaultPlaintext['accounts'][number]>
function importAccount(name: string, secretKeyHex: string): Promise<VaultPlaintext['accounts'][number]>
function deriveAddress(publicKey: Uint8Array): Hex32
function planPayment(input: {
  accountId: string
  nodeProfile: NodeProfile
  senderAddress: Hex32
  recipient: Hex32
  amount: Amount
  utxos: OutputEntry[]
}): TransactionPlan
function signPayment(
  plan: TransactionPlan,
  secretKey: Uint8Array,
): Promise<SignedTransaction>
```

`planPayment` will reject duplicate output IDs, unsupported output versions, nonzero output data, and UTXOs whose commitment differs from `senderAddress`. Every individual amount and the total selected amount must fit unsigned 64-bit range. The recipient must contain exactly 32 bytes, and the payment amount must be greater than zero. A normal payment must contain at least one input even though Helm permits empty transactions for its mining bootstrap.

The function will select UTXOs in node-returned order until their sum covers the amount. It will reject selections requiring more than 255 inputs. It will create recipient output zero and nonzero sender change output one. Output totals must equal selected input totals. Empty recipients and implicit self-send defaults will not be supported.

The plan fingerprint will be SHA-256 over this JSON structure, serialized with RFC 8785 JSON Canonicalization Scheme and encoded as UTF-8:

```typescript
interface FingerprintPayload {
  version: 'helm-wallet-plan/v1'
  accountId: string
  senderAddress: Hex32
  nodeProfile: { id: string; name: string; baseUrl: string; networkLabel: string; dedicated: boolean }
  recipient: Hex32
  amount: string
  fee: '0'
  inputs: Array<{
    id: { tx_hash: Hex32; index: number }
    output: { version: 1; amount: string; data: Hex32; commitment: Hex32 }
  }>
  outputs: Array<{ version: 1; amount: string; data: Hex32; commitment: Hex32 }>
  sighash: Hex32
}
```

RFC 8785 recursively sorts object keys and emits no insignificant whitespace. User-entered profile strings will be normalized to Unicode NFC before planning. Every hexadecimal field will be lowercase without `0x`. Amounts and fees will be decimal strings. Input and output arrays retain transaction order. The resulting digest will be lowercase hexadecimal.

Refetch validation will build a fresh plan with identical account, complete normalized profile, recipient, and amount. The fingerprints must match exactly. A changed UTXO set, node URL, network label, or output order will require another review.

`signPayment` will reproduce the pinned Helm sighash and transaction serialization defined in ch. 6.2.

### 6.2 Byte-level encoding

Let `B2s` mean unkeyed BLAKE2s-256 and `BE64` mean an 8-byte big-endian unsigned integer. The protocol module will implement these layouts exactly:

```text
sighash = B2s(
    for every input outpoint, in transaction order:
        tx_hash[32] || index[1]
    ||
    for every output, in transaction order:
        version[1] || BE64(amount) || data[32] || commitment[32]
)
```

The sighash contains no input or output counts. It excludes public keys, witnesses, signatures, current-input index, and chain identifier. Every V1 input signs the same 32-byte digest with Ed25519 over the raw digest bytes. [Sighash source](https://github.com/snakedye/helm/blob/198fbc25c2b1468e8162271528e00b5453b7714e/helm-core/src/transaction.rs#L623-L648) and [signing source](https://github.com/snakedye/helm/blob/198fbc25c2b1468e8162271528e00b5453b7714e/helm-core/src/transaction.rs#L179-L188) define the behavior.

```text
transaction_hash = B2s(
    BE_USIZE(input_count) ||
    for every input:
        tx_hash[32] || index[1] || witness_bytes || public_key[32]
    ||
    BE_USIZE(output_count) ||
    for every output:
        version[1] || BE64(amount) || data[32] || commitment[32]
)
```

The transaction hash excludes signatures. It includes witness bytes and public keys, with no witness length prefix. `BE_USIZE` follows Rust `usize::to_be_bytes()`. The supported x86_64 target uses 8-byte big-endian counts. The pinned source does not define one count width across 32-bit and 64-bit targets. [Transaction hash source](https://github.com/snakedye/helm/blob/198fbc25c2b1468e8162271528e00b5453b7714e/helm-core/src/transaction.rs#L509-L528) defines the layout.

A standard account address is `B2s(public_key || 32_zero_bytes)`. Payment outputs use version 1 and 32 zero bytes of data. Inputs contain an empty witness, the account public key, and the signature defined above.

### 6.3 Browser client

The browser client will call only same-origin paths. Every request will carry the selected base URL in `X-Helm-Node-URL`. The gateway will never read this value from a build-time frontend variable.

| Browser request | Upstream request | Purpose |
|---|---|---|
| `GET /api/helm/info` | `GET /info` | Connection and health check |
| `POST /api/helm/outputs/search` | `POST /outputs/search` | Fetch current UTXOs for one address |
| `POST /api/helm/transactions` | `POST /transactions` | Submit one signed transaction |
| `GET /api/helm/transactions/:hash/confirmations` | `GET /transactions/:hash/confirmations` | Read confirmation count |
| `GET /api/helm/transactions/:hash/block` | `GET /transactions/:hash/block` | Read containing-block summary |

The client will decode these response types with every listed field required:

```typescript
interface NodeInfo {
  tip_hash: Hex32
  tip_height: bigint
  available_supply: bigint
  public_key: Hex32
  peers: string[]
  cummulative_difficulty: Hex32
}

interface Confirmations {
  confirmations: bigint
}

interface BlockSummary {
  version: number
  hash: Hex32
  prev_block_hash: Hex32
  height: number
  available_supply: bigint
  lead_tx_hash: Hex32
  merkle_root: Hex32
}
```

`NodeInfo.tip_height` and every `available_supply` are unsigned 64-bit JSON numbers. `BlockSummary.height` is an unsigned 32-bit JSON number. The `cummulative_difficulty` spelling matches the source. Its value is 32 little-endian work bytes encoded as hexadecimal, not a JSON integer. [Node information and block schemas](https://github.com/snakedye/helm/blob/198fbc25c2b1468e8162271528e00b5453b7714e/helm-net/src/protocol.rs#L19-L101) define these fields.

The output-search request will use the source-defined hexadecimal form:

```json
{"Addresses":["<64 lowercase hexadecimal characters>"]}
```

The transaction response decoder will require HTTP 201 and a 32-element JSON array of byte values. It will normalize that array to lowercase hexadecimal and require equality with the local transaction hash. The `Location` header is not forwarded or followed. The confirmation decoder will require one object field, `confirmations`, containing an unsigned 64-bit JSON number converted to `bigint`.

No client method will request `GET /transactions/:hash`, because the pinned node does not define that route. [Submission and confirmation behavior](https://github.com/snakedye/helm/blob/198fbc25c2b1468e8162271528e00b5453b7714e/src/api.rs#L78-L127) defines these responses.

### 6.4 Gateway behavior

The gateway will allow only `http:` and `https:` targets. It will reject URL user information, queries, fragments, encoded path separators, dot segments, redirects, unsupported methods, unknown paths, and content types other than JSON for POST requests. Private and Docker-network targets remain allowed.

A base URL may contain a path prefix such as `https://example.test/helm`. Normalization removes trailing slashes. The gateway appends the fixed route to that prefix without resolving away the prefix. A transaction hash route parameter must match exactly 64 lowercase hexadecimal characters, with no `0x` prefix.

Redirect following will be disabled. Upstream responses will pass only an allowed `application/json` content type and the bounded JSON body. The gateway will set `Cache-Control: no-store` and strip every other upstream header, including `Set-Cookie`, `Location`, and authentication challenges.

The gateway will apply these limits:

| Limit | Value |
|---|---:|
| Node URL length | 2,048 characters |
| Request body | 1 MiB |
| Upstream response | 10 MiB |
| Upstream timeout | 10 seconds |
| Error text returned to browser | 2 KiB |

Requests with cross-origin fetch metadata will be rejected. The gateway will not add CORS headers. It will forward only the request body and JSON content type, never browser cookies or arbitrary request headers.

Gateway errors will use this shape without including secret request material:

```json
{
  "error": {
    "code": "UPSTREAM_TIMEOUT",
    "message": "The Helm node did not respond within 10 seconds."
  }
}
```

### 6.5 Runtime configuration

`GET /api/config` will return public runtime configuration:

```json
{
  "dedicatedNode": {
    "name": "Dedicated Node",
    "baseUrl": "http://helm-node:3333",
    "networkLabel": "helm-testnet"
  }
}
```

Standalone deployments will return `{"dedicatedNode":null}`. `HELM_DEDICATED_NODE_URL` and `HELM_DEDICATED_NETWORK_LABEL` control the returned profile. `PORT` controls the internal listener and defaults to `8080`.

`GET /healthz` will return HTTP 200 with `{"status":"ok"}` after the server binds successfully. It reports frontend-process liveness only and performs no node request. These endpoints contain no node secret or wallet data.

## 7. Data flows

### 7.1 Create and restore a vault

1. The user chooses a vault password.
2. The vault service generates the first independent account and encrypts the vault.
3. The service stores ciphertext and public account metadata separately.
4. The UI shows the first address and backup guidance.

Restore accepts either an encrypted vault file or one raw account secret. Vault-file restore asks for the backup password and validates every derived address before storage. Raw-secret restore creates a vault with a user-chosen password.

### 7.2 Connect and refresh

1. The user enters a node URL and a network label, or selects Dedicated Node.
2. The client requests `/info` through the gateway. Any HTTP response establishes network reachability, including an error response.
3. A response passing every `NodeInfo` field check establishes API-info compatibility. Missing or malformed fields establish incompatibility and disable payment preparation.
4. The wallet queries UTXOs for the selected account. A response passing every `OutputEntry` check establishes wallet-read compatibility and permits payment preparation.
5. A successful fresh query marks the profile ready for wallet operations. It does not prove synchronization completion because `NodeInfo` has no synchronization field.
6. A failed or incompatible refresh marks cached values stale and disables payment preparation.

The UI will distinguish unreachable, incompatible, and ready states. It will show the node name, URL, network label, tip height, and insecure HTTP warning where applicable. It will not claim automatic chain identification or synchronization verification.

### 7.3 Prepare and submit a payment

1. The user selects an account and enters recipient and integer amount.
2. The controller fetches fresh UTXOs and calls `planPayment`.
3. The review shows recipient, amount, zero fee, account, node, and user-assigned network label.
4. Any recipient, amount, account, or node change invalidates the plan.
5. Confirmation asks for the vault password if private keys are locked.
6. The controller refetches UTXOs and compares the plan fingerprint. A mismatch returns the user to review.
7. `signPayment` signs once and computes the local transaction hash.
8. Under a cross-tab Web Lock named for the fingerprint, an atomic IndexedDB write creates a `submitting` record before any broadcast request.
9. The client sends one broadcast request with duplicate actions disabled. The signed payload remains in memory and is never persisted.
10. HTTP 201 with a returned hash equal to the local hash changes the record to `submitted`. Any other hash or malformed success response changes it to `submission_unknown`.

A definitive upstream HTTP 400 changes the record to `rejected`. A timeout, connection failure, malformed response, non-400 upstream failure, or application crash after the persisted attempt changes it to `submission_unknown`. Startup performs that last transition for every abandoned `submitting` record.

The application will never retry a signed payload automatically. A `submission_unknown` record permits confirmation lookup and explicit new-plan creation. It does not expose a rebroadcast action. The cross-tab lock and an IndexedDB status check prevent a second attempt for the same fingerprint while its record is `submitting`, `submitted`, `confirmed`, or `submission_unknown`. A `rejected` record permits a new explicit attempt with a new activity ID.

### 7.4 Track confirmations

While the document is visible, the activity controller will poll every 10 seconds. After 5 minutes without a confirmation, it will poll every 60 seconds. Background tabs and closed browsers will not poll.

A positive count changes `submitted` or `submission_unknown` to `confirmed`. A later zero changes `confirmed` to `submitted` when the original broadcast received HTTP 201, and to `submission_unknown` otherwise. `rejected` is terminal. The wallet stores and displays the full unsigned 64-bit count as a decimal string.

Zero means “No confirmations reported,” because the node cannot distinguish pending from unknown transactions. A decreased count remains visible and triggers a chain-reorganization warning without asserting that a reorganization occurred.

### 7.5 Backup, delete, and switch nodes

Backup downloads the existing encrypted envelope without decrypting it to disk. Raw-secret export requires an additional warning and password check. Delete and reset follow the distinct flows in ch. 5.2, so a forgotten password cannot block local recovery.

Switching node profiles invalidates every prepared payment and marks old cached node data stale. The next payment review requires explicit confirmation under the new profile.

## 8. Error handling

| Condition | Required behavior |
|---|---|
| Wrong vault password | Keep ciphertext intact and show a generic decryption failure |
| Tampered vault ciphertext | Reject authentication and do not import partial accounts |
| Unsupported browser crypto | Block vault creation and show an unsupported-browser message |
| Invalid address or amount | Reject locally before any node request |
| Insufficient UTXOs within 255 inputs | Explain the input limit and do not create a plan |
| Node timeout or unreachable URL | Mark cached data stale and disable preparation |
| Malformed node response | Stop the operation and show an incompatible-response error |
| HTTP upstream error | Preserve the operation status and return a bounded, sanitized message |
| Broadcast timeout or ambiguous failure | Record `submission_unknown` and prevent automatic retry |
| Broadcast HTTP 201 with missing or mismatched hash | Record `submission_unknown`, because acceptance cannot be distinguished safely |
| Node rejects broadcast with HTTP 400 | Record `rejected` and require a new explicit preparation |
| Abandoned `submitting` record at startup | Mark `submission_unknown` and never rebroadcast its payload |
| Zero confirmations | Show “No confirmations reported,” without guessing pending or unknown |
| IndexedDB quota or migration failure | Block writes and preserve the last valid encrypted vault |
| Cross-tab vault deletion | Lock other tabs and clear decrypted references |

No error path will log private keys, raw secrets, passwords, complete signed transactions, or vault ciphertext.

## 9. Security and privacy requirements

The Content Security Policy will permit only bundled scripts, styles, images, and same-origin API requests. The application will not load third-party fonts, analytics, price feeds, or CDN assets.

Node operators can observe queried addresses and submitted transactions. A malicious node can also lie about balances and confirmations. The UI and documentation will state these limits without implying that browser signing makes node data trustworthy.

The gateway will bind to the frontend container interface. Compose will publish the frontend on `127.0.0.1` by default. Documentation for non-local exposure will require HTTPS and access control at an external reverse proxy.

Automated secret-scanning checks will cover source changes and test fixtures. Git will stop tracking `.env`, and the local file will remain untouched. Environment-file patterns will enter `.gitignore`. History-rewrite instructions will be documented separately and executed only with explicit approval.

## 10. Docker and deployment

### 10.1 Images

The frontend image will install locked npm dependencies, build the frontend and server, and run as a non-root Node user. The node image will check out the pinned Helm commit and build the `helm` binary with Rust `1.93-bookworm`.

Both images will record the Helm source revision through an image label and runtime diagnostics. Production Compose will use immutable local build contexts and pinned base-image tags. Optional GHCR publishing will use versioned tags rather than `latest` as the release reference.

### 10.2 Node initialization

The node entrypoint will use an explicitly supplied `HELM_SECRET_KEY` when present. Otherwise, it will generate a random key on first start and store it with mode `0600` in the node volume. The entrypoint will never print the key or read browser wallet data.

Compose will set:

```dotenv
HELM_NETWORK_NAME=helm-testnet
HELM_API_PORT=3333
HELM_P2P_PORT=9000
HELM_INDEX_DB_PATH=/var/lib/helm/index.db
HELM_BLOCK_FILE=/var/lib/helm/blocks.dat
```

A named volume will mount `/var/lib/helm`. The default deployment leaves mining and bootstrap unset. The UI will describe a node without bootstrap as isolated. `compose.dev.yaml` also leaves mining unset by default; set `HELM_MINING_DIFFICULTY` explicitly to enable it. [Upstream test environment](https://github.com/snakedye/helm/blob/198fbc25c2b1468e8162271528e00b5453b7714e/tests/cli.rs#L32-L115) defines the difficulty-8 configuration used by funded integration tests.

### 10.3 Network exposure and health

The default host publications will be:

```yaml
ports:
  - "127.0.0.1:${WALLET_PORT:-8080}:8080"
```

The node P2P port will use `${HELM_P2P_PORT:-9000}:9000`. The node API will use Compose `expose`, not a host `ports` entry. Frontend and node health checks will query the local health endpoint and `/info`.

The documented startup path will be:

```bash
test -f .env || cp .env.example .env
docker compose up --build
```

The standalone frontend container will accept runtime dedicated-node configuration only when explicitly supplied. It will otherwise show the node setup view.

## 11. Testing strategy

### 11.1 Proposed project scripts

| Script | Verification scope |
|---|---|
| `npm run lint` | ESLint for browser, server, and tests |
| `npm run typecheck` | Strict TypeScript without emit |
| `npm run test` | Vitest unit and component tests |
| `npm run test:integration` | Gateway and real-node integration tests |
| `npm run test:e2e` | Playwright core browser flows |
| `npm run test:docker` | Compose health and persistence checks |
| `npm run test:secrets` | Pinned Gitleaks scan plus tracked and ignored `.env` assertions |
| `npm run build` | Frontend and production server build |

### 11.2 Unit and component tests

Protocol tests will cover the empty input set, duplicate outpoints, non-owned commitments, exact amount, nonzero change, zero change, 255 inputs, input 256 rejection, full `u64` values, aggregate overflow, malformed hex, invalid output indexes, and deterministic coin selection. Address, sighash, signature, and transaction-hash fixtures will assert exact bytes. Response tests will require every `NodeInfo`, `OutputEntry`, `Confirmations`, and `BlockSummary` field, including `u64` values above JavaScript's safe-integer range.

Checked-in vectors in `tests/fixtures/plan-fingerprints.json` will assert exact fingerprint hexadecimal. Mutations of node URL, network label, UTXO order, recipient, and amount must each change the digest. An identical semantic plan must reproduce the baseline digest.

Vault tests will cover wrong passwords, ciphertext modification, malformed envelopes, random account generation, raw import, backup round trips, schema migration, deletion, and cross-tab lock messages. Boundary fixtures will produce exactly 1,048,576 ciphertext bytes and 1,048,577 bytes. The first must commit and restore, while the second must fail without changing the previous vault. Storage tests will assert that plaintext records contain no `secretKeyHex` or vault ciphertext outside the vault store.

Gateway tests will cover every allowed route and method. They will assert base-path preservation, strict hash parameters, and stripping of `Set-Cookie`, `Location`, and unrelated upstream headers. Negative cases will include credential-bearing URLs, queries, encoded separators, redirects, file schemes, unknown paths, oversized bodies, oversized responses, cross-origin metadata, timeouts, invalid JSON, and disallowed content types. A private Docker-network Helm target must succeed.

Component tests will cover form validation, stale balances, draft invalidation, disabled duplicate submission, raw-secret warnings, and accessible keyboard operation. Persisted-lifecycle tests will crash before broadcast, after the `submitting` write, after HTTP 201, and after a mismatched hash. Cross-tab tests will attempt the same fingerprint concurrently and assert one upstream request.

Fake-clock tests will lock at exactly 15 minutes, reset after each defined user event, ignore polling, propagate activity between tabs, and lock after simulated system sleep. Lock tests will assert canceled controllers, overwritten key arrays, and removed decrypted vault references.

### 11.3 CLI and core differential tests

CI will build unmodified pinned `helm-cli` and point it at a recording HTTP stub. The stub will return crafted `OutputEntry[]` JSON for `POST /outputs/search`, then capture the complete signed body from `POST /transactions`. It will return HTTP 201 and a syntactically valid 32-byte array only to satisfy the CLI response decoder.

Tests will compare the CLI-printed wallet address and local transaction hash with the TypeScript result. They will recompute sighash from the captured outpoints and outputs, then compare every captured public key, empty witness, output, and Ed25519 signature byte for byte. The CLI does not print sighash or signatures, so stdout alone is insufficient.

Exact-match fixtures will include one input and multiple inputs with nonzero change. For every multi-input fixture, the amount will satisfy:

```text
sum(first n-1 UTXOs) < amount < sum(all n UTXOs)
```

That condition makes the wallet select every supplied UTXO, matching CLI policy. At least 32 deterministic secret and payment combinations will run through this harness.

A separate fixture crate under `tests/fixtures/rust-helm/` will link to pinned `helm-core`. It will accept explicit outpoints, outputs, and secrets, then emit expected sighash, signed transaction JSON, signatures, and transaction hash. This helper will cover sufficient-prefix selection and omitted zero change, where wallet policy intentionally differs from the CLI. It will also provide arbitrary multi-input plans and exact 8-byte `usize` fixtures on x86_64.

### 11.4 Real-node and end-to-end tests

The funded-node fixture will follow the upstream bootstrap sequence:

1. Start one isolated node with `HELM_MINING_DIFFICULTY=8`, a unique network name, no bootstrap address, and test-only miner secret `0101...01`.
2. Poll `/info` every 500 ms for up to 30 seconds.
3. Use pinned `helm-cli send-to` to make a zero-amount miner self-send. Poll its confirmations endpoint every 500 ms for up to 90 seconds until confirmations reach one.
4. Repeat the zero self-send and confirmation wait once. Two mining cycles fund the miner despite the empty-mempool mining skip.
5. Query the miner address and require at least `100_000` units.
6. Send `10_000` units to a fresh deterministic browser-test account and wait for one confirmation. That account now has one positive funding UTXO.

Only one funded node will run at a time because host mDNS can otherwise connect isolated test nodes. Block hashes and confirmation latency are not deterministic. [Upstream funding recipe](https://github.com/snakedye/helm/blob/198fbc25c2b1468e8162271528e00b5453b7714e/tests/cli.rs#L211-L251) and [recipient funding example](https://github.com/snakedye/helm/blob/198fbc25c2b1468e8162271528e00b5453b7714e/tests/cli.rs#L487-L500) ground this sequence.

Docker integration will prove gateway connectivity, transaction submission, confirmation polling, node-key persistence, and block/index persistence across container recreation. The test will also verify that the node API has no default host publication.

Playwright will cover vault creation, account addition, encrypted backup, raw-secret restore, payment review, submission, confirmation, offline behavior, deletion, and forgotten-password reset. QR tests will decode the rendered image and require exact equality with the raw account address. A node-switch test will prove that an existing payment plan cannot be submitted.

Automated viewport projects will cover desktop Chromium, Firefox, and WebKit, plus mobile Chrome and mobile Safari viewports. Manual release checks will cover current stable Chromium, Firefox, Safari, and Edge on available desktop and mobile devices. Every matrix entry will include send, receive, backup, restore, keyboard navigation where applicable, and a 200% zoom check. Automated accessibility checks will supplement screen-reader review.

### 11.5 Acceptance criteria

The rebuild is acceptable when:

- All proposed scripts pass without suppressed type or lint errors.
- Recording-CLI and pinned-core differential fixtures pass on the pinned Helm revision, including multi-input and intentional selection-policy cases.
- A signed browser transaction receives HTTP 201 from the real dedicated node and later displays a reported confirmation.
- Repeating the browser action cannot submit the same draft twice.
- Vault backup and restore reproduce every public address without exposing plaintext secrets in stored files.
- Node container recreation preserves its key, block file, and index. Before-and-after checks compare `/info` public key and tip height, then query a previously funded UTXO.
- An arbitrary compatible remote node can be selected without rebuilding the frontend.
- Invalid and incompatible node responses produce visible errors without secret-bearing logs.
- QR decoding returns the exact raw address at every tested viewport.
- Core flows pass keyboard, contrast, reduced-motion, 200% zoom, and defined mobile-viewport checks.
- `npm run test:secrets` passes, `git ls-files --error-unmatch .env` fails, and `git check-ignore .env` succeeds. A SHA-256 checksum proves that setup and verification leave the existing local `.env` content unchanged.
- The user confirms credential revocation before release. No Git history rewrite occurs during implementation.
- Setup, recovery, security limits, upgrades, and troubleshooting documents match tested behavior.

## 12. Migration and rollout

The new application will use storage keys distinct from the development wallet. No code will migrate legacy raw-key input state. Native raw-secret restore remains available as the Helm recovery mechanism.

The implementation will enable TypeScript `strict` and replace the existing single-file app in bounded modules. The protocol port will land with differential fixtures before UI payment code uses it. Docker integration will run against the new gateway before deployment documentation is finalized.

Rollback means stopping the new containers and restoring the prior source revision. The new vault and activity stores will remain in the browser until the user deletes them. Container removal will retain the named node volume unless the user explicitly requests volume deletion.

The credential material in Git history requires revocation outside this implementation. Repository cleanup will preserve the working `.env` file and avoid history rewriting.

## 13. Benefits and costs

| Benefit | Cost |
|---|---|
| Browser signing preserves the custody boundary | TypeScript protocol code needs continued differential testing |
| Runtime node profiles support remote and dedicated nodes | The gateway adds a small server and proxy-security surface |
| Native raw recovery avoids a new wallet standard | Users must transcribe 64 hexadecimal characters per account |
| Compose hides node build and networking setup | Rust builds require time, disk space, and pinned-source maintenance |
| Plaintext public caches simplify offline rendering | Browser-profile access exposes financial metadata |
| Local activity avoids an indexing service | Restoring on a new browser does not reconstruct complete history |

## 14. Residual risks and limits

Helm provides no cryptographic network identity in the pinned API. User labels reduce configuration mistakes but cannot prevent every cross-chain or lookalike-node error.

The gateway can reach private network addresses by design. Localhost binding and external access control limit who can use that capability. Route restrictions do not make an internet-exposed gateway safe without those controls.

A remote node can censor, delay, or falsify API data. The wallet can validate response shape and signatures it creates itself. It cannot independently verify ledger state without additional protocol support.

Full `u64` JSON support depends on lossless parsing at every API boundary. Ordinary `JSON.parse` and `JSON.stringify` are prohibited for amount-bearing payloads.

Pinned transaction hashing uses Rust `usize` for counts. The wallet supports the tested x86_64 layout with 8-byte counts. A node built for a different `usize` width requires a new compatibility target and fixtures.

## 15. Decision log

| Decision | Options considered | Chosen | Rationale |
|---|---|---|---|
| Product scope | Core wallet or full node console | Core wallet | Keeps account and payment flows focused |
| Custody | Browser, node, or backend signing | Browser | Node and gateway remain outside the key boundary |
| Stack | Retain or replace React/Vite | Retain | Existing stack fits the required SPA |
| Legacy state | Migrate or break | Break | Avoids carrying development-wallet behavior forward |
| CLI usage | Runtime service or test oracle | Test oracle | Reuses reference behavior without server custody |
| Recovery | Raw keys, mnemonic, or HD | Raw independent keys | Matches the pinned Helm implementation |
| Accounts | One or multiple per vault | Multiple | Supports separate identities under one password |
| Local encryption | All data or secrets only | Secrets only | Follows the approved storage and privacy boundary |
| Activity | Local submissions or external indexer | Local submissions | Matches available node APIs |
| Network identity | Automatic detection or user labels | User labels | Helm exposes no verifiable chain identifier |
| Fees and selection | CLI exact behavior or sufficient selection | Sufficient selection with zero fee | Avoids spending every fetched UTXO |
| Submission | Treat 201 as confirmed or submitted | Submitted | Confirmation requires a separate endpoint |
| Connectivity | Direct browser or restricted gateway | Restricted gateway | Handles native CORS and TLS limits |
| Node authentication | Native API or custom credentials | Native API | Helm defines no API authentication |
| Docker topology | Combined or separate services | Separate frontend and node services | Preserves process and key isolation |
| Node key | Wallet key or separate generated key | Separate generated key | Prevents reuse across security domains |
| Default network | Testnet or implicit public connection | Testnet with optional bootstrap | Makes isolation and network choice visible |
| Persistence | Upstream README mount or explicit paths | Explicit `/var/lib/helm` paths | Matches recognized node settings |
| Exposure | Public or localhost default | Localhost | Limits unauthenticated gateway access |
| Updates | Automatic or pinned manual | Pinned manual | Prevents unexpected wallet and node changes |
| Verification | UI smoke test or layered tests | Layered tests with CLI differential checks | Covers financial and protocol failure modes |

## Review sign-off

- 2026-12-01 Independent spec reviewer: approved the complete design with a weighted score of 5.0/5.0.
