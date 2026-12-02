import { cx } from './cx'

/**
 * A deterministic 5×5 mirrored mark derived from an address. It gives each
 * account a stable visual identity without shipping an avatar service.
 */
function cellsFor(address: string): boolean[] {
  const hex = address.replace(/[^0-9a-f]/giu, '').slice(0, 15)
  const bits = Array.from({ length: 15 }, (_, index) => {
    const nibble = Number.parseInt(hex[index % hex.length] ?? '0', 16)
    return (nibble + index) % 2 === 0
  })
  const cells: boolean[] = []
  for (let row = 0; row < 5; row += 1) {
    for (let col = 0; col < 5; col += 1) {
      const mirror = Math.min(col, 4 - col)
      cells.push(bits[row * 3 + mirror] ?? false)
    }
  }
  return cells
}

export function AddressMark({
  address,
  size = 40,
  className,
}: {
  address: string
  size?: number
  className?: string
}) {
  const cells = cellsFor(address)
  const inner = Math.round(size * 0.62)
  return (
    <span
      aria-hidden="true"
      className={cx(
        'inline-grid shrink-0 place-items-center rounded-[10px] border border-line bg-surface-muted text-accent',
        className,
      )}
      style={{ width: size, height: size }}
    >
      <svg
        width={inner}
        height={inner}
        viewBox="0 0 5 5"
        shapeRendering="crispEdges"
        fill="currentColor"
      >
        {cells.map((filled, index) =>
          filled ? (
            <rect
              key={index}
              x={index % 5}
              y={Math.floor(index / 5)}
              width="1"
              height="1"
            />
          ) : null,
        )}
      </svg>
    </span>
  )
}
