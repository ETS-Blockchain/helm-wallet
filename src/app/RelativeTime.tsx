import { formatExactTime, formatRelativeTime, useNow } from './time'

/**
 * Local relative time with the exact timestamp on hover (and in the title
 * attribute for assistive technology that exposes it).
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
  const ticking = useNow(30_000)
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
