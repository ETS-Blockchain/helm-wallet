import {
  createVaultSync,
  type VaultLockReason,
  type VaultSyncBus,
  type VaultSyncMessage,
} from '../storage/sync'

export const LOCK_TIMEOUT_MS = 15 * 60 * 1000

export type LockReason = VaultLockReason
export type ActivitySource = 'user' | 'polling'

export interface Cancellable {
  cancel(): void
}

export interface LockControllerOptions {
  sync?: VaultSyncBus
  now?: () => number
  onLock?: (reason: LockReason, remote: boolean) => void
  onDelete?: () => void
  onAccountsChanged?: () => void
}

type TimerHandle = ReturnType<typeof setTimeout>

/**
 * Tracks a single tab's vault lock state and synchronizes activity, lock, and
 * deletion messages with other tabs. A controller always starts locked.
 */
export class LockController {
  private readonly sync: VaultSyncBus
  private readonly ownsSync: boolean
  private readonly now: () => number
  private readonly onLock?: (reason: LockReason, remote: boolean) => void
  private readonly onDelete?: () => void
  private readonly onAccountsChanged?: () => void
  private readonly keyMaterial: Uint8Array[] = []
  private readonly signingControllers = new Set<Cancellable>()
  private readonly unsubscribe: () => void
  private timer: TimerHandle | null = null
  private locked = true
  private disposed = false
  private lastActivityAt = 0

  constructor(options: LockControllerOptions = {}) {
    this.sync = options.sync ?? createVaultSync()
    this.ownsSync = options.sync === undefined
    this.now = options.now ?? Date.now
    this.onLock = options.onLock
    this.onDelete = options.onDelete
    this.onAccountsChanged = options.onAccountsChanged
    this.unsubscribe = this.sync.subscribe((message) => this.handleMessage(message))

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange)
      document.addEventListener('pointerdown', this.handleUserActivity, true)
      document.addEventListener('keydown', this.handleUserActivity, true)
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', this.handleWindowWake)
      window.addEventListener('pageshow', this.handleWindowWake)
    }
  }

  get isLocked(): boolean {
    return this.locked
  }

  /** Starts the inactivity clock after a successful unlock. */
  beginSession(): void {
    if (this.disposed) {
      return
    }
    this.locked = false
    this.lastActivityAt = this.now()
    this.schedule()
  }

  /**
   * Only explicit user activity extends the session. Polling, timers, and
   * ordinary synchronization messages are ignored.
   */
  recordActivity(source: ActivitySource = 'polling'): void {
    if (this.disposed || this.locked || source !== 'user') {
      return
    }
    this.lastActivityAt = this.now()
    this.schedule()
    this.sync.post({ type: 'activity', at: this.lastActivityAt })
  }

  recordUserActivity(): void {
    this.recordActivity('user')
  }

  /** Re-evaluates elapsed time. Safe to call after a system wake. */
  checkExpiry(): void {
    if (this.disposed || this.locked) {
      return
    }
    if (this.now() - this.lastActivityAt >= LOCK_TIMEOUT_MS) {
      this.lock('timeout')
      return
    }
    this.schedule()
  }

  handleWake(): void {
    this.checkExpiry()
  }

  lock(reason: LockReason = 'manual'): void {
    if (this.disposed || this.locked) {
      return
    }
    this.applyLock(reason, false)
    this.sync.post({ type: 'lock', at: this.now(), reason })
  }

  /**
   * Invalidates only this tab after a storage conflict. The tab that won the
   * conflict must remain usable, so this deliberately does not broadcast.
   */
  invalidate(reason: LockReason = 'remote'): void {
    if (this.disposed || this.locked) {
      return
    }
    this.applyLock(reason, false)
  }

  /** Notifies other tabs that local vault data was removed. */
  broadcastDeletion(): void {
    if (!this.disposed) {
      this.sync.post({ type: 'deleted', at: this.now() })
    }
  }

  /**
   * Replaces the active key material after a vault commit. Previous byte arrays
   * are zeroed first so account edits do not accumulate stale secret copies.
   */
  replaceKeyMaterial(...arrays: Uint8Array[]): void {
    for (const array of this.keyMaterial) {
      array.fill(0)
    }
    this.keyMaterial.length = 0

    for (const array of arrays) {
      if (this.locked || this.disposed) {
        array.fill(0)
      } else {
        this.keyMaterial.push(array)
      }
    }
  }

  registerKeyMaterial(...arrays: Uint8Array[]): void {
    this.replaceKeyMaterial(...arrays)
  }

  registerSigningController(controller: Cancellable): () => void {
    if (this.locked || this.disposed) {
      controller.cancel()
      return () => undefined
    }
    this.signingControllers.add(controller)
    return () => {
      this.signingControllers.delete(controller)
    }
  }

  dispose(): void {
    if (this.disposed) {
      return
    }
    this.disposed = true
    this.clearTimer()
    this.unsubscribe()
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange)
      document.removeEventListener('pointerdown', this.handleUserActivity, true)
      document.removeEventListener('keydown', this.handleUserActivity, true)
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', this.handleWindowWake)
      window.removeEventListener('pageshow', this.handleWindowWake)
    }
    this.clearSensitiveState()
    if (this.ownsSync) {
      this.sync.close()
    }
  }

  private readonly handleVisibilityChange = (): void => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      this.checkExpiry()
    }
  }

  private readonly handleUserActivity = (): void => {
    this.recordActivity('user')
  }

  private readonly handleWindowWake = (): void => {
    this.handleWake()
  }

  private handleMessage(message: VaultSyncMessage): void {
    if (this.disposed) {
      return
    }

    switch (message.type) {
      case 'activity': {
        if (!this.locked) {
          // Clamp a remote clock that runs ahead so it cannot extend the session
          // beyond the receiver's own 15-minute window.
          this.lastActivityAt = Math.max(
            this.lastActivityAt,
            Math.min(message.at, this.now()),
          )
          this.schedule()
        }
        return
      }
      case 'lock': {
        if (!this.locked) {
          this.applyLock(message.reason, true)
        }
        return
      }
      case 'deleted': {
        if (!this.locked) {
          this.applyLock('delete', true)
        }
        this.onDelete?.()
        return
      }
      case 'accounts': {
        this.onAccountsChanged?.()
        return
      }
      case 'sync': {
        return
      }
    }
  }

  private applyLock(reason: LockReason, remote: boolean): void {
    this.locked = true
    this.clearTimer()
    this.clearSensitiveState()
    this.onLock?.(reason, remote)
  }

  private clearSensitiveState(): void {
    for (const array of this.keyMaterial) {
      array.fill(0)
    }
    this.keyMaterial.length = 0

    for (const controller of this.signingControllers) {
      controller.cancel()
    }
    this.signingControllers.clear()
  }

  private schedule(): void {
    this.clearTimer()
    if (this.locked || this.disposed) {
      return
    }
    const elapsed = Math.max(0, this.now() - this.lastActivityAt)
    const remaining = Math.max(0, LOCK_TIMEOUT_MS - elapsed)
    this.timer = setTimeout(() => {
      this.timer = null
      this.checkExpiry()
    }, remaining)
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }
}
