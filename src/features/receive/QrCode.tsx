import { useEffect, useState } from 'react'

import { createAddressQr, qrSvgPath, type QrMatrix } from './qr'

const BORDER = 4

interface Rendered {
  value: string
  matrix: QrMatrix
}

export function QrCode({ value, label }: { value: string; label: string }) {
  // Keyed by value so a changed address never renders the previous matrix.
  const [rendered, setRendered] = useState<Rendered | null>(null)

  useEffect(() => {
    let cancelled = false
    void createAddressQr(value).then((matrix) => {
      if (!cancelled) {
        setRendered({ value, matrix })
      }
    })
    return () => {
      cancelled = true
    }
  }, [value])

  const current = rendered !== null && rendered.value === value ? rendered.matrix : null
  const dimension = (current?.size ?? 0) + BORDER * 2
  const path = current === null ? '' : qrSvgPath(current, BORDER)

  return (
    <svg
      role="img"
      aria-label={label}
      aria-busy={current === null}
      viewBox={current === null ? undefined : `0 0 ${dimension} ${dimension}`}
      className="size-44 max-w-full min-[360px]:size-48"
      shapeRendering="crispEdges"
    >
      <rect width={dimension || 1} height={dimension || 1} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  )
}
