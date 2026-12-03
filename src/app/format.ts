/**
 * Groups whole-unit amounts for display only. Exact decimal strings are
 * preserved end to end; this never mutates the value used for signing.
 */
export function formatUnits(value: string | bigint): string {
  const text = value.toString()
  return /^\d+$/.test(text)
    ? text.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    : text
}
