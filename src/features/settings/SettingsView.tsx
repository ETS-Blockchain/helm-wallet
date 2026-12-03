import { useApp } from '../../app/appContext'
import { Icon } from '../../app/icons'
import type { IconName } from '../../app/icons'
import { Button, Card, InlineNotice } from '../../app/ui'
import type { ThemePreference } from '../../app/theme'
import {
  DangerZoneSettings,
  RecoverySettings,
} from '../vault/VaultSettings'
import { NodeSettings } from './NodeSettings'

const THEME_OPTIONS: Array<{
  value: ThemePreference
  label: string
  icon: IconName
  description: string
}> = [
  {
    value: 'system',
    label: 'System',
    icon: 'monitor',
    description: 'Follow this device’s color scheme.',
  },
  {
    value: 'light',
    label: 'Light',
    icon: 'sun',
    description: 'Always use the light theme.',
  },
  {
    value: 'dark',
    label: 'Dark',
    icon: 'moon',
    description: 'Always use the dark theme.',
  },
]

function AppearanceSettings() {
  const { theme, setTheme } = useApp()

  return (
    <Card>
      <div className="flex items-center gap-2.5">
        <span className="grid size-8 place-items-center rounded-[9px] bg-surface-muted text-accent">
          <Icon name="sun" size={17} />
        </span>
        <h2 className="text-lg font-semibold tracking-[-0.01em]">Appearance</h2>
      </div>
      <p className="mt-3 text-sm text-muted">
        Choose how Helm looks on this device. The preference is stored locally
        in this browser.
      </p>
      <div
        role="group"
        aria-label="Theme"
        className="mt-4 flex flex-wrap gap-2"
      >
        {THEME_OPTIONS.map((option) => {
          const selected = theme === option.value
          return (
            <Button
              key={option.value}
              type="button"
              variant={selected ? 'primary' : 'secondary'}
              aria-pressed={selected}
              aria-label={option.label}
              title={option.description}
              onClick={() => setTheme(option.value)}
            >
              <Icon name={option.icon} size={15} />
              {option.label}
            </Button>
          )
        })}
      </div>
    </Card>
  )
}

function ConnectionDetails() {
  return (
    <section
      aria-labelledby="connection-details-heading"
      className="grid gap-5"
    >
      <div>
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-[9px] bg-surface-muted text-accent">
            <Icon name="node" size={17} />
          </span>
          <h2
            id="connection-details-heading"
            className="text-lg font-semibold tracking-[-0.01em]"
          >
            Connection details
          </h2>
        </div>
        <p className="mt-2 max-w-2xl text-sm text-muted">
          Choose a compatible node and inspect connection diagnostics. These
          settings are separate from recovery and destructive local actions.
        </p>
      </div>

      <NodeSettings />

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
          The wallet locks after fifteen minutes without user activity. Locking
          clears decrypted key references from the application.
        </InlineNotice>
      </Card>
    </section>
  )
}

export function SettingsView() {
  return (
    <div className="grid gap-6">
      <RecoverySettings />
      <AppearanceSettings />
      <ConnectionDetails />
      <DangerZoneSettings />
    </div>
  )
}
