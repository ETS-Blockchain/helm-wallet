import { formatExactTime, formatRelativeTime, useSharedNow } from './time'

/**
 * Local relative time with the exact timestamp on hover (and in the title
 * attribute for assistive technology that exposes it).
 *
 * Reads the shared clock rather than owning a timer, so N rows cost one timer.
 */
export function RelativeTime({
  value,
  now,
  className,
}: {
  value: string
  now?: number
  className?: string
}) {
  const ticking = useSharedNow()
  const reference = now ?? ticking
  return (
    <time
      dateTime={value}
      title={formatExactTime(value)}
      className={className}
    >
      {formatRelativeTime(value, reference)}
    </time>
  )
}
