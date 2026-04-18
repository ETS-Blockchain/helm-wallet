# Project Guidelines

## Build And Validate
- Install dependencies: `npm install`
- Start local development server: `npm run dev`
- Lint before finishing code changes: `npm run lint`
- Verify TypeScript + production build before finishing substantial changes: `npm run build`
- There is currently no test runner configured in this repository.

## Architecture
- UI entrypoints:
  - `src/main.tsx` mounts the app.
  - `src/App.tsx` contains the main wallet flow UI and async actions.
- Core wallet/domain logic lives in `src/lib/`:
  - `wallet.ts`: key derivation, transaction draft building, signing, and hashing.
  - `helmApi.ts`: typed API client for output search and transaction broadcast.
  - `hex.ts`: strict hex parsing/validation and byte conversion helpers.
  - `types.ts`: transaction/output API types.
- Keep crypto/serialization logic in `src/lib/*`; avoid duplicating those rules in React components.

## Conventions
- Use strict hex normalization/validation via `assertHex`, `toBytes`, and related helpers from `src/lib/hex.ts` before processing user-provided secrets, addresses, hashes, or output IDs.
- Keep amounts as `bigint` while calculating balances/change; only convert to `number` at the transaction output boundary using existing guards.
- Use `async`/`await` with explicit error handling in UI actions (`try/catch/finally` with busy and error state updates).
- Preserve existing TypeScript strictness and avoid introducing unused locals/parameters.

## Crypto And API Gotchas
- `@noble/ed25519` must keep SHA-512 configured (see `src/lib/wallet.ts`) for browser-compatible deterministic signing.
- UTXO selection is intentionally capped to 255 entries in wallet flow; preserve that behavior unless explicitly changing protocol behavior.
- When recipient is empty, flow defaults to self address (CLI-compatible behavior).
- In development, API calls should use `/helm-api` via Vite proxy; production API base comes from `VITE_HELM_API_BASE_URL`.

## References
- See `README.md` for setup, env configuration, and user flow.
- See `vite.config.ts` for development proxy behavior.
- See `tsconfig.app.json` and `eslint.config.js` for compile/lint constraints.
