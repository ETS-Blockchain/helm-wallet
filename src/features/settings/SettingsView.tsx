import { Icon } from '../../app/icons'
import { Card, InlineNotice } from '../../app/ui'
import { VaultSettings } from '../vault/VaultSettings'
import { NodeSettings } from './NodeSettings'

export function SettingsView() {
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] xl:items-start">
      <NodeSettings />

      <div className="grid gap-5">
        <VaultSettings />

        <Card>
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-[9px] bg-surface-muted text-accent">
              <Icon name="shield" size={17} />
            </span>
            <h2 className="text-lg font-semibold tracking-[-0.01em]">
              Security limits
            </h2>
          </div>
          <p className="mt-3 text-sm text-muted">
            Browser signing keeps private keys away from the node, but a
            malicious node can lie about balances and confirmations. Helm
            exposes current UTXOs, not complete history, so activity is local to
            this browser profile.
          </p>
          <InlineNotice tone="info" className="mt-4">
            The wallet locks after fifteen minutes without user activity.
            Locking clears decrypted key references from the application.
          </InlineNotice>
        </Card>
      </div>
    </div>
  )
}
