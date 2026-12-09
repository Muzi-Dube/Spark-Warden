import { describe, expect, it } from 'vitest'
import { createAnalysisCacheKey, TTLCache } from '../responseCache.js'

describe('TTLCache', () => {
  it('returns values until expiry and removes expired entries', () => {
    let now = 100
    const cache = new TTLCache({ ttlMs: 50, now: () => now })
    cache.set('key', { status: 'safe' })
    expect(cache.get('key')).toEqual({ status: 'safe' })
    now = 150
    expect(cache.get('key')).toBeUndefined()
    expect(cache.entries.size).toBe(0)
  })

  it('refreshes insertion order, prunes expired entries, and bounds capacity', () => {
    let now = 0
    const cache = new TTLCache({ ttlMs: 10, maxEntries: 2, now: () => now })
    cache.set('a', 1)
    cache.set('b', 2)
    cache.set('a', 3)
    cache.set('c', 4)
    expect(cache.get('b')).toBeUndefined()
    expect(cache.get('a')).toBe(3)
    now = 10
    cache.set('d', 5)
    expect(cache.entries.has('c')).toBe(false)
    expect(cache.get('d')).toBe(5)
  })
})

describe('createAnalysisCacheKey', () => {
  it('is deterministic and changes when any assessment input changes', () => {
    const input = {
      text: 'replace motor',
      imageBase64: 'YWJj',
      mimeType: 'image/jpeg',
      manualOverrides: { task: 'motor' },
    }
    expect(createAnalysisCacheKey(input)).toBe(createAnalysisCacheKey(input))
    expect(createAnalysisCacheKey(input)).not.toBe(
      createAnalysisCacheKey({ ...input, text: 'different job' }),
    )
    expect(createAnalysisCacheKey(input)).not.toBe(
      createAnalysisCacheKey({ ...input, imageBase64: 'ZGVm' }),
    )
  })
})
