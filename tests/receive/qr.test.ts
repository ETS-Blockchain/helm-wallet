import jsQR from 'jsqr'
import { describe, expect, it } from 'vitest'

import { createAddressQr, qrSvgPath } from '../../src/features/receive/qr'

const BORDER = 4
const SCALE = 6

function rasterize(value: string): {
  data: Uint8ClampedArray
  width: number
} {
  const matrix = createAddressQr(value)
  const width = (matrix.size + BORDER * 2) * SCALE
  const data = new Uint8ClampedArray(width * width * 4).fill(255)
  for (let row = 0; row < matrix.size; row += 1) {
    for (let column = 0; column < matrix.size; column += 1) {
      if (matrix.modules[row]?.[column] !== true) {
        continue
      }
      const startX = (column + BORDER) * SCALE
      const startY = (row + BORDER) * SCALE
      for (let y = startY; y < startY + SCALE; y += 1) {
        for (let x = startX; x < startX + SCALE; x += 1) {
          const offset = (y * width + x) * 4
          data[offset] = 0
          data[offset + 1] = 0
          data[offset + 2] = 0
          data[offset + 3] = 255
        }
      }
    }
  }
  return { data, width }
}

describe('receive QR generation', () => {
  it('decodes back to the exact raw address', () => {
    const address = '01'.repeat(32)
    const { data, width } = rasterize(address)
    const decoded = jsQR(data, width, width)
    expect(decoded?.data).toBe(address)
  })

  it('does not add a prefix, checksum, or case change', () => {
    const address = 'ab12'.repeat(16)
    const { data, width } = rasterize(address)
    expect(jsQR(data, width, width)?.data).toBe(address)
  })

  it('builds a non-empty SVG path with a quiet-zone border', () => {
    const matrix = createAddressQr('cd'.repeat(32))
    const path = qrSvgPath(matrix)
    expect(matrix.size).toBeGreaterThan(0)
    expect(matrix.modules).toHaveLength(matrix.size)
    expect(path.startsWith('M4 4')).toBe(true)
  })
})
