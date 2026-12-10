import {
  amountUnitName,
  amountUnitSymbol,
  formatAmount,
} from '../lib/helm/units'
import { memo } from 'react'

import { useAppSession } from './appContext'
import { cx } from './cx'

const SIZE_CLASS = {
  // Display sizes are sized in index.css from the viewport and the length of
  // the value, so they carry weight and tracking only.
  hero: 'font-semibold tracking-[-0.02em]',
  input: 'text-[32px] leading-[40px] font-medium tracking-[-0.02em]',
  review: 'font-semibold tracking-[-0.02em]',
  fee: 'text-[16px] leading-6 font-medium',
  body: 'text-[14px] leading-5 font-medium',
  small: 'text-[13px] leading-5',
} as const

const UNIT_CLASS = {
  hero: 'leading-7',
  input: 'text-[20px] leading-7',
  review: 'leading-7',
  fee: 'text-[14px] leading-5 -translate-y-0.5',
  body: 'text-[14px]',
  small: 'text-[13px]',
} as const

/** Character budgets per display tier; see the amount rules in index.css. */
const HERO_TIERS = [9, 13, 17, 21]
const REVIEW_TIERS = [11, 16, 21]

function tierFor(length: number, budgets: readonly number[]): number {
  const index = budgets.findIndex((budget) => length <= budget)
  return index === -1 ? budgets.length + 1 : index + 1
}

/**
 * One amount renderer for the whole app. The visible glyph follows the
 * selected base unit; screen readers hear "helm" or "micro-helm".
 */
/**
 * Memoized row primitive: amounts appear once per activity and account row, and
 * most re-renders pass identical props.
 */
const AmountBase = function Amount({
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
  // Amounts render in every list row, so subscribe only to the session slice:
  // a balance or activity version bump must not redraw every amount on screen.
  const { unit } = useAppSession()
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
  const displayLength = sign.length + text.length
  let tier: number | undefined
  if (size === 'hero') {
    tier = tierFor(displayLength, HERO_TIERS)
  } else if (size === 'review') {
    tier = tierFor(displayLength, REVIEW_TIERS)
  }
  return (
    <span
      role="img"
      aria-label={`${sign}${text} ${amountUnitName(unit)}`}
      data-tier={tier}
      className={cx(
        'amount inline-flex items-baseline gap-1.5 tabular-nums',
        `amount-${size}`,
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
          'amount-unit font-normal text-muted',
          UNIT_CLASS[size],
          unitClassName,
        )}
      >
        {amountUnitSymbol(unit)}
      </span>
    </span>
  )
}

export const Amount = memo(AmountBase)
