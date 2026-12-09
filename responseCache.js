import { createHash } from 'node:crypto'

/** Small bounded TTL cache for completed assessment responses. */
export class TTLCache {
  constructor({
    ttlMs = 10 * 60 * 1000,
    maxEntries = 100,
    now = Date.now,
  } = {}) {
    this.ttlMs = ttlMs
    this.maxEntries = maxEntries
    this.now = now
    this.entries = new Map()
  }

  get(key) {
    const entry = this.entries.get(key)
    if (!entry) return undefined
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key)
      return undefined
    }
    return entry.value
  }

  set(key, value) {
    const now = this.now()
    for (const [entryKey, entry] of this.entries) {
      if (entry.expiresAt <= now) this.entries.delete(entryKey)
    }
    this.entries.delete(key)
    this.entries.set(key, { value, expiresAt: now + this.ttlMs })
    while (this.entries.size > this.maxEntries) {
      this.entries.delete(this.entries.keys().next().value)
    }
  }
}

/** Return a SHA-256 key for every input that can change the assessment. */
export function createAnalysisCacheKey({
  text,
  imageBase64,
  mimeType,
  manualOverrides,
}) {
  const hash = createHash('sha256')
  hash.update(JSON.stringify([text, mimeType, manualOverrides]))
  hash.update('\0')
  hash.update(imageBase64 ?? '')
  return hash.digest('hex')
}
