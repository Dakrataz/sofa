import { describe, expect, it } from 'vitest'
import { isNewer, tidyVersion } from '../../src/shared/versions.ts'

describe('versions', () => {
  it('compares numbers, not letters', () => {
    expect(isNewer('0.2.0', '0.1.0')).toBe(true)
    expect(isNewer('v0.10.0', '0.9.9')).toBe(true)
    expect(isNewer('1.0.0', '0.99.99')).toBe(true)
    expect(isNewer('0.1.1', '0.1.0')).toBe(true)
    for (const [a, b] of [['0.1.0', '0.1.0'], ['0.1.0', '0.2.0'], ['0.9.9', '0.10.0'], ['0.9.9', '1.0.0']] as const) {
      expect(isNewer(a, b), `${a} ${b}`).toBe(false)
    }
  })
  it('does not trust anything else', () => {
    for (const odd of ['', 'latest', '0.2', '0.2.0-beta', '99999.0.0', '<b>1.0.0</b>']) {
      expect(isNewer(odd, '0.1.0'), odd).toBe(false)
      expect(isNewer('0.1.0', odd), odd).toBe(true)
      expect(tidyVersion(odd), odd).toBe('')
    }
    expect(tidyVersion(' v0.2.0\n')).toBe('0.2.0')
    for (const odd of [null, undefined, 2, {}, ['0.2.0']]) expect(tidyVersion(odd)).toBe('')
  })
})
