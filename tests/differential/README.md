# Helm differential fixtures

This directory proves the TypeScript protocol and payment modules against the
unmodified pinned Helm binaries. No production code is imported for the oracle
side: the CLI and `helm-core` are compiled from the pinned commit.

## Pinned source

- Repository: `https://github.com/snakedye/helm.git`
- Commit: `8b73c52b6f42b9fa6ea41b6012f209a6bda60f88`
- CLI: `helm-cli/src/main.rs` (`send-to`)
- Core: `helm-core/src/transaction.rs` (`sighash`, `Transaction::hash`)
- Target assumption: x86_64 with an 8-byte Rust `usize`; the tests assert
  `process.arch === 'x64'` and the fixture helper reports
  `std::mem::size_of::<usize>() === 8`.

The pinned commit has no `--json` flag, so the test parses the CLI's formatted
wallet, transaction, and broadcast sections. The CLI still prints the wallet
address and local transaction hash; signatures are read from the recorded
signed `POST /transactions` body, and sighash is independently recomputed from
the captured outpoints and outputs.

## Files

- `recording-cli.test.ts`: 36 deterministic single/multi-input exact-match
  fixtures plus core-policy differentials (zero change, sufficient prefix,
  arbitrary explicit plans, and 8-byte count vectors).
- `fixtures.ts`: deterministic secret, recipient, UTXO, amount, and change
  generation. Every multi-input fixture satisfies
  `sum(first n-1) < amount < sum(all n)` with non-zero change, so the CLI and
  wallet must spend every supplied UTXO.
- `stub.ts`: recording HTTP stub. `POST /outputs/search` returns the crafted
  `OutputEntry[]`; `POST /transactions` records the complete signed body and
  returns HTTP 201 with a 32-byte hash array for the CLI decoder.
- `../fixtures/rust-helm/`: policy-free Rust fixture crate linked to the same
  pinned `helm-core`. It reads explicit outpoints, outputs, and secrets from
  stdin and emits sighash, signed transaction JSON, signatures, public keys,
  hash, and `usize_bytes`.

## Cache and network assumptions

By default the test clones the pinned repository and builds both binaries once
in `beforeAll` (15-minute build timeout) under:

```text
${TMPDIR:-/tmp}/helm-wallet-differential/8b73c52b6f42b9fa6ea41b6012f209a6bda60f88
${TMPDIR:-/tmp}/helm-wallet-differential/fixture-target/8b73c52b6f42b9fa6ea41b6012f209a6bda60f88
```

The build writes `build-info.json` there with the source revision, Cargo/Rust
versions, target architecture, and generated timestamp. Relative paths in
`Cargo.toml` are satisfied by a git-ignored `helm-core` symlink created during
setup.

Environment overrides:

- `HELM_DIFFERENTIAL_CACHE`: cache root.
- `HELM_SOURCE_DIR`: use an existing clean checkout at the pinned commit
  instead of cloning.
- `HELM_REPO_URL`: alternate clone URL.

A cold run needs Git access to the pinned repository and Cargo access to
crates.io. A warm run only needs the cache. If either network dependency is
unavailable the test fails with the attempted command; it does not substitute
local or fabricated fixtures.

## Verification commands

```bash
npm run test:differential
```

RED was observed before the harness existed (`Cannot find module
'./helm-source'`). GREEN is the 41-test differential run: 36 exact-match CLI
cases, required-coverage metadata, zero-change policy, sufficient-prefix
policy, arbitrary plan parity, and 1/2/3-input `usize` vectors.
