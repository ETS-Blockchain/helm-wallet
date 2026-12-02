import { Card, InlineNotice } from '../../app/ui'
import { VaultSettings } from '../vault/VaultSettings'
import { NodeSettings } from './NodeSettings'

export function SettingsView() {
  return (
    <div className="grid gap-4">
      <NodeSettings />
      <VaultSettings />
      <Card>
        <h2 className="text-lg font-semibold">Security limits</h2>
        <p className="mt-2 text-sm text-muted">
          Browser signing keeps private keys away from the node, but a malicious
          node can lie about balances and confirmations. Helm exposes current
          UTXOs, not complete history, so activity is local to this browser
          profile.
        </p>
        <InlineNotice tone="info" className="mt-4">
          The wallet locks after fifteen minutes without user activity. Locking
          clears decrypted key references from the application.
        </InlineNotice>
      </Card>
    </div>
  )
}
