import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'

import { parseTransaction } from '../../src/lib/helm/json'
import { computeTransactionHash } from '../../src/lib/helm/transaction'

type Mode =
  | 'success'
  | 'unknown'
  | 'rejected'
  | 'mismatch'
  | 'hang'
  | 'incompatible'
  | 'empty'
  | 'quarantine'
  | 'orphaned'

const PORT = Number(process.env.STUB_PORT ?? '3334')
const ZERO_32 = '00'.repeat(32)

let mode: Mode = 'success'
let amount = 1_000_000
let confirmations = 0
let transactionPosts = 0
let infoRequests = 0
let outputRequests = 0
let statusRequests = 0
let latencyMs = 0
let transactions: string[] = []
let mempool: unknown[] = []

function sendJson(res: ServerResponse, status: number, value: unknown): void {
  const body = Buffer.from(JSON.stringify(value), 'utf8')
  res.statusCode = status
  res.setHeader('content-type', 'application/json')
  res.setHeader('content-length', String(body.byteLength))
  res.end(body)
}

function sendText(res: ServerResponse, status: number, value: string): void {
  res.statusCode = status
  res.setHeader('content-type', 'text/plain; charset=utf-8')
  res.end(value)
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += buffer.byteLength
    if (size > 1_048_576) {
      throw new Error('request too large')
    }
    chunks.push(buffer)
  }
  return Buffer.concat(chunks).toString('utf8')
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const body = await readBody(req)
  return body.length === 0 ? {} : JSON.parse(body)
}

function nodeInfo() {
  return {
    status: 'ok',
    syncing: false,
    tip_hash: 'aa'.repeat(32),
    tip_height: 42,
    available_supply: 1_000_000_000,
    public_key: 'bb'.repeat(32),
    peers: ['127.0.0.1:9000'],
    cummulative_difficulty: 'cc'.repeat(32),
  }
}

function reset(): void {
  mode = 'success'
  amount = 1_000_000
  confirmations = 0
  transactionPosts = 0
  infoRequests = 0
  outputRequests = 0
  statusRequests = 0
  transactions = []
  mempool = []
  // Latency is set explicitly by the perf harness; reset clears it.
  latencyMs = 0
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? '127.0.0.1'}`)
    const path = url.pathname

    if (latencyMs > 0 && !path.startsWith('/__test/')) {
      await new Promise((resolve) => setTimeout(resolve, latencyMs))
    }

    if (path === '/__test/health') {
      sendJson(res, 200, { status: 'ok' })
      return
    }
    if (path === '/__test/reset' && req.method === 'POST') {
      reset()
      sendJson(res, 200, { ok: true })
      return
    }
    if (path === '/__test/state' && req.method === 'GET') {
      sendJson(res, 200, {
        mode,
        amount,
        confirmations,
        transactionPosts,
        transactions,
        infoRequests,
        outputRequests,
        statusRequests,
        latencyMs,
        mempool,
      })
      return
    }
    if (path === '/__test/mode' && req.method === 'POST') {
      const body = (await readJson(req)) as {
        mode?: Mode
        amount?: number
        confirmations?: number
      }
      if (body.mode !== undefined) {
        mode = body.mode
      }
      if (typeof body.amount === 'number') {
        amount = body.amount
      }
      if (typeof body.confirmations === 'number') {
        confirmations = body.confirmations
      }
      sendJson(res, 200, { ok: true })
      return
    }
    if (path === '/__test/confirm' && req.method === 'POST') {
      const body = (await readJson(req)) as { count?: number }
      confirmations = typeof body.count === 'number' ? body.count : 1
      sendJson(res, 200, { ok: true, confirmations })
      return
    }
    if (path === '/__test/latency' && req.method === 'POST') {
      const body = (await readJson(req)) as { ms?: number }
      latencyMs =
        typeof body.ms === 'number' && Number.isFinite(body.ms)
          ? Math.max(0, Math.min(5_000, body.ms))
          : 0
      sendJson(res, 200, { ok: true, latencyMs })
      return
    }
    if (path === '/__test/mempool' && req.method === 'POST') {
      const body = (await readJson(req)) as { entries?: unknown[] }
      mempool = Array.isArray(body.entries) ? body.entries : []
      sendJson(res, 200, { ok: true, mempool })
      return
    }

    if (path === '/info' && req.method === 'GET') {
      infoRequests += 1
      if (mode === 'incompatible') {
        sendJson(res, 200, { tip_height: 'not-a-number' })
        return
      }
      if (mode === 'quarantine') {
        sendJson(res, 503, {
          ...nodeInfo(),
          status: 'quarantined',
        })
        return
      }
      sendJson(res, 200, nodeInfo())
      return
    }

    const utxoMatch = path.match(
      /^\/addresses\/([0-9a-f]{64})\/utxos$/u,
    )
    if (utxoMatch !== null && req.method === 'GET') {
      outputRequests += 1
      if (mode === 'incompatible') {
        sendJson(res, 200, { items: [{ bad: true }], next_cursor: null })
        return
      }
      if (mode === 'empty') {
        sendJson(res, 200, { items: [], next_cursor: null })
        return
      }
      const address = utxoMatch[1] ?? ZERO_32
      sendJson(res, 200, {
        items: [
          {
            id: { tx_hash: '11'.repeat(32), index: 0 },
            output: {
              version: 1,
              amount,
              data: ZERO_32,
              commitment: address,
            },
            spent_in_mempool: false,
            pending: false,
          },
        ],
        next_cursor: null,
      })
      return
    }

    if (path === '/fees' && req.method === 'GET') {
      sendJson(res, 200, {
        mempool_size: 1,
        mempool_vsize: 200,
        min_fee_rate: 0,
        median_fee_rate: 1,
        max_fee_rate: 2,
        suggested_fee_rate: 1,
        suggested_fee: 300,
      })
      return
    }

    if (path === '/mempool' && req.method === 'GET') {
      sendJson(res, 200, mempool)
      return
    }

    if (path === '/transactions' && req.method === 'POST') {
      transactionPosts += 1
      const body = await readBody(req)
      if (mode === 'hang') {
        await new Promise(() => undefined)
        return
      }
      if (mode === 'unknown') {
        sendText(res, 500, 'ambiguous test failure')
        return
      }
      if (mode === 'rejected') {
        sendJson(res, 400, {
          code: 'invalid_request',
          message: 'rejected by stub node',
          details: null,
          request_id: '',
        })
        return
      }
      const transaction = parseTransaction(body)
      const hash = computeTransactionHash(transaction)
      const hashHex = Array.from(hash, (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join('')
      transactions.push(hashHex)
      if (mode === 'mismatch') {
        sendJson(res, 201, Array.from({ length: 32 }, () => 0))
        return
      }
      sendJson(res, 201, Array.from(hash))
      return
    }

    const statusMatch = path.match(
      /^\/transactions\/([0-9a-f]{64})\/status$/u,
    )
    if (statusMatch !== null && req.method === 'GET') {
      statusRequests += 1
      const hash = statusMatch[1] ?? ZERO_32
      const confirmed = confirmations > 0
      sendJson(res, 200, {
        tx_hash: hash,
        status:
          mode === 'orphaned'
            ? 'orphaned'
            : confirmed
              ? 'confirmed'
              : 'pending',
        confirmations: mode === 'orphaned' ? 0 : confirmations,
        block_hash: confirmed ? '22'.repeat(32) : null,
        height: confirmed ? 1 : null,
        fee: 0,
        vsize: 250,
      })
      return
    }

    sendText(res, 404, 'not found')
  } catch {
    sendJson(res, 400, { error: { message: 'bad request' } })
  }
})

server.listen(PORT, '127.0.0.1', () => {
  console.log(`stub Helm node listening at http://127.0.0.1:${PORT}`)
})
