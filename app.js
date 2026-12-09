import compression from 'compression'
import express from 'express'
import rateLimit from 'express-rate-limit'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import { buildChecklist, checkJob, normalizeExtractedData } from './rules.js'
import { prepareExtraction } from './extraction.js'
import { extractWithGemini } from './gemini.js'
import { errorHandler, HttpError } from './errors.js'
import { createAnalysisCacheKey, TTLCache } from './responseCache.js'
import { validateAnalyzeBody, validateEvaluateBody } from './validation.js'
import { EXTRACTED_FIELDS } from './fields.js'

const appDirectory = dirname(fileURLToPath(import.meta.url))
const publicDirectory = resolve(appDirectory, 'public')
const DISCLAIMER =
  'Advisory only. Verify with local code, the equipment manual and a qualified supervisor.'
const CONFIDENCE_NOTICE =
  'AI confidence reflects how clear and complete the input appears — it is never a guarantee of correctness or safety. Authoritative safety rules determine the verdict.'

function buildAssessment(extracted, sources, correctedFields, confidence) {
  const verdict = checkJob(extracted)
  return {
    extracted,
    sources,
    correctedFields,
    confidence,
    status: verdict.status,
    findings: verdict.findings,
    checklist: buildChecklist(extracted, verdict),
    disclaimer: DISCLAIMER,
  }
}

function sanitizeSources(sources) {
  const safeSources = {}
  for (const field of EXTRACTED_FIELDS) {
    const value = sources?.[field]
    safeSources[field] =
      value === 'Job Description' ||
      value === 'Uploaded Image' ||
      value === 'Unknown'
        ? value
        : 'Unknown'
  }
  return safeSources
}

function sanitizeEvaluateConfidence(confidence, normalized) {
  if (
    !confidence ||
    typeof confidence !== 'object' ||
    Array.isArray(confidence)
  ) {
    const score = Math.max(
      1,
      Math.min(10, Math.round(normalized.confidence * 10) || 5),
    )
    return {
      score,
      scale: 10,
      explanation: 'Confidence details from the initial extraction.',
      unknowns: normalized.unknowns,
      notice: CONFIDENCE_NOTICE,
    }
  }

  const numericScore = Number(confidence.score)
  const score = Number.isFinite(numericScore)
    ? Math.max(1, Math.min(10, Math.round(numericScore)))
    : Math.max(1, Math.min(10, Math.round(normalized.confidence * 10) || 5))
  const explanation =
    typeof confidence.explanation === 'string' && confidence.explanation.trim()
      ? confidence.explanation.trim().slice(0, 1000)
      : 'Confidence details from the initial extraction.'

  return {
    score,
    scale: 10,
    explanation,
    unknowns: normalized.unknowns,
    notice: CONFIDENCE_NOTICE,
  }
}

/** Create an Express app; injecting an extractor and cache keeps endpoint tests offline. */
export function createApp({
  extractor = extractWithGemini,
  cache = new TTLCache(),
  rateLimitOptions = {},
} = {}) {
  const app = express()
  app.use(compression())
  app.use(express.json({ limit: '6mb' }))
  app.use(
    express.static(publicDirectory, {
      maxAge: '1d',
      setHeaders(response, path) {
        if (path.endsWith('index.html')) {
          response.setHeader('Cache-Control', 'no-cache')
        } else {
          response.setHeader(
            'Cache-Control',
            'public, max-age=31536000, immutable',
          )
        }
      },
    }),
  )
  app.use(
    '/analyze',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 30,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      message: {
        error: 'Too many assessment requests. Please try again later.',
      },
      ...rateLimitOptions,
    }),
  )

  app.post('/analyze', async (req, res) => {
    const input = validateAnalyzeBody(req.body)
    const cacheKey = createAnalysisCacheKey(input)
    const cached = cache.get(cacheKey)
    if (cached) return res.json(cached)

    const rawData = await extractor({
      text: input.text,
      imageBase64: input.imageBase64,
      mimeType: input.mimeType,
    })
    const prepared = prepareExtraction(rawData, {
      hasText: input.hasText,
      hasImage: input.hasImage,
      manualOverrides: input.manualOverrides,
    })
    const assessment = buildAssessment(
      prepared.extracted,
      prepared.sources,
      prepared.correctedFields,
      prepared.confidence,
    )
    cache.set(cacheKey, assessment)
    return res.json(assessment)
  })

  app.post('/evaluate', (req, res) => {
    const body = validateEvaluateBody(req.body)
    const normalized = normalizeExtractedData(body.extracted)
    const sources = sanitizeSources(body.sources)
    const correctedFields = Array.isArray(body.correctedFields)
      ? body.correctedFields.filter(
          (field) => typeof field === 'string' && Object.hasOwn(sources, field),
        )
      : []
    const confidence = sanitizeEvaluateConfidence(body.confidence, normalized)
    normalized.confidence = Number((confidence.score / 10).toFixed(2))
    return res.json(
      buildAssessment(normalized, sources, correctedFields, confidence),
    )
  })

  app.use((req, _res, next) => {
    next(new HttpError(404, 'Not found.'))
  })
  app.use(errorHandler)
  return app
}
