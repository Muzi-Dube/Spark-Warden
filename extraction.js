import { normalizeExtractedData } from './rules.js'
import { EXTRACTED_FIELDS } from './fields.js'

const CONFIDENCE_NOTICE =
  'AI confidence reflects how clear and complete the input appears — it is never a guarantee of correctness or safety. Authoritative safety rules determine the verdict.'

function getFieldValue(object, path) {
  return path
    .split('.')
    .reduce(
      (value, key) =>
        value && value[key] !== undefined ? value[key] : undefined,
      object,
    )
}

function setFieldValue(object, path, value) {
  const parts = path.split('.')
  let cursor = object
  for (let index = 0; index < parts.length - 1; index += 1) {
    if (!cursor[parts[index]] || typeof cursor[parts[index]] !== 'object')
      cursor[parts[index]] = {}
    cursor = cursor[parts[index]]
  }
  cursor[parts.at(-1)] = value
}

function normalizeSourceLabel(rawSource, { hasText, hasImage, value }) {
  if (value === null || value === undefined) return 'Unknown'
  const text =
    typeof rawSource === 'string' ? rawSource.trim().toLowerCase() : ''
  if (
    text.includes('image') ||
    text.includes('photo') ||
    text.includes('picture')
  ) {
    return hasImage ? 'Uploaded Image' : hasText ? 'Job Description' : 'Unknown'
  }
  if (
    text.includes('description') ||
    text.includes('text') ||
    text.includes('prompt')
  ) {
    return hasText ? 'Job Description' : hasImage ? 'Uploaded Image' : 'Unknown'
  }
  if (text.includes('unknown') || value === false) return 'Unknown'
  if (hasImage && !hasText) return 'Uploaded Image'
  if (hasText && !hasImage) return 'Job Description'
  return 'Unknown'
}

function sanitizeSources(rawSources, extractedData, context) {
  return Object.fromEntries(
    EXTRACTED_FIELDS.map((field) => [
      field,
      normalizeSourceLabel(rawSources?.[field], {
        ...context,
        value: getFieldValue(extractedData, field),
      }),
    ]),
  )
}

function sanitizeConfidence(raw, normalizedData) {
  const rawScore = Number(raw?.confidence_score)
  const rawRatio = Number(raw?.confidence)
  const score =
    Number.isFinite(rawScore) && rawScore >= 1 && rawScore <= 10
      ? Math.round(rawScore)
      : Number.isFinite(rawRatio)
        ? Math.max(
            1,
            Math.min(10, Math.round(rawRatio <= 1 ? rawRatio * 10 : rawRatio)),
          )
        : 5

  normalizedData.confidence = Number((score / 10).toFixed(2))
  const missingSpecs = []
  if (
    normalizedData.supply.voltage_v === null &&
    normalizedData.equipment.nameplate_voltage_v === null
  ) {
    missingSpecs.push('voltage')
  }
  if (normalizedData.supply.breaker_a === null)
    missingSpecs.push('breaker rating')
  if (normalizedData.supply.wire_gauge_awg === null)
    missingSpecs.push('wire gauge')
  if (
    normalizedData.equipment.phase === null &&
    normalizedData.supply.phase === null
  ) {
    missingSpecs.push('phase')
  }

  const explanation =
    typeof raw?.confidence_explanation === 'string'
      ? raw.confidence_explanation.trim().slice(0, 1000)
      : ''
  const fallbackExplanation =
    normalizedData.unknowns.length > 0
      ? `Uncertain or missing details require manual on-site verification: ${normalizedData.unknowns.slice(0, 4).join(', ')}.`
      : missingSpecs.length > 0
        ? `Some key values were not clearly specified (${missingSpecs.join(', ')}). Confirm directly on the nameplate and panel before starting.`
        : 'Details appeared consistent in the input, but always verify nameplate ratings, conductor size, and zero-energy state on site.'

  return {
    score,
    scale: 10,
    explanation: explanation || fallbackExplanation,
    unknowns: normalizedData.unknowns,
    notice: CONFIDENCE_NOTICE,
  }
}

function applyManualOverrides(extractedData, sources, manualOverrides) {
  if (
    !manualOverrides ||
    typeof manualOverrides !== 'object' ||
    Array.isArray(manualOverrides)
  ) {
    return { extracted: extractedData, sources, correctedFields: [] }
  }
  const cloned = structuredClone(extractedData)
  const nextSources = { ...sources }
  const correctedFields = []

  for (const field of EXTRACTED_FIELDS) {
    if (!Object.hasOwn(manualOverrides, field)) continue
    setFieldValue(cloned, field, manualOverrides[field])
    correctedFields.push(field)
    if (!nextSources[field]) nextSources[field] = 'Unknown'
  }

  return {
    extracted: normalizeExtractedData(cloned),
    sources: nextSources,
    correctedFields,
  }
}

/** Normalize Gemini facts, sources, confidence, and user corrections before rule evaluation. */
export function prepareExtraction(
  rawData,
  { hasText, hasImage, manualOverrides },
) {
  const normalized = normalizeExtractedData(rawData)
  const confidence = sanitizeConfidence(rawData ?? {}, normalized)
  const sources = sanitizeSources(rawData?.sources, normalized, {
    hasText,
    hasImage,
  })
  const merged = applyManualOverrides(normalized, sources, manualOverrides)
  merged.extracted.confidence = normalized.confidence

  return { ...merged, confidence }
}
