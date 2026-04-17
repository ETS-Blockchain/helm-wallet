# Helm Wallet (Web)

Small dev wallet for `snakedye/helm` that mirrors CLI `send-to` behavior in browser:

- derive sender address from the 32-byte secret key,
- fetch spendable outputs from `POST /outputs/search`,
- build recipient + change outputs,
- sign all inputs,
- broadcast through `POST /transactions`.

## Security note

This app is for local/dev use only. Secret keys are intentionally stored in local storage when using the Save Key action.

## Run

```bash
npm install
npm run dev
```

Open the URL printed by Vite (usually `http://localhost:5173`).

## API configuration

Copy `.env.example` to `.env` and adjust if needed:

```bash
cp .env.example .env
```

By default in development, the app uses `VITE_HELM_API_BASE_URL=/helm-api` and Vite proxies requests to:

- `https://helm.byzantium.etsmtl.club`

This avoids browser CORS failures during local development.

## How to use

1. Enter a 64-hex secret key and click Save Key.
2. Click Refresh Balance.
3. Set recipient and amount, then click Build Transaction.
4. Review preview and click Broadcast Transaction.

If recipient is empty, it defaults to your self address (same as CLI behavior in your send command implementation).
