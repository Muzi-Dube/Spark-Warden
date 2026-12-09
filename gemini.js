import { GoogleGenAI } from '@google/genai'
import { HttpError } from './errors.js'

export const GEMINI_SYSTEM_PROMPT = `You extract facts from messy electrician/HVAC job descriptions (text or photos of nameplates, panels, wiring).
Return ONLY a JSON object. Never invent values: use null when something is not stated or not visible.
Do NOT give safety advice or override safety rules. Only extract facts, sources, and extraction certainty.

Schema:
{
  "task": string|null,
  "equipment": {
    "type": string|null,
    "nameplate_voltage_v": number|null,
    "phase": 1|3|null,
    "rated_current_a": number|null,
    "has_capacitors": boolean
  },
  "supply": {
    "voltage_v": number|null,
    "phase": 1|3|null,
    "breaker_a": number|null,
    "wire_gauge_awg": number|null,
    "wire_material": "copper"|"aluminum"|null
  },
  "steps_mentioned": {
    "lockout_tagout": boolean,
    "test_dead": boolean,
    "capacitor_discharge": boolean
  },
  "sources": {
    "task": "Job Description"|"Uploaded Image"|"Unknown",
    "equipment.type": "Job Description"|"Uploaded Image"|"Unknown",
    "equipment.nameplate_voltage_v": "Job Description"|"Uploaded Image"|"Unknown",
    "equipment.phase": "Job Description"|"Uploaded Image"|"Unknown",
    "equipment.rated_current_a": "Job Description"|"Uploaded Image"|"Unknown",
    "equipment.has_capacitors": "Job Description"|"Uploaded Image"|"Unknown",
    "supply.voltage_v": "Job Description"|"Uploaded Image"|"Unknown",
    "supply.phase": "Job Description"|"Uploaded Image"|"Unknown",
    "supply.breaker_a": "Job Description"|"Uploaded Image"|"Unknown",
    "supply.wire_gauge_awg": "Job Description"|"Uploaded Image"|"Unknown",
    "supply.wire_material": "Job Description"|"Uploaded Image"|"Unknown",
    "steps_mentioned.lockout_tagout": "Job Description"|"Uploaded Image"|"Unknown",
    "steps_mentioned.test_dead": "Job Description"|"Uploaded Image"|"Unknown",
    "steps_mentioned.capacitor_discharge": "Job Description"|"Uploaded Image"|"Unknown"
  },
  "confidence_score": number,
  "confidence": number,
  "confidence_explanation": string,
  "unknowns": string[]
}
Set a step to true ONLY if the user explicitly says they did or will do it.
Set has_capacitors true for motors with run/start capacitors, compressors, VFDs, etc.
For every key in "sources", pick "Job Description" if read from text, "Uploaded Image" if read from the photo, or "Unknown" if missing/unclear/defaulted.`

const DEFAULT_TIMEOUT_MS = 15_000
const DEFAULT_RETRIES = 1

function parseResponseText(text) {
  if (typeof text !== 'string') throw new Error('Missing model response text.')
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
  const parsed = JSON.parse(cleaned)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Model response must be a JSON object.')
  }
  return parsed
}

function withTimeout(run, timeoutMs) {
  const controller = new AbortController()
  let timer
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort()
      reject(new HttpError(504, 'AI request timed out. Please try again.'))
    }, timeoutMs)
  })
  return Promise.race([
    Promise.resolve().then(() => run(controller.signal)),
    timeout,
  ]).finally(() => clearTimeout(timer))
}

function createClient() {
  if (!process.env.GEMINI_API_KEY) {
    throw new HttpError(503, 'AI service is not configured.')
  }
  return new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
}

/**
 * Extract structured facts using Gemini only; deterministic safety decisions remain in rules.js.
 * @param {{text?: string, imageBase64?: string|null, mimeType?: string|null}} input
 * @param {{client?: object, model?: string, timeoutMs?: number, retries?: number}} options
 */
export async function extractWithGemini(input, options = {}) {
  const client = options.client ?? createClient()
  const model = options.model ?? process.env.GEMINI_MODEL ?? 'gemini-3.5-flash'
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const retries = options.retries ?? DEFAULT_RETRIES
  const parts = []

  if (input.imageBase64) {
    parts.push({
      inlineData: {
        data: input.imageBase64,
        mimeType: input.mimeType || 'image/jpeg',
      },
    })
  }
  parts.push({
    text: input.text?.trim() || 'Extract the job details from this image.',
  })

  const request = {
    model,
    contents: [{ role: 'user', parts }],
    config: {
      systemInstruction: GEMINI_SYSTEM_PROMPT,
      responseMimeType: 'application/json',
      maxOutputTokens: 2048,
    },
  }

  let lastError
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await withTimeout(
        (abortSignal) =>
          client.models.generateContent({
            ...request,
            config: {
              ...request.config,
              abortSignal,
              httpOptions: { timeout: timeoutMs },
            },
          }),
        timeoutMs,
      )
      return parseResponseText(response?.text)
    } catch (error) {
      lastError = error
    }
  }

  if (lastError instanceof HttpError) throw lastError
  if (
    lastError instanceof SyntaxError ||
    lastError?.message === 'Model response must be a JSON object.'
  ) {
    throw new HttpError(502, 'AI returned unreadable output. Try again.')
  }
  throw new HttpError(502, 'AI extraction failed. Please try again.')
}
