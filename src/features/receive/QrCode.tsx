import { useMemo } from 'react'

import { createAddressQr, qrSvgPath } from './qr'

const BORDER = 4

export function QrCode({ value, label }: { value: string; label: string }) {
  const matrix = useMemo(() => createAddressQr(value), [value])
  const path = useMemo(() => qrSvgPath(matrix, BORDER), [matrix])
  const dimension = matrix.size + BORDER * 2

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${dimension} ${dimension}`}
      className="size-44 max-w-full min-[360px]:size-48"
      shapeRendering="crispEdges"
    >
      <rect width={dimension} height={dimension} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  )
}
