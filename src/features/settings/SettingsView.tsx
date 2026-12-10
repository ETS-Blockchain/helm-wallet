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

function UnitSettings() {
  const { unit, setUnit } = useApp()
  const options = [
    {
      value: 'helm' as const,
      label: 'Helm',
      symbol: 'ɛ',
      description: 'Show amounts in helm with up to six decimals.',
    },
    {
      value: 'micro' as const,
      label: 'Micro-helm',
      symbol: 'µɛ',
      description: 'Show whole micro-helm. One helm is 1,000,000 µɛ.',
    },
  ]

  return (
    <Card>
      <div className="flex items-center gap-2.5">
        <span className="grid size-8 place-items-center rounded-[9px] bg-surface-muted text-ink">
          <Icon name="layers" size={17} />
        </span>
        <h2 className="text-[18px] font-semibold tracking-[-0.01em]">
          Base unit
        </h2>
      </div>
      <p className="mt-2 text-[13px] leading-5 text-muted">
        Choose how balances and payment amounts are shown and entered. Both
        units spend the same funds.
      </p>
      <div role="group" aria-label="Base unit" className="mt-4 grid gap-2">
        {options.map((option) => {
          const selected = unit === option.value
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              onClick={() => setUnit(option.value)}
              className={`flex min-h-14 items-center gap-3 rounded-[10px] border px-3 py-2.5 text-left transition-colors ${
                selected
                  ? 'border-accent bg-accent-soft/60'
                  : 'border-line hover:bg-surface-muted/60'
              }`}
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-[8px] bg-surface text-[15px] font-semibold text-ink">
                {option.symbol}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-medium text-ink">
                  {option.label}
                </span>
                <span className="mt-0.5 block text-[12px] leading-5 text-muted">
                  {option.description}
                </span>
              </span>
              {selected ? (
                <Icon name="check" size={16} className="text-accent" />
              ) : null}
            </button>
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
          className="grid min-h-11 shrink-0 place-items-center rounded-full px-1"
        >
          <span
            aria-hidden="true"
            className={`relative inline-flex h-7 w-12 items-center rounded-full border transition-colors ${
              advancedMode
                ? 'border-accent bg-accent'
                : 'border-control-line bg-surface-muted'
            }`}
          >
            <span
              className={`size-5 rounded-full bg-surface shadow-sm transition-transform ${
                advancedMode ? 'translate-x-[22px]' : 'translate-x-[3px]'
              }`}
            />
          </span>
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
          Backup, units, appearance, and local data.
        </p>
      </div>
      <RecoverySettings />
      <UnitSettings />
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
