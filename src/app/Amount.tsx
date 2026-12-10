import {
  amountUnitName,
  amountUnitSymbol,
  formatAmount,
} from '../lib/helm/units'
import { useApp } from './appContext'
import { cx } from './cx'

const SIZE_CLASS = {
  hero: 'text-[48px] leading-[56px] font-semibold tracking-[-0.02em] sm:text-[52px] sm:leading-[60px]',
  input: 'text-[32px] leading-[40px] font-medium tracking-[-0.02em]',
  review: 'text-[40px] leading-[48px] font-semibold tracking-[-0.02em]',
  fee: 'text-[16px] leading-6 font-medium',
  body: 'text-[14px] leading-5 font-medium',
  small: 'text-[13px] leading-5',
} as const

const UNIT_CLASS = {
  hero: 'text-[20px] leading-7',
  input: 'text-[20px] leading-7',
  review: 'text-[20px] leading-7',
  fee: 'text-[14px] leading-5 -translate-y-0.5',
  body: 'text-[14px]',
  small: 'text-[13px]',
} as const

/**
 * One amount renderer for the whole app. The visible glyph follows the
 * selected base unit; screen readers hear "helm" or "micro-helm".
 */
export function Amount({
  micro,
  size = 'body',
  className,
  unitClassName,
  tone = 'default',
  signed = false,
  sign: requestedSign,
}: {
  micro: string | bigint | null | undefined
  size?: keyof typeof SIZE_CLASS
  className?: string
  unitClassName?: string
  tone?: 'default' | 'muted' | 'warning' | 'accent'
  signed?: boolean
  sign?: 'none' | 'minus' | 'plus'
}) {
  const { unit } = useApp()
  const text = formatAmount(micro, unit)
  const sign =
    micro === null || micro === undefined || text === '—'
      ? ''
      : requestedSign === 'plus'
        ? '+'
        : requestedSign === 'minus'
          ? '−'
          : signed
            ? '−'
            : ''
  const toneClass =
    tone === 'warning'
      ? 'text-warning'
      : tone === 'accent'
        ? 'text-accent'
        : tone === 'muted'
          ? 'text-muted'
          : ''
  return (
    <span
      role="img"
      aria-label={`${sign}${text} ${amountUnitName(unit)}`}
      className={cx(
        'amount inline-flex items-baseline gap-1.5 tabular-nums',
        toneClass,
        className,
      )}
    >
      <span aria-hidden="true" className={cx('amount-value', SIZE_CLASS[size])}>
        {sign}
        {text}
      </span>
      <span
        aria-hidden="true"
        className={cx(
          'font-normal text-muted',
          UNIT_CLASS[size],
          unitClassName,
        )}
      >
        {amountUnitSymbol(unit)}
      </span>
    </span>
  )
}
