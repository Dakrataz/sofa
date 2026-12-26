/** Versions of Sofa, such as "0.2.0" or "v0.2.0". */

function numbers(version: string): number[] | null {
  const parts = /^v?(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/.exec(version.trim())
  return parts && parts.slice(1).map(Number)
}

/** "0.2.0", or an empty text for anything that is no version */
export const tidyVersion = (value: unknown): string => (typeof value === 'string' && numbers(value)?.join('.')) || ''

/** Is `a` newer than `b`? Something that is no version is never newer, and older than every real one. */
export function isNewer(a: string, b: string): boolean {
  const [x, y] = [numbers(a), numbers(b)]
  if (!x || !y) return x !== null
  const at = x.findIndex((n, i) => n !== y[i])
  return at >= 0 && (x[at] ?? 0) > (y[at] ?? 0)
}
