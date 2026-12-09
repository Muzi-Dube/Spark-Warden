import { beforeEach, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import { createApp } from '../app.js'
import { HttpError } from '../errors.js'
import { TTLCache } from '../responseCache.js'

const validPngBase64 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]).toString('base64')

const validExtraction = {
  task: 'Replace compressor',
  equipment: {
    type: 'compressor',
    nameplate_voltage_v: 240,
    phase: 1,
    rated_current_a: 15,
    has_capacitors: true,
  },
  supply: {
    voltage_v: 240,
    phase: 1,
    breaker_a: 20,
    wire_gauge_awg: 12,
    wire_material: 'copper',
  },
  steps_mentioned: {
    lockout_tagout: true,
    test_dead: true,
    capacitor_discharge: false,
  },
  confidence: 0.9,
  confidence_score: 9,
  sources: { 'equipment.type': 'Job Description' },
  unknowns: [],
}

function makeApp(
  extractor = vi.fn().mockResolvedValue(validExtraction),
  options = {},
) {
  return {
    app: createApp({
      extractor,
      cache: new TTLCache(),
      rateLimitOptions: { limit: 100, ...options.rateLimitOptions },
    }),
    extractor,
  }
}

describe('POST /analyze', () => {
  let app
  let extractor

  beforeEach(() => {
    ;({ app, extractor } = makeApp())
  })

  it('runs extraction through deterministic rules and returns the established response shape', async () => {
    const response = await request(app)
      .post('/analyze')
      .send({ text: 'Replace compressor' })
    expect(response.status).toBe(200)
    expect(response.body).toEqual(
      expect.objectContaining({
        extracted: expect.objectContaining({ task: 'Replace compressor' }),
        sources: expect.objectContaining({
          'equipment.type': 'Job Description',
        }),
        correctedFields: [],
        confidence: expect.objectContaining({ score: 9, scale: 10 }),
        status: 'danger',
        findings: expect.arrayContaining([
          expect.objectContaining({ rule: 'NO_CAP_DISCHARGE' }),
        ]),
        checklist: expect.any(Array),
        disclaimer: expect.any(String),
      }),
    )
    expect(extractor).toHaveBeenCalledWith({
      text: 'Replace compressor',
      imageBase64: null,
      mimeType: null,
    })
  })

  it('accepts an image-only job and passes validated data to the extractor', async () => {
    const response = await request(app)
      .post('/analyze')
      .send({ imageBase64: validPngBase64, mimeType: 'image/png' })
    expect(response.status).toBe(200)
    expect(extractor).toHaveBeenCalledWith({
      text: '',
      imageBase64: validPngBase64,
      mimeType: 'image/png',
    })
  })

  it.each([
    [{}, 400],
    [{ text: 10 }, 400],
    [{ text: 'x'.repeat(4001) }, 400],
    [{ imageBase64: 'not-base64', mimeType: 'image/png' }, 400],
    [{ imageBase64: validPngBase64, mimeType: 'image/gif' }, 400],
    [{ imageBase64: validPngBase64, mimeType: 'image/jpeg' }, 400],
    [{ text: 'job', manualOverrides: { unknown_field: 'value' } }, 400],
    [{ text: 'job', manualOverrides: { task: 'x'.repeat(501) } }, 400],
  ])('rejects invalid input %j with HTTP %i', async (body, status) => {
    const response = await request(app).post('/analyze').send(body)
    expect(response.status).toBe(status)
    expect(response.body).toHaveProperty('error')
    expect(extractor).not.toHaveBeenCalled()
  })

  it('rejects oversized image data with 413 and malformed JSON with 400', async () => {
    const response = await request(app)
      .post('/analyze')
      .send({
        imageBase64: Buffer.alloc(4 * 1024 * 1024 + 1).toString('base64'),
        mimeType: 'image/png',
      })
    expect(response.status).toBe(413)
    const malformed = await request(app)
      .post('/analyze')
      .set('Content-Type', 'application/json')
      .send('{"text":')
    expect(malformed.status).toBe(400)
    expect(malformed.body.error).toContain('valid JSON')
  })

  it('applies manual overrides before the rule verdict', async () => {
    const response = await request(app)
      .post('/analyze')
      .send({
        text: 'Replace compressor',
        manualOverrides: { 'supply.breaker_a': 10 },
      })
    expect(response.status).toBe(200)
    expect(response.body.correctedFields).toEqual(['supply.breaker_a'])
    expect(response.body.findings.map(({ rule }) => rule)).toContain(
      'BREAKER_TOO_SMALL',
    )
  })

  it('caches identical assessment requests but not distinct descriptions', async () => {
    const first = await request(app).post('/analyze').send({ text: 'same job' })
    const second = await request(app)
      .post('/analyze')
      .send({ text: 'same job' })
    await request(app).post('/analyze').send({ text: 'different job' })
    expect(first.body).toEqual(second.body)
    expect(extractor).toHaveBeenCalledTimes(2)
  })

  it('returns a stable error response when extraction fails', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    ;({ app } = makeApp(
      vi.fn().mockRejectedValue(new HttpError(502, 'AI extraction failed.')),
    ))
    const response = await request(app).post('/analyze').send({ text: 'job' })
    expect(response.status).toBe(502)
    expect(response.body).toEqual({ error: 'AI extraction failed.' })
    errorLog.mockRestore()
  })
})

describe('POST /evaluate', () => {
  it('re-evaluates corrected details without calling Gemini', async () => {
    const { app, extractor } = makeApp()
    const response = await request(app)
      .post('/evaluate')
      .send({
        extracted: {
          equipment: { nameplate_voltage_v: 240, phase: 1 },
          supply: { voltage_v: 480, phase: 3 },
          steps_mentioned: {},
        },
        sources: { 'equipment.type': 'tampered' },
        confidence: { score: 0, explanation: 'verified' },
        correctedFields: ['supply.voltage_v', 'invalid'],
      })
    expect(response.status).toBe(200)
    expect(response.body.status).toBe('danger')
    expect(response.body.findings.map(({ rule }) => rule)).toContain(
      'VOLTAGE_MISMATCH',
    )
    expect(response.body.sources['equipment.type']).toBe('Unknown')
    expect(response.body.correctedFields).toEqual(['supply.voltage_v'])
    expect(response.body.confidence.score).toBe(1)
    expect(extractor).not.toHaveBeenCalled()
  })

  it.each([
    [{}, 400],
    [{ extracted: [] }, 400],
    [{ extracted: { supply: 'bad' } }, 400],
    [{ extracted: { task: 3 } }, 400],
    [{ extracted: { task: 'x'.repeat(501) } }, 400],
  ])('rejects invalid evaluation input %j', async (body, status) => {
    const { app } = makeApp()
    const response = await request(app).post('/evaluate').send(body)
    expect(response.status).toBe(status)
    expect(response.body).toHaveProperty('error')
  })
})

describe('HTTP middleware', () => {
  it('serves static HTML with revalidation headers and applies the assessment rate limit', async () => {
    const app = createApp({
      extractor: vi.fn().mockResolvedValue(validExtraction),
      rateLimitOptions: { limit: 1, windowMs: 60_000 },
    })
    const page = await request(app).get('/')
    expect(page.status).toBe(200)
    expect(page.headers['cache-control']).toContain('no-cache')

    await request(app).post('/analyze').send({ text: 'first' }).expect(200)
    const limited = await request(app).post('/analyze').send({ text: 'second' })
    expect(limited.status).toBe(429)
    expect(limited.body.error).toContain('Too many')
  })

  it('returns JSON for unknown routes and extractor errors without status codes', async () => {
    const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { app } = makeApp(
      vi.fn().mockRejectedValue(new Error('private detail')),
    )
    expect((await request(app).get('/missing')).body).toEqual({
      error: 'Not found.',
    })
    const response = await request(app).post('/analyze').send({ text: 'job' })
    expect(response.status).toBe(500)
    expect(response.body).toEqual({ error: 'Something went wrong.' })
    errorLog.mockRestore()
  })
})
