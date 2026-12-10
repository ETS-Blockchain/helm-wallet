# Glossary

- **Helm** — the node and protocol this wallet talks to. The wallet requires
  v0.2.3 (`8b73c52b6f42b9fa6ea41b6012f209a6bda60f88`) or a compatible node.
- **ɛ (helm)** — the display unit. `1 ɛ = 1 helm = 1,000,000 micro-helm`.
- **micro-helm (µɛ)** — the node's integer unit. Whole numbers only.
- **Wallet gateway** — the same-origin `/api/helm` server that forwards a fixed
  route table to the selected node.
- **Node profile** — a user-named node URL. The network label is user-assigned;
  Helm exposes no verified chain identity.
- **Vault** — the password-encrypted local store of keys and metadata.
- **Address commitment / data** — an address is a 32-byte commitment; data is an
  optional 32-byte tag. Ownership requires both to match.
- **UTXO** — an unspent output the node currently reports. The node has no
  complete history API.
- **Spendable Balance** — V1 outputs not spent in the mempool. The only amount
  used for coin selection, Max, and amount validation.
- **Balance** — Spendable + Mempool-Spent + Unsupported.
- **Mempool-Spent** — a V1 output already committed to a pending payment.
- **Unsupported output** — a V2/V3 output the wallet can list but cannot spend.
- **Pending** — accepted by the node but not confirmed.
- **Confirmed** — included in the canonical chain.
- **Orphaned** — was in a block, no longer on the canonical chain. First-class
  warning state; do not resend blindly.
- **Outcome unknown** — the broadcast may or may not have reached the node.
  Never auto-retried.
- **Rejected** — the node definitively refused the broadcast. The persisted
  reason is shown in Activity.
- **Quarantined / reindex required** — `/health` reports
  `reindex_required`. Reads may be stale and sends are blocked until the node
  is manually reindexed.
- **Syncing** — the node is below the chain tip. Informational; reads continue.
- **Differential oracle** — the pinned Rust Helm CLI and fixture binary used to
  prove the TypeScript protocol matches upstream.
