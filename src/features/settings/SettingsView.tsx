import { useApp } from '../../app/appContext'
import { Icon } from '../../app/icons'
import type { IconName } from '../../app/icons'
import { Button, Card } from '../../app/ui'
import type { ThemePreference } from '../../app/theme'
import {
  DangerZoneSettings,
  RecoverySettings,
} from '../vault/VaultSettings'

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
        <span className="grid size-8 place-items-center rounded-[9px] bg-surface-muted text-ink">
          <Icon name="sun" size={17} />
        </span>
        <h2 className="text-[18px] font-semibold tracking-[-0.01em]">
          Appearance
        </h2>
      </div>
      <p className="mt-2 text-[13px] leading-5 text-muted">
        Choose how Helm looks on this device.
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

function AdvancedSettings() {
  const { advancedMode, setAdvancedMode } = useApp()

  return (
    <Card>
      <div className="flex items-center gap-2.5">
        <span className="grid size-8 place-items-center rounded-[9px] bg-surface-muted text-ink">
          <Icon name="node" size={17} />
        </span>
        <h2 className="text-[18px] font-semibold tracking-[-0.01em]">
          Advanced mode
        </h2>
      </div>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-[13px] leading-5 text-muted">
            Show operator tools and diagnostics, and add a Node tab to the main
            navigation. Off by default.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={advancedMode}
          aria-label="Advanced mode"
          onClick={() => setAdvancedMode(!advancedMode)}
          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
            advancedMode
              ? 'border-accent bg-accent'
              : 'border-control-line bg-surface-muted'
          }`}
        >
          <span
            aria-hidden="true"
            className={`size-5 rounded-full bg-surface shadow-sm transition-transform ${
              advancedMode ? 'translate-x-[22px]' : 'translate-x-[3px]'
            }`}
          />
        </button>
      </div>
      {advancedMode ? (
        <a
          href="#/node"
          className="mt-3 inline-flex min-h-11 items-center gap-2 text-[13px] font-medium text-accent"
        >
          Open Node
          <Icon name="chevron-right" size={14} />
        </a>
      ) : null}
    </Card>
  )
}

export function SettingsView() {
  return (
    <div className="grid gap-5">
      <div>
        <h2 className="text-[24px] font-semibold tracking-[-0.02em]">Settings</h2>
        <p className="mt-1 text-[13px] leading-5 text-muted">
          Backup, appearance, and local data.
        </p>
      </div>
      <RecoverySettings />
      <AppearanceSettings />
      <AdvancedSettings />
      <DangerZoneSettings />
      <p className="px-1 pb-2 text-[12px] leading-5 text-muted">
        Helm Wallet is non-custodial. Activity stays in this browser. No
        analytics, telemetry, or third-party assets.
      </p>
    </div>
  )
}
