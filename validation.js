import { HttpError } from './errors.js'
import { EXTRACTED_FIELDS } from './fields.js'

const MAX_TEXT_LENGTH = 4000
const MAX_IMAGE_BYTES = 4 * 1024 * 1024
const NUMBER_FIELDS = [
  'equipment.nameplate_voltage_v',
  'equipment.rated_current_a',
  'supply.voltage_v',
  'supply.breaker_a',
  'supply.wire_gauge_awg',
]
const PHASE_FIELDS = ['equipment.phase', 'supply.phase']
const BOOLEAN_FIELDS = [
  'equipment.has_capacitors',
  'steps_mentioned.lockout_tagout',
  'steps_mentioned.test_dead',
  'steps_mentioned.capacitor_discharge',
]
const MATERIALS = ['copper', 'aluminum', 'aluminium', 'cu', 'al']
const IMAGE_SIGNATURES = {
  'image/jpeg': (data) =>
    data.length >= 3 &&
    data[0] === 0xff &&
    data[1] === 0xd8 &&
    data[2] === 0xff,
  'image/png': (data) =>
    data.length >= 8 &&
    data
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/webp': (data) =>
    data.length >= 12 &&
    data.toString('ascii', 0, 4) === 'RIFF' &&
    data.toString('ascii', 8, 12) === 'WEBP',
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function getPathValue(object, path) {
  return path.split('.').reduce((value, key) => value?.[key], object)
}

function validateImage(imageBase64, mimeType) {
  if (typeof imageBase64 !== 'string' || imageBase64.length === 0) {
    throw new HttpError(400, 'Image data must be a non-empty base64 string.')
  }
  if (imageBase64.length > Math.ceil(MAX_IMAGE_BYTES / 3) * 4) {
    throw new HttpError(413, 'Image must be 4 MB or smaller.')
  }
  if (imageBase64.length % 4 !== 0) {
    throw new HttpError(400, 'Image data must be valid base64.')
  }

  const data = Buffer.from(imageBase64, 'base64')
  if (data.toString('base64') !== imageBase64) {
    throw new HttpError(400, 'Image data must be valid base64.')
  }
  if (data.length === 0 || data.length > MAX_IMAGE_BYTES) {
    throw new HttpError(
      data.length > MAX_IMAGE_BYTES ? 413 : 400,
      'Image must be non-empty and 4 MB or smaller.',
    )
  }
  const signatureMatches = IMAGE_SIGNATURES[mimeType]
  if (!signatureMatches || !signatureMatches(data)) {
    throw new HttpError(400, 'Image must be a valid JPEG, PNG, or WebP file.')
  }
}

function validateManualOverrides(overrides) {
  if (overrides === undefined) return
  if (!isRecord(overrides))
    throw new HttpError(400, 'Manual overrides must be an object.')

  for (const [field, value] of Object.entries(overrides)) {
    if (!EXTRACTED_FIELDS.includes(field)) {
      throw new HttpError(400, `Unsupported manual override field: ${field}.`)
    }
    if (typeof value === 'string' && value.length > 500) {
      throw new HttpError(
        400,
        'Manual override text must be 500 characters or fewer.',
      )
    }
    if (
      value !== null &&
      typeof value !== 'string' &&
      typeof value !== 'number' &&
      typeof value !== 'boolean'
    ) {
      throw new HttpError(
        400,
        'Manual override values must be strings, numbers, booleans, or null.',
      )
    }
    if (value === null) continue

    const isTextField = field === 'task' || field === 'equipment.type'
    const isBooleanField =
      field === 'equipment.has_capacitors' ||
      field.startsWith('steps_mentioned.')
    const isPhaseField = field === 'equipment.phase' || field === 'supply.phase'
    const isMaterialField = field === 'supply.wire_material'
    if (isTextField && typeof value !== 'string') {
      throw new HttpError(400, `${field} must be a string or null.`)
    }
    if (isBooleanField && typeof value !== 'boolean') {
      throw new HttpError(400, `${field} must be a boolean or null.`)
    }
    if (isPhaseField && ![1, 3, '1', '3'].includes(value)) {
      throw new HttpError(400, `${field} must be 1, 3, or null.`)
    }
    if (isMaterialField && !MATERIALS.includes(value.trim().toLowerCase())) {
      throw new HttpError(400, `${field} must be copper, aluminum, or null.`)
    }
    if (!isTextField && !isBooleanField && !isPhaseField && !isMaterialField) {
      const number = typeof value === 'number' ? value : Number(value)
      if (
        (typeof value !== 'number' && typeof value !== 'string') ||
        !Number.isFinite(number) ||
        number < 0 ||
        (typeof value === 'string' && !value.trim())
      ) {
        throw new HttpError(
          400,
          `${field} must be a non-negative number or null.`,
        )
      }
    }
  }
}

/** Validate and normalize the public /analyze request body. */
export function validateAnalyzeBody(body) {
  if (!isRecord(body))
    throw new HttpError(400, 'Request body must be a JSON object.')

  const { text, imageBase64, mimeType, manualOverrides } = body
  if (text !== undefined && typeof text !== 'string') {
    throw new HttpError(400, 'Text must be a string.')
  }
  if (typeof text === 'string' && text.length > MAX_TEXT_LENGTH) {
    throw new HttpError(400, 'Text too long.')
  }

  const hasText = typeof text === 'string' && text.trim().length > 0
  const hasImage =
    imageBase64 !== undefined && imageBase64 !== null && imageBase64 !== ''
  if (!hasText && !hasImage)
    throw new HttpError(400, 'Provide text or an image.')

  const normalizedMimeType = mimeType === undefined ? 'image/jpeg' : mimeType
  if (hasImage) {
    if (typeof normalizedMimeType !== 'string') {
      throw new HttpError(400, 'Image MIME type must be a string.')
    }
    validateImage(imageBase64, normalizedMimeType.toLowerCase())
  } else if (mimeType !== undefined) {
    throw new HttpError(400, 'An image MIME type requires image data.')
  }

  validateManualOverrides(manualOverrides)
  return {
    text: hasText ? text : '',
    imageBase64: hasImage ? imageBase64 : null,
    mimeType: hasImage ? normalizedMimeType.toLowerCase() : null,
    manualOverrides: manualOverrides ?? null,
    hasText,
    hasImage,
  }
}

/** Validate the public /evaluate request body without changing its response contract. */
export function validateEvaluateBody(body) {
  if (!isRecord(body) || !isRecord(body.extracted)) {
    throw new HttpError(
      400,
      'Extracted job details are required for re-evaluation.',
    )
  }

  for (const section of ['equipment', 'supply', 'steps_mentioned']) {
    const value = body.extracted[section]
    if (value !== undefined && !isRecord(value)) {
      throw new HttpError(400, `Extracted ${section} must be an object.`)
    }
    for (const field of NUMBER_FIELDS) {
      const value = getPathValue(body.extracted, field)
      if (value === undefined || value === null) continue
      const number = typeof value === 'number' ? value : Number(value)
      if (
        (typeof value !== 'number' && typeof value !== 'string') ||
        (typeof value === 'string' && !value.trim()) ||
        !Number.isFinite(number) ||
        number < 0
      ) {
        throw new HttpError(
          400,
          `${field} must be a non-negative number or null.`,
        )
      }
    }
    for (const field of PHASE_FIELDS) {
      const value = getPathValue(body.extracted, field)
      if (
        value !== undefined &&
        value !== null &&
        ![1, 3, '1', '3'].includes(value)
      ) {
        throw new HttpError(400, `${field} must be 1, 3, or null.`)
      }
    }
    for (const field of BOOLEAN_FIELDS) {
      const value = getPathValue(body.extracted, field)
      if (value !== undefined && value !== null && typeof value !== 'boolean') {
        throw new HttpError(400, `${field} must be a boolean or null.`)
      }
    }
    const wireMaterial = body.extracted.supply?.wire_material
    if (
      wireMaterial !== undefined &&
      wireMaterial !== null &&
      (typeof wireMaterial !== 'string' ||
        !MATERIALS.includes(wireMaterial.trim().toLowerCase()))
    ) {
      throw new HttpError(
        400,
        'supply.wire_material must be copper, aluminum, or null.',
      )
    }
  }
  for (const field of ['task', 'equipment.type']) {
    const value =
      field === 'task' ? body.extracted.task : body.extracted.equipment?.type
    if (value !== undefined && value !== null && typeof value !== 'string') {
      throw new HttpError(400, `${field} must be a string or null.`)
    }
    if (typeof value === 'string' && value.length > 500) {
      throw new HttpError(400, `${field} must be 500 characters or fewer.`)
    }
  }
  if (
    body.extracted.unknowns !== undefined &&
    (!Array.isArray(body.extracted.unknowns) ||
      body.extracted.unknowns.length > 50 ||
      body.extracted.unknowns.some(
        (value) => typeof value !== 'string' || value.length > 500,
      ))
  ) {
    throw new HttpError(
      400,
      'Unknown details must be an array of up to 50 strings of 500 characters or fewer.',
    )
  }
  if (
    body.correctedFields !== undefined &&
    (!Array.isArray(body.correctedFields) ||
      body.correctedFields.length > EXTRACTED_FIELDS.length)
  ) {
    throw new HttpError(
      400,
      'Corrected fields must be a valid list of extracted field names.',
    )
  }

  return body
}
