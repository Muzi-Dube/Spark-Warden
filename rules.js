// Deterministic safety rules. Gemini extracts the facts; THESE rules decide the flags.
// Simplified reference data: always verify against local code (NEC/IEC) and the equipment nameplate.

// Copper conductor ampacity, 60C column (NEC 310.16 style), AWG -> amps
const COPPER_AMPACITY = {
  14: 15,
  12: 20,
  10: 30,
  8: 40,
  6: 55,
  4: 70,
  3: 85,
  2: 95,
  1: 110,
}

const f = (level, rule, message, fix, what, why) => ({
  level,
  rule,
  message,
  what: what || message,
  why: why || '',
  fix,
})

function toNullableNumber(val) {
  if (val === null || val === undefined) return null
  if (typeof val !== 'number' && typeof val !== 'string') return null
  if (typeof val === 'string' && !val.trim()) return null
  const num = Number(val)
  return Number.isFinite(num) && num >= 0 ? num : null
}

function toNullablePositiveNumber(val) {
  const number = toNullableNumber(val)
  return number !== null && number > 0 ? number : null
}

function toNullablePhase(val) {
  if (val === 1 || val === '1') return 1
  if (val === 3 || val === '3') return 3
  return null
}

function toNullableBoolean(val) {
  return val === true || val === 'true'
}

function toNullableWireMaterial(val) {
  if (typeof val !== 'string') return null
  const lower = val.trim().toLowerCase()
  if (lower === 'copper' || lower === 'cu') return 'copper'
  if (lower === 'aluminum' || lower === 'aluminium' || lower === 'al')
    return 'aluminum'
  return null
}

/** Convert untrusted extracted facts to the complete, safe rule-engine data shape. */
export function normalizeExtractedData(raw = {}) {
  const input = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  const eq =
    input.equipment && typeof input.equipment === 'object'
      ? input.equipment
      : {}
  const sup =
    input.supply && typeof input.supply === 'object' ? input.supply : {}
  const steps =
    input.steps_mentioned && typeof input.steps_mentioned === 'object'
      ? input.steps_mentioned
      : {}

  const confidenceNum = toNullableNumber(input.confidence)
  const clampedConfidence =
    confidenceNum === null ? 0.5 : Math.max(0, Math.min(1, confidenceNum))

  const unknowns = Array.isArray(input.unknowns)
    ? input.unknowns
        .filter((u) => typeof u === 'string' && u.trim())
        .slice(0, 50)
        .map((u) => u.trim().slice(0, 500))
    : []

  return {
    task:
      typeof input.task === 'string' && input.task.trim()
        ? input.task.trim().slice(0, 500)
        : null,
    equipment: {
      type:
        typeof eq.type === 'string' && eq.type.trim()
          ? eq.type.trim().slice(0, 500)
          : null,
      nameplate_voltage_v: toNullablePositiveNumber(eq.nameplate_voltage_v),
      phase: toNullablePhase(eq.phase),
      rated_current_a: toNullablePositiveNumber(eq.rated_current_a),
      has_capacitors: toNullableBoolean(eq.has_capacitors),
    },
    supply: {
      voltage_v: toNullablePositiveNumber(sup.voltage_v),
      phase: toNullablePhase(sup.phase),
      breaker_a: toNullablePositiveNumber(sup.breaker_a),
      wire_gauge_awg: toNullableNumber(sup.wire_gauge_awg),
      wire_material: toNullableWireMaterial(sup.wire_material),
    },
    steps_mentioned: {
      lockout_tagout: toNullableBoolean(steps.lockout_tagout),
      test_dead: toNullableBoolean(steps.test_dead),
      capacitor_discharge: toNullableBoolean(steps.capacitor_discharge),
    },
    confidence: clampedConfidence,
    unknowns,
  }
}

/** Apply deterministic safety rules to extracted facts; this function never calls Gemini. */
export function checkJob(d = {}) {
  const data = d && typeof d === 'object' && !Array.isArray(d) ? d : {}
  const out = []
  const eq = data.equipment ?? {}
  const sup = data.supply ?? {}
  const steps = data.steps_mentioned ?? {}
  const v = sup.voltage_v ?? eq.nameplate_voltage_v

  // 1. Low confidence from the AI
  if (typeof data.confidence === 'number' && data.confidence < 0.6) {
    out.push(
      f(
        'warning',
        'LOW_CONFIDENCE',
        'The AI was not confident reading this input.',
        'Review and manually confirm every extracted value against the nameplate and panel before starting.',
        'Incomplete or low-clarity extraction from the job description or photo.',
        'Misread voltages, breaker ratings, or conductor sizes can mask serious overload, mismatch, or shock hazards.',
      ),
    )
  }

  // 2. Very high voltage: stop
  if (v != null && v > 600) {
    out.push(
      f(
        'danger',
        'HIGH_VOLTAGE',
        `${v}V is above low-voltage work range.`,
        'Stop. Only qualified high-voltage personnel using rated HV PPE, switching plans, and hot-work boundaries may proceed.',
        `System voltage (${v}V) exceeds the 600V low-voltage threshold.`,
        'Voltages above 600V carry extreme arc-flash blast, step-potential, and fatal electrocution risks beyond standard low-voltage gear.',
      ),
    )
  }

  // 3. Supply vs nameplate voltage mismatch (+/-10%)
  if (sup.voltage_v != null && eq.nameplate_voltage_v != null) {
    const diff =
      Math.abs(sup.voltage_v - eq.nameplate_voltage_v) / eq.nameplate_voltage_v
    if (diff > 0.1) {
      out.push(
        f(
          'danger',
          'VOLTAGE_MISMATCH',
          `Supply is ${sup.voltage_v}V but equipment is rated ${eq.nameplate_voltage_v}V.`,
          'Do not energize. Verify supply voltage with a meter and match it to the equipment nameplate rating.',
          `Supply voltage (${sup.voltage_v}V) differs from equipment nameplate voltage (${eq.nameplate_voltage_v}V) by more than 10%.`,
          'Overvoltage can break down insulation, blow drives/controls, and cause arc faults or fire; undervoltage can stall motors and overheat windings.',
        ),
      )
    }
  }

  // 4. Phase mismatch
  if (sup.phase != null && eq.phase != null && sup.phase !== eq.phase) {
    out.push(
      f(
        'danger',
        'PHASE_MISMATCH',
        `Supply is ${sup.phase}-phase but equipment is ${eq.phase}-phase.`,
        'Do not connect. Confirm panel phase configuration and use a matching supply or approved equipment.',
        `Supply configuration (${sup.phase}-phase) conflicts with equipment rating (${eq.phase}-phase).`,
        'Connecting single-phase power to three-phase equipment (or vice versa) causes abnormal winding currents, failure to start, and severe equipment damage.',
      ),
    )
  }

  // 5. Breaker too large for wire (copper only)
  if (sup.breaker_a != null && sup.wire_gauge_awg != null) {
    if (sup.wire_material && sup.wire_material !== 'copper') {
      out.push(
        f(
          'warning',
          'WIRE_MATERIAL',
          'Ampacity check only covers copper conductors.',
          'Check aluminum conductor ampacity, temperature rating, and lug compatibility in NEC/IEC code tables.',
          `Conductor material is ${sup.wire_material}, which is outside this tool's copper ampacity lookup.`,
          'Aluminum conductors have lower ampacity per AWG gauge and require rated terminations to prevent loose connections and overheating fires.',
        ),
      )
    } else {
      const max = COPPER_AMPACITY[sup.wire_gauge_awg]
      if (!max) {
        out.push(
          f(
            'warning',
            'WIRE_UNKNOWN',
            `No ampacity data for ${sup.wire_gauge_awg} AWG in this tool.`,
            'Verify conductor ampacity, insulation rating (60°C/75°C/90°C), and ambient derating in code tables.',
            `Wire gauge (${sup.wire_gauge_awg} AWG) falls outside the simplified 14–1 AWG lookup table.`,
            'Without verifying conductor ampacity against the breaker trip rating, conductors can overheat undetected inside conduit or walls.',
          ),
        )
      } else if (sup.breaker_a > max) {
        out.push(
          f(
            'danger',
            'BREAKER_TOO_BIG',
            `${sup.breaker_a}A breaker on ${sup.wire_gauge_awg} AWG copper (max about ${max}A) can let the wire overheat.`,
            'Verify conductor gauge and insulation rating, then install a properly sized breaker or upgrade the wire.',
            `Overcurrent breaker (${sup.breaker_a}A) exceeds the ~${max}A safe limit for ${sup.wire_gauge_awg} AWG copper.`,
            'An oversized breaker will fail to trip before the conductor overheats, risking melted insulation, ground faults, and structural fire.',
          ),
        )
      }
    }
  }

  // 6. Load vs breaker (continuous load: 125% rule)
  if (
    eq.rated_current_a != null &&
    sup.breaker_a != null &&
    eq.rated_current_a * 1.25 > sup.breaker_a
  ) {
    const continuousA = (eq.rated_current_a * 1.25).toFixed(1)
    out.push(
      f(
        'warning',
        'BREAKER_TOO_SMALL',
        `Load ${eq.rated_current_a}A x 1.25 exceeds the ${sup.breaker_a}A breaker.`,
        'Check the nameplate Minimum Circuit Ampacity (MCA) and Maximum Overcurrent Protection (MOCP) against the breaker rating.',
        `Continuous load calculation (${eq.rated_current_a}A × 125% = ${continuousA}A) exceeds the ${sup.breaker_a}A breaker.`,
        'Running near or above 100% of breaker capacity causes thermal nuisance tripping, overheated lugs, and degraded overcurrent protection.',
      ),
    )
  }

  // 7. Lockout/tagout
  if ((v == null || v >= 50) && !steps.lockout_tagout) {
    out.push(
      f(
        'danger',
        'NO_LOTO',
        'No lockout/tagout step mentioned for a job at 50V or more.',
        'Identify all energy sources, open the disconnect/breaker, apply a personal lock and tag, and verify isolation before starting.',
        'Missing Lockout/Tagout (LOTO) isolation for a circuit at 50V or higher (or unverified voltage).',
        'Without physical locking and tagging, someone else can unexpectedly re-energize the circuit while you are touching conductors.',
      ),
    )
  }

  // 8. Test for dead
  if ((v == null || v >= 50) && !steps.test_dead) {
    out.push(
      f(
        'warning',
        'NO_TEST_DEAD',
        "No 'test before touch' step mentioned.",
        'Prove your CAT-rated meter on a known live source, test phase-to-phase and phase-to-ground for 0V, then re-prove the meter.',
        "No 'live-dead-live' voltage verification step was recorded.",
        'Breakers can be mislabeled, back-fed, or fail internally; touching an assumed-dead circuit causes electric shock and arc-flash injuries.',
      ),
    )
  }

  // 9. Capacitor discharge (HVAC motors, compressors, drives)
  if (eq.has_capacitors && !steps.capacitor_discharge) {
    out.push(
      f(
        'danger',
        'NO_CAP_DISCHARGE',
        'Equipment has capacitors and no discharge step was mentioned.',
        'Wait the manufacturer bleed time, discharge capacitors using a rated bleed resistor/tool, and confirm 0V across terminals with a meter.',
        `Equipment (${eq.type || 'motor, compressor, or drive'}) likely stores energy in capacitors with no discharge step noted.`,
        'Capacitors retain lethal DC or AC stored energy even after LOTO is applied, delivering severe shock or arc-flash burns on contact.',
      ),
    )
  }

  const status = out.some((x) => x.level === 'danger')
    ? 'danger'
    : out.some((x) => x.level === 'warning')
      ? 'warning'
      : 'safe'
  return { status, findings: out }
}

// Intelligent pre-work checklist: deterministically generated from task, extracted specs, and identified hazards.
/** Build a pre-work checklist from normalized job facts and rule findings. */
export function buildChecklist(d = {}, existingVerdict) {
  const data = d && typeof d === 'object' && !Array.isArray(d) ? d : {}
  const eq = data.equipment ?? {}
  const sup = data.supply ?? {}
  const verdict = existingVerdict ?? checkJob(data)
  const findings = Array.isArray(verdict?.findings) ? verdict.findings : []
  const findingsByRule = new Map(findings.map((item) => [item.rule, item]))
  const items = []
  const seenIds = new Set()

  const addItem = (id, text, category, critical = false) => {
    if (seenIds.has(id)) return
    seenIds.add(id)
    items.push({ id, text, category, critical })
  }

  // Hazard remediation items first so critical stops are front and center
  if (findingsByRule.has('HIGH_VOLTAGE')) {
    addItem(
      'hazard-hv',
      `STOP: Confirm >600V qualification, arc-flash boundary, and HV-rated PPE for ${sup.voltage_v ?? eq.nameplate_voltage_v}V work`,
      'Hazard Fix',
      true,
    )
  }
  if (findingsByRule.has('VOLTAGE_MISMATCH')) {
    addItem(
      'hazard-voltage-mismatch',
      `Resolve voltage mismatch (${sup.voltage_v}V supply vs ${eq.nameplate_voltage_v}V nameplate) before energizing`,
      'Hazard Fix',
      true,
    )
  }
  if (findingsByRule.has('PHASE_MISMATCH')) {
    addItem(
      'hazard-phase-mismatch',
      `Resolve phase mismatch (${sup.phase}-phase supply vs ${eq.phase}-phase equipment) before connecting`,
      'Hazard Fix',
      true,
    )
  }
  if (findingsByRule.has('BREAKER_TOO_BIG')) {
    addItem(
      'hazard-breaker-big',
      `Verify ${sup.wire_gauge_awg} AWG wire rating and downsize ${sup.breaker_a}A breaker (or upgrade conductor)`,
      'Hazard Fix',
      true,
    )
  }
  if (findingsByRule.has('BREAKER_TOO_SMALL')) {
    addItem(
      'hazard-breaker-small',
      `Confirm nameplate MCA/MOCP against ${sup.breaker_a}A breaker for ${eq.rated_current_a}A continuous load`,
      'Hazard Fix',
      false,
    )
  }
  if (
    findingsByRule.has('WIRE_MATERIAL') ||
    findingsByRule.has('WIRE_UNKNOWN')
  ) {
    addItem(
      'hazard-wire-table',
      `Verify ampacity in NEC/IEC tables for ${sup.wire_gauge_awg ? `${sup.wire_gauge_awg} AWG ` : ''}${sup.wire_material || 'conductor'}`,
      'Hazard Fix',
      false,
    )
  }
  if (
    findingsByRule.has('LOW_CONFIDENCE') ||
    (Array.isArray(data.unknowns) && data.unknowns.length > 0)
  ) {
    const unknownSample = (data.unknowns || []).slice(0, 3).join(', ')
    addItem(
      'hazard-confirm-unknowns',
      unknownSample
        ? `Manually verify unclear/missing specs on site: ${unknownSample}`
        : 'Manually confirm all extracted voltage, phase, breaker, and wire specs on site',
      'Verification',
      false,
    )
  }

  // Equipment & supply specification checks
  const eqParts = [
    eq.nameplate_voltage_v ? `${eq.nameplate_voltage_v}V` : null,
    eq.phase ? `${eq.phase}-phase` : null,
    eq.rated_current_a ? `${eq.rated_current_a}A` : null,
  ].filter(Boolean)

  addItem(
    'spec-nameplate',
    eq.type || eqParts.length > 0
      ? `Inspect ${eq.type || 'equipment'} nameplate${eqParts.length ? ` (${eqParts.join(', ')})` : ''} and identify all supply sources`
      : 'Identify all supply sources and inspect the equipment nameplate',
    'Equipment Spec',
    false,
  )

  const supParts = [
    sup.voltage_v ? `${sup.voltage_v}V` : null,
    sup.phase ? `${sup.phase}-phase` : null,
    sup.breaker_a ? `${sup.breaker_a}A breaker` : null,
    sup.wire_gauge_awg != null ? `${sup.wire_gauge_awg} AWG` : null,
    sup.wire_material || null,
  ].filter(Boolean)

  if (supParts.length > 0) {
    addItem(
      'spec-supply',
      `Verify supply circuit specs (${supParts.join(', ')}) and inspect insulation/terminations`,
      'Supply Spec',
      false,
    )
  }

  // Core isolation & zero-energy verification
  addItem(
    'core-loto',
    'Isolate all upstream disconnects, apply personal Lockout/Tagout (LOTO) lock & tag, and try-start to verify isolation',
    'Core Safety',
    findingsByRule.has('NO_LOTO'),
  )

  addItem(
    'core-test-dead',
    'Perform Live-Dead-Live test with a CAT-rated voltmeter (prove on live source, test 0V phase-to-phase & phase-to-ground, re-prove)',
    'Core Safety',
    findingsByRule.has('NO_TEST_DEAD'),
  )

  if (eq.has_capacitors) {
    addItem(
      'spec-capacitors',
      `Wait manufacturer bleed time, discharge ${eq.type || 'equipment'} capacitors with a rated bleed tool, and confirm 0V`,
      'Hazard Fix',
      findingsByRule.has('NO_CAP_DISCHARGE'),
    )
  }

  if (eq.phase === 3 || sup.phase === 3) {
    addItem(
      'spec-three-phase',
      'Verify all three phases are de-energized before touch and check phase rotation/sequence prior to restart',
      'Equipment Spec',
      false,
    )
  }

  const ppeSpec =
    (sup.voltage_v ?? eq.nameplate_voltage_v) > 250
      ? 'Wear voltage-rated insulated gloves, arc-rated face/eye protection, and FR clothing'
      : 'Wear task-appropriate PPE (insulated gloves, safety glasses, non-conductive footwear)'

  addItem('core-ppe', ppeSpec, 'Core Safety', false)

  addItem(
    'task-execute',
    `Perform task safely: ${data.task || 'described electrical/HVAC work'}`,
    'Job Scope',
    false,
  )

  addItem(
    'core-restore',
    'Inspect wiring torque/clearances, remove tools, close panels/covers, then remove LOTO and re-energize',
    'Core Safety',
    false,
  )

  return items
}
