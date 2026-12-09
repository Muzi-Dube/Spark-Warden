import { afterEach, describe, expect, it, vi } from 'vitest'
import { extractWithGemini, GEMINI_SYSTEM_PROMPT } from '../gemini.js'

const extracted = { task: 'Replace motor', equipment: {} }

function mockClient(responseOrError) {
  return {
    models: {
      generateContent: vi
        .fn()
        .mockImplementation(() =>
          responseOrError instanceof Error
            ? Promise.reject(responseOrError)
            : Promise.resolve(responseOrError),
        ),
    },
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('extractWithGemini', () => {
  it('builds a text request with the extraction-only system prompt and parses JSON', async () => {
    const client = mockClient({ text: JSON.stringify(extracted) })
    await expect(
      extractWithGemini({ text: 'Replace motor' }, { client }),
    ).resolves.toEqual(extracted)
    const request = client.models.generateContent.mock.calls[0][0]
    expect(request.model).toBe('gemini-3.5-flash')
    expect(request.contents[0].parts).toEqual([{ text: 'Replace motor' }])
    expect(request.config).toMatchObject({
      systemInstruction: GEMINI_SYSTEM_PROMPT,
      responseMimeType: 'application/json',
      maxOutputTokens: 2048,
      httpOptions: { timeout: 15_000 },
    })
    expect(request.config.abortSignal).toBeInstanceOf(AbortSignal)
    expect(GEMINI_SYSTEM_PROMPT).not.toContain('determine the verdict')
  })

  it('includes image content and uses the image-only prompt when text is absent', async () => {
    const client = mockClient({ text: JSON.stringify(extracted) })
    await extractWithGemini(
      { imageBase64: 'aGVsbG8=', mimeType: 'image/png', text: '' },
      { client },
    )
    expect(
      client.models.generateContent.mock.calls[0][0].contents[0].parts,
    ).toEqual([
      { inlineData: { data: 'aGVsbG8=', mimeType: 'image/png' } },
      { text: 'Extract the job details from this image.' },
    ])
  })

  it('accepts fenced JSON and retries a malformed response before succeeding', async () => {
    const client = {
      models: {
        generateContent: vi
          .fn()
          .mockResolvedValueOnce({ text: 'not json' })
          .mockResolvedValueOnce({
            text: `\`\`\`json\n${JSON.stringify(extracted)}\n\`\`\``,
          }),
      },
    }
    await expect(
      extractWithGemini({ text: 'job' }, { client, retries: 1 }),
    ).resolves.toEqual(extracted)
    expect(client.models.generateContent).toHaveBeenCalledTimes(2)
  })

  it('returns an explicit 502 after retrying malformed or non-object JSON', async () => {
    const client = mockClient({ text: '[]' })
    await expect(
      extractWithGemini({ text: 'job' }, { client }),
    ).rejects.toMatchObject({
      status: 502,
      message: 'AI returned unreadable output. Try again.',
    })
    expect(client.models.generateContent).toHaveBeenCalledTimes(2)
  })

  it('retries API failures and surfaces a stable error after the last attempt', async () => {
    const client = mockClient(new Error('provider internals'))
    await expect(
      extractWithGemini({ text: 'job' }, { client, retries: 2 }),
    ).rejects.toMatchObject({
      status: 502,
      message: 'AI extraction failed. Please try again.',
    })
    expect(client.models.generateContent).toHaveBeenCalledTimes(3)
  })

  it('times out without waiting for an unresolved Gemini request', async () => {
    vi.useFakeTimers()
    const client = {
      models: { generateContent: vi.fn(() => new Promise(() => {})) },
    }
    const promise = extractWithGemini(
      { text: 'job' },
      { client, retries: 0, timeoutMs: 20 },
    )
    await Promise.resolve()
    const request = client.models.generateContent.mock.calls[0][0]
    const assertion = expect(promise).rejects.toMatchObject({ status: 504 })
    await vi.advanceTimersByTimeAsync(20)
    await assertion
    expect(request.config.abortSignal.aborted).toBe(true)
  })

  it('fails clearly when no API key is configured', async () => {
    const previousKey = process.env.GEMINI_API_KEY
    delete process.env.GEMINI_API_KEY
    try {
      await expect(extractWithGemini({ text: 'job' })).rejects.toMatchObject({
        status: 503,
        message: 'AI service is not configured.',
      })
    } finally {
      if (previousKey !== undefined) process.env.GEMINI_API_KEY = previousKey
    }
  })
})
