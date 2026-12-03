export const VAULT_SYNC_CHANNEL = 'helm-wallet-vault-sync'

export type VaultLockReason = 'manual' | 'timeout' | 'remote' | 'delete'

export type VaultSyncMessage =
  | { type: 'activity'; at: number }
  | { type: 'balance'; at: number; accountId: string; nodeProfileId: string }
  | { type: 'recipients'; at: number }
  | { type: 'lock'; at: number; reason: VaultLockReason }
  | { type: 'accounts'; at: number }
  | { type: 'deleted'; at: number }
  | { type: 'sync'; at: number }

export type VaultSyncListener = (message: VaultSyncMessage) => void

export interface VaultSyncBus {
  post(message: VaultSyncMessage): void
  subscribe(listener: VaultSyncListener): () => void
  close(): void
}

type InMemoryListener = (message: VaultSyncMessage) => void

const inMemoryChannels = new Map<string, Set<InMemoryListener>>()

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isLockReason(value: unknown): value is VaultLockReason {
  return value === 'manual' || value === 'timeout' || value === 'remote' || value === 'delete'
}

export function isVaultSyncMessage(value: unknown): value is VaultSyncMessage {
  if (!isRecord(value) || typeof value.type !== 'string') {
    return false
  }
  if (typeof value.at !== 'number' || !Number.isFinite(value.at)) {
    return false
  }
  switch (value.type) {
    case 'activity':
    case 'recipients':
    case 'accounts':
    case 'deleted':
    case 'sync':
      return true
    case 'balance':
      return (
        typeof value.accountId === 'string' &&
        value.accountId.length > 0 &&
        typeof value.nodeProfileId === 'string' &&
        value.nodeProfileId.length > 0
      )
    case 'lock':
      return isLockReason(value.reason)
    default:
      return false
  }
}

class BroadcastSyncBus implements VaultSyncBus {
  private readonly channel: BroadcastChannel
  private readonly listeners = new Set<VaultSyncListener>()
  private closed = false

  constructor(name: string) {
    this.channel = new BroadcastChannel(name)
    this.channel.onmessage = (event: MessageEvent<unknown>) => {
      if (this.closed || !isVaultSyncMessage(event.data)) {
        return
      }
      for (const listener of [...this.listeners]) {
        listener(event.data)
      }
    }
  }

  post(message: VaultSyncMessage): void {
    if (!this.closed) {
      this.channel.postMessage(message)
    }
  }

  subscribe(listener: VaultSyncListener): () => void {
    if (this.closed) {
      return () => undefined
    }
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  close(): void {
    if (this.closed) {
      return
    }
    this.closed = true
    this.listeners.clear()
    this.channel.onmessage = null
    this.channel.close()
  }
}

class InMemorySyncBus implements VaultSyncBus {
  private readonly name: string
  private readonly listeners = new Set<VaultSyncListener>()
  private closed = false

  constructor(name: string) {
    this.name = name
    const channel = inMemoryChannels.get(name) ?? new Set<InMemoryListener>()
    channel.add(this.receive)
    inMemoryChannels.set(name, channel)
  }

  private readonly receive: InMemoryListener = (message) => {
    if (this.closed) {
      return
    }
    for (const listener of [...this.listeners]) {
      listener(message)
    }
  }

  post(message: VaultSyncMessage): void {
    if (this.closed || !isVaultSyncMessage(message)) {
      return
    }
    const channel = inMemoryChannels.get(this.name)
    if (!channel) {
      return
    }
    for (const listener of [...channel]) {
      if (listener !== this.receive) {
        listener(message)
      }
    }
  }

  subscribe(listener: VaultSyncListener): () => void {
    if (this.closed) {
      return () => undefined
    }
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  close(): void {
    if (this.closed) {
      return
    }
    this.closed = true
    this.listeners.clear()
    const channel = inMemoryChannels.get(this.name)
    channel?.delete(this.receive)
    if (channel?.size === 0) {
      inMemoryChannels.delete(this.name)
    }
  }
}

/**
 * Uses the browser BroadcastChannel where available. The in-memory bus is a
 * deterministic fallback for environments without BroadcastChannel (including
 * unit tests); it shares messages between buses with the same channel name.
 */
export function createVaultSync(name: string = VAULT_SYNC_CHANNEL): VaultSyncBus {
  if (typeof globalThis.BroadcastChannel === 'function') {
    return new BroadcastSyncBus(name)
  }
  return new InMemorySyncBus(name)
}

export function createInMemoryVaultSync(name: string = VAULT_SYNC_CHANNEL): VaultSyncBus {
  return new InMemorySyncBus(name)
}
