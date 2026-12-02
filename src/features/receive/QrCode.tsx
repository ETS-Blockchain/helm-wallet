import { useMemo } from 'react'

import { createAddressQr, qrSvgPath } from './qr'

const BORDER = 4

export function QrCode({ value, label }: { value: string; label: string }) {
  const matrix = useMemo(() => createAddressQr(value), [value])
  const path = useMemo(() => qrSvgPath(matrix, BORDER), [matrix])
  const dimension = matrix.size + BORDER * 2

  return (
    <div className="inline-grid rounded-xl bg-white p-2">
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${dimension} ${dimension}`}
        className="size-56 max-w-full"
        shapeRendering="crispEdges"
      >
        <rect width={dimension} height={dimension} fill="#ffffff" />
        <path d={path} fill="#000000" />
      </svg>
    </div>
  )
}
