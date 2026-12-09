import { describe, expect, it } from 'vitest'
import { validateAnalyzeBody, validateEvaluateBody } from '../validation.js'

const encodedImage = (bytes, type) =>
  Buffer.from(type === 'jpeg' ? [0xff, 0xd8, 0xff, ...bytes] : bytes).toString(
    'base64',
  )

describe('validateAnalyzeBody', () => {
  it.each([null, [], 'job', 4])('requires an object body: %j', (body) => {
    expect(() => validateAnalyzeBody(body)).toThrow(/JSON object/)
  })

  it('accepts trimmed intent, optional MIME defaults, and each supported image signature', () => {
    expect(validateAnalyzeBody({ text: ' job ' })).toMatchObject({
      text: ' job ',
      hasText: true,
      hasImage: false,
      mimeType: null,
    })
    expect(
      validateAnalyzeBody({ text: 'job', imageBase64: null }),
    ).toMatchObject({
      hasText: true,
      hasImage: false,
    })

    const png = encodedImage([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    const jpeg = encodedImage([0x01], 'jpeg')
    const webp = encodedImage([
      0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
    ])
    expect(
      validateAnalyzeBody({ imageBase64: png, mimeType: 'image/png' }).hasImage,
    ).toBe(true)
    expect(
      validateAnalyzeBody({ imageBase64: jpeg, mimeType: 'IMAGE/JPEG' })
        .mimeType,
    ).toBe('image/jpeg')
    expect(
      validateAnalyzeBody({ imageBase64: webp, mimeType: 'image/webp' })
        .hasImage,
    ).toBe(true)
    expect(validateAnalyzeBody({ imageBase64: jpeg }).mimeType).toBe(
      'image/jpeg',
    )
  })

  it.each([
    [{}, /Provide text or an image/],
    [{ text: 10 }, /Text must be a string/],
    [{ text: 'x'.repeat(4001) }, /Text too long/],
    [{ text: 'job', mimeType: 'image/jpeg' }, /requires image data/],
    [{ imageBase64: 3, mimeType: 'image/png' }, /non-empty base64 string/],
    [{ imageBase64: 'abc', mimeType: 'image/png' }, /valid base64/],
    [{ imageBase64: '!!!!', mimeType: 'image/png' }, /valid base64/],
    [
      { imageBase64: 'AAAA', mimeType: 'image/png' },
      /valid JPEG, PNG, or WebP/,
    ],
    [
      { imageBase64: 'iVBORw0KGgo=', mimeType: 3 },
      /MIME type must be a string/,
    ],
    [
      { imageBase64: 'iVBORw0KGgo=', mimeType: 'image/gif' },
      /valid JPEG, PNG, or WebP/,
    ],
    [
      { text: 'job', manualOverrides: [] },
      /Manual overrides must be an object/,
    ],
    [{ text: 'job', manualOverrides: { task: 3 } }, /task must be a string/],
    [
      { text: 'job', manualOverrides: { 'steps_mentioned.test_dead': 'true' } },
      /boolean/,
    ],
    [{ text: 'job', manualOverrides: { 'supply.phase': 2 } }, /must be 1, 3/],
    [
      { text: 'job', manualOverrides: { 'supply.wire_material': 'steel' } },
      /wire_material/,
    ],
    [
      { text: 'job', manualOverrides: { 'supply.breaker_a': ' ' } },
      /non-negative number/,
    ],
    [
      { text: 'job', manualOverrides: { 'supply.breaker_a': {} } },
      /values must be/,
    ],
  ])('rejects malformed or out-of-range input %#', (body, message) => {
    expect(() => validateAnalyzeBody(body)).toThrow(message)
  })

  it('rejects image payloads above the decoded byte limit', () => {
    const bytes = Buffer.alloc(4 * 1024 * 1024 + 1)
    bytes.set([0xff, 0xd8, 0xff])
    expect(() =>
      validateAnalyzeBody({
        imageBase64: bytes.toString('base64'),
        mimeType: 'image/jpeg',
      }),
    ).toThrow(/4 MB/)
  })
})

describe('validateEvaluateBody', () => {
  it('accepts incomplete but well-shaped extraction objects', () => {
    expect(validateEvaluateBody({ extracted: {} })).toEqual({ extracted: {} })
  })

  it.each([
    [null, /Extracted job details/],
    [{ extracted: [] }, /Extracted job details/],
    [{ extracted: { equipment: [] } }, /equipment must be an object/],
    [{ extracted: { bad: true, supply: 'bad' } }, /supply must be an object/],
    [{ extracted: { equipment: { phase: 2 } } }, /equipment.phase/],
    [{ extracted: { supply: { voltage_v: ' ' } } }, /supply.voltage_v/],
    [{ extracted: { supply: { breaker_a: {} } } }, /supply.breaker_a/],
    [{ extracted: { supply: { wire_material: 'steel' } } }, /wire_material/],
    [{ extracted: { steps_mentioned: { test_dead: 'false' } } }, /test_dead/],
    [{ extracted: { task: 3 } }, /task must be/],
    [{ extracted: { equipment: { type: 'x'.repeat(501) } } }, /500 characters/],
    [{ extracted: { unknowns: 'phase' } }, /Unknown details/],
    [{ extracted: { unknowns: Array(51).fill('missing') } }, /Unknown details/],
    [{ extracted: { unknowns: [4] } }, /Unknown details/],
    [{ extracted: { unknowns: ['x'.repeat(501)] } }, /Unknown details/],
    [{ extracted: {}, correctedFields: 'task' }, /Corrected fields/],
    [
      { extracted: {}, correctedFields: Array(15).fill('task') },
      /Corrected fields/,
    ],
  ])('rejects malformed evaluation body %#', (body, message) => {
    expect(() => validateEvaluateBody(body)).toThrow(message)
  })
})
