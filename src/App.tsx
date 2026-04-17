import { useMemo, useState } from 'react'
import {
  HelmApi,
  apiBaseFromEnv,
  formatBroadcastHash,
} from './lib/helmApi'
import type { OutputEntry, Transaction } from './lib/types'
import {
  type SendToDraft,
  buildSendToDraft,
  deriveWalletFromSecret,
  parseAmount,
} from './lib/wallet'

const CARD_CLASS = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-sm'

function App() {
  const [secret, setSecret] = useState('')
  const [recipient, setRecipient] = useState('')
  const [amountInput, setAmountInput] = useState('')
  const [senderAddress, setSenderAddress] = useState('')
  const [balance, setBalance] = useState<bigint>(0n)
  const [utxos, setUtxos] = useState<OutputEntry[]>([])
  const [draft, setDraft] = useState<SendToDraft | null>(null)
  const [broadcastHash, setBroadcastHash] = useState('')
  const [activity, setActivity] = useState<string[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const api = useMemo(() => new HelmApi(apiBaseFromEnv()), [])

  const pushLog = (entry: string) => {
    setActivity((prev) => [`${new Date().toISOString()} ${entry}`, ...prev].slice(0, 8))
  }

  const persistSecret = () => {
    setSecret(secret.trim())
    pushLog('Secret key loaded for this session only')
  }

  const clearSecret = () => {
    setSecret('')
    setSenderAddress('')
    setBalance(0n)
    setUtxos([])
    setDraft(null)
    pushLog('Secret key removed')
  }

  const refreshBalance = async () => {
    setError('')
    setBusy(true)
    try {
      const wallet = await deriveWalletFromSecret(secret)
      const nextUtxos = (await api.searchOutputs(wallet.selfAddressHex)).slice(0, 255)
      const nextBalance = nextUtxos.reduce((sum, entry) => sum + BigInt(entry.output.amount), 0n)

      setSenderAddress(wallet.selfAddressHex)
      setUtxos(nextUtxos)
      setBalance(nextBalance)
      pushLog(`Fetched ${nextUtxos.length} UTXOs for sender address`) 
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const buildTransaction = async () => {
    setError('')
    setBusy(true)
    setBroadcastHash('')
    setDraft(null)
    try {
      const wallet = await deriveWalletFromSecret(secret)
      const parsedAmount = parseAmount(amountInput)
      const freshUtxos = (await api.searchOutputs(wallet.selfAddressHex)).slice(0, 255)
      const nextDraft = await buildSendToDraft({
        secretKeyHex: secret,
        recipientAddressHex: recipient,
        amount: parsedAmount,
        utxos: freshUtxos,
      })

      setSenderAddress(nextDraft.selfAddress)
      setUtxos(freshUtxos)
      setBalance(nextDraft.balance)
      setDraft(nextDraft)
      pushLog(`Built transaction ${nextDraft.txHash}`)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const broadcastDraft = async () => {
    if (!draft) {
      setError('Build transaction first')
      return
    }
    setError('')
    setBusy(true)
    try {
      const result = await api.broadcastTransaction(draft.tx)
      setBroadcastHash(result.hash)
      pushLog(`Broadcasted ${result.hash}`)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="min-h-screen bg-slate-50">
      <div className="mx-auto w-full max-w-5xl p-4 sm:p-6 lg:p-8">
        <header className="mb-4 rounded-2xl border border-slate-200 bg-gradient-to-r from-white to-slate-100 p-5 shadow-sm sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-cyan-700">Helm Wallet</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">Send Transactions with Confidence</h1>
          <p className="mt-2 text-sm text-slate-600 sm:text-base">
            Check your balance and send coins in a few simple steps.
          </p>

          <ol className="mt-4 grid gap-2 text-sm text-slate-700 sm:grid-cols-2 lg:grid-cols-4">
            <li className="rounded-lg border border-slate-200 bg-white px-3 py-2">1. Save your key</li>
            <li className="rounded-lg border border-slate-200 bg-white px-3 py-2">2. Check balance</li>
            <li className="rounded-lg border border-slate-200 bg-white px-3 py-2">3. Create transaction</li>
            <li className="rounded-lg border border-slate-200 bg-white px-3 py-2">4. Send transaction</li>
          </ol>
        </header>

        <section className={CARD_CLASS}>
          <h2 className="text-lg font-semibold text-slate-900">Key Management</h2>
          <p className="mt-1 text-sm text-slate-600">
            This app never stores your key. It is kept in memory and cleared on refresh.
          </p>

          <label className="mt-4 block text-sm font-medium text-slate-700">
            Secret Key (64 hex characters)
            <input
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-200"
              value={secret}
              onChange={(e) => setSecret(e.target.value.trim())}
              placeholder="Paste your private key"
            />
          </label>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              className="rounded-xl bg-cyan-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-60"
              onClick={persistSecret}
            >
              Save Key
            </button>
            <button
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              onClick={clearSecret}
            >
              Delete Key
            </button>
            <button
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={busy}
              onClick={refreshBalance}
            >
              Check Balance
            </button>
          </div>
        </section>

        <section className={`${CARD_CLASS} mt-4`}>
          <h2 className="text-lg font-semibold text-slate-900">Send Coins</h2>
          <p className="mt-1 text-sm text-slate-600">If recipient is empty, coins are sent back to your own address.</p>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <label className="block text-sm font-medium text-slate-700">
              Recipient Address
              <input
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-200"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value.trim())}
                placeholder="32-byte address (hex)"
              />
            </label>

            <label className="block text-sm font-medium text-slate-700">
              Amount
              <input
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-200"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value.trim())}
                placeholder="How much to send"
              />
            </label>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              className="rounded-xl bg-cyan-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={busy}
              onClick={buildTransaction}
            >
              Create Transaction
            </button>
            <button
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={busy || !draft}
              onClick={broadcastDraft}
            >
              Send Transaction
            </button>
          </div>
        </section>

        <section className={`${CARD_CLASS} mt-4 grid gap-4 md:grid-cols-2`}>
          <div>
            <h3 className="text-base font-semibold text-slate-900">Wallet Status</h3>
            <dl className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-[140px_1fr]">
              <dt className="font-medium text-slate-500">Address</dt>
              <dd className="break-all text-slate-800">{senderAddress || '-'}</dd>
              <dt className="font-medium text-slate-500">Balance</dt>
              <dd className="text-slate-800">{balance.toString()} units</dd>
              <dt className="font-medium text-slate-500">UTXOs</dt>
              <dd className="text-slate-800">{utxos.length}</dd>
            </dl>
          </div>

          <div>
            <h3 className="text-base font-semibold text-slate-900">Broadcast Status</h3>
            <dl className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-[140px_1fr]">
              <dt className="font-medium text-slate-500">Node Hash</dt>
              <dd className="break-all text-slate-800">{broadcastHash || '-'}</dd>
              <dt className="font-medium text-slate-500">Normalized Hash</dt>
              <dd className="break-all text-slate-800">{formatBroadcastHash(broadcastHash) || '-'}</dd>
            </dl>
          </div>
        </section>

        {draft && (
          <section className={`${CARD_CLASS} mt-4`}>
            <h2 className="text-lg font-semibold text-slate-900">Transaction Preview</h2>
            <pre className="mt-3 max-h-96 overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-800 sm:text-sm">
              {JSON.stringify(redactTxForView(draft.tx), null, 2)}
            </pre>
          </section>
        )}

        <section className={`${CARD_CLASS} mt-4`}>
          <h2 className="text-lg font-semibold text-slate-900">Activity</h2>
          {error && (
            <p className="mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}

          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-700">
            {activity.map((entry) => (
              <li key={entry} className="break-words">
                {entry}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  )
}

function redactTxForView(tx: Transaction) {
  return {
    ...tx,
    inputs: tx.inputs.map((input) => ({
      ...input,
      signature: `${input.signature.slice(0, 16)}...`,
    })),
  }
}

export default App
