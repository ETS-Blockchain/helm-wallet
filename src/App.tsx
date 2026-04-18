import { useMemo, useRef, useState } from 'react'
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
  type WalletContext,
} from './lib/wallet'
import { toHex } from './lib/hex'

const CARD_CLASS = 'rounded-2xl border border-slate-200 bg-white p-5 shadow-sm'

function App() {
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
  const [showSecret, setShowSecret] = useState(false)
  const secretInputRef = useRef<HTMLInputElement | null>(null)
  const walletRef = useRef<WalletContext | null>(null)

  const api = useMemo(() => new HelmApi(apiBaseFromEnv()), [])

  const pushLog = (entry: string) => {
    setActivity((prev) => [`${new Date().toISOString()} ${entry}`, ...prev].slice(0, 8))
  }

  const persistSecret = async () => {
    const normalizedSecret = secretInputRef.current?.value.trim() ?? ''
    setError('')
    setBusy(true)
    try {
      const wallet = await deriveWalletFromSecret(normalizedSecret)
      walletRef.current = wallet
      setSenderAddress(wallet.selfAddressHex)
      pushLog(`Secret key loaded and address derived: ${wallet.selfAddressHex}`)
    } catch (err) {
      walletRef.current = null
      setSenderAddress('')
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const clearSecret = () => {
    if (secretInputRef.current) {
      secretInputRef.current.value = ''
    }
    walletRef.current = null
    setShowSecret(false)
    setSenderAddress('')
    setBalance(0n)
    setUtxos([])
    setDraft(null)
    pushLog('Secret key removed')
  }

  const generateSecret = () => {
    const keyBytes = new Uint8Array(32)
    crypto.getRandomValues(keyBytes)
    setError('')
    if (secretInputRef.current) {
      secretInputRef.current.value = toHex(keyBytes)
    }
    walletRef.current = null
    setShowSecret(false)
    setSenderAddress('')
    setBalance(0n)
    setUtxos([])
    setDraft(null)
    setBroadcastHash('')
    pushLog('Generated a new secret key')
  }

  const refreshBalance = async () => {
    const wallet = walletRef.current
    if (!wallet) {
      setError('Generate address first')
      return
    }

    setError('')
    setBusy(true)
    try {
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
    const wallet = walletRef.current
    if (!wallet) {
      setError('Generate address first')
      return
    }

    setError('')
    setBusy(true)
    setBroadcastHash('')
    setDraft(null)
    try {
      const parsedAmount = parseAmount(amountInput)
      const freshUtxos = (await api.searchOutputs(wallet.selfAddressHex)).slice(0, 255)
      const nextDraft = await buildSendToDraft({
        wallet,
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
            <div className="relative mt-1">
              <input
                ref={secretInputRef}
                type={showSecret ? 'text' : 'password'}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 pr-10 text-sm text-slate-900 shadow-sm outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-200"
                placeholder="Paste your private key"
              />

              <button
                type="button"
                className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-500 transition hover:text-slate-700"
                onClick={() => setShowSecret((prev) => !prev)}
                aria-label={showSecret ? 'Hide key' : 'Show key'}
                title={showSecret ? 'Hide key' : 'Show key'}
              >
                {showSecret ? <EyeOffIcon /> : <EyeIcon />}
              </button>
            </div>
          </label>

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              className="rounded-xl bg-cyan-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={busy}
              onClick={persistSecret}
            >
              Generate Address
            </button>
            <button
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              disabled={busy}
              onClick={clearSecret}
            >
              <span className="inline-flex items-center gap-2">
                <TrashIcon />
                Delete Key
              </span>
            </button>
            <button
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              disabled={busy}
              onClick={generateSecret}
            >
              <span className="inline-flex items-center gap-2">
                <RetryIcon />
                Generate Key
              </span>
            </button>
            <button
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
              disabled={busy}
              onClick={refreshBalance}
            >
              <span className="inline-flex items-center gap-2">
                <WalletIcon />
                Check Balance
              </span>
            </button>
          </div>
        </section>

        <section className={`${CARD_CLASS} mt-4`}>
          <h2 className="text-lg font-semibold text-slate-900">Send Coins</h2>
          <p className="mt-1 text-sm text-slate-600">If recipient is empty, coins are sent back to your own address.</p>

          <div className="mt-4 grid gap-4 md:grid-cols-[2fr_1fr]">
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

        <section className={`${CARD_CLASS} mt-4`}>
          <h3 className="text-base font-semibold text-slate-900">Wallet Status</h3>
          <dl className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-[140px_1fr]">
            <dt className="font-medium text-slate-500">Address</dt>
            <dd className="break-all text-slate-800">{senderAddress || '-'}</dd>
            <dt className="font-medium text-slate-500">Balance</dt>
            <dd className="text-slate-800">{balance.toString()} units</dd>
            <dt className="font-medium text-slate-500">UTXOs</dt>
            <dd className="text-slate-800">{utxos.length}</dd>
          </dl>
        </section>

        <section className={`${CARD_CLASS} mt-4`}>
          <h3 className="text-base font-semibold text-slate-900">Broadcast Status</h3>
          <dl className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-[140px_1fr]">
            <dt className="font-medium text-slate-500">Node Hash</dt>
            <dd className="break-all text-slate-800">{broadcastHash || '-'}</dd>
            <dt className="font-medium text-slate-500">Normalized Hash</dt>
            <dd className="break-all text-slate-800">{formatBroadcastHash(broadcastHash) || '-'}</dd>
          </dl>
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

function EyeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5" aria-hidden="true">
      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

function EyeOffIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5" aria-hidden="true">
      <path d="M3 3l18 18" />
      <path d="M10.6 10.7A3 3 0 0 0 12 15a3 3 0 0 0 2.3-1.1" />
      <path d="M6.7 6.8A14.7 14.7 0 0 0 2 12s3.5 6 10 6c2 0 3.7-.5 5.1-1.3" />
      <path d="M9.9 4.3A11.6 11.6 0 0 1 12 4c6.5 0 10 6 10 6a15.6 15.6 0 0 1-2.6 3.3" />
    </svg>
  )
}

function TrashIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
      <path d="M3 6h18" />
      <path d="M8 6V4h8v2" />
      <path d="M19 6l-1 14H6L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
    </svg>
  )
}

function RetryIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </svg>
  )
}

function WalletIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-4 w-4" aria-hidden="true">
      <path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H18a3 3 0 0 1 3 3v1H17.5a2.5 2.5 0 0 0 0 5H21v1a3 3 0 0 1-3 3H5.5A2.5 2.5 0 0 1 3 15.5v-8Z" />
      <path d="M21 9h-3.5a2.5 2.5 0 0 0 0 5H21V9Z" />
      <circle cx="17.5" cy="11.5" r="0.75" fill="currentColor" stroke="none" />
    </svg>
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
