import { describe, expect, it } from 'vitest'
import { buildChecklist, checkJob, normalizeExtractedData } from '../rules.js'

const safeJob = {
  confidence: 0.9,
  equipment: { nameplate_voltage_v: 240, phase: 1, rated_current_a: 10 },
  supply: {
    voltage_v: 240,
    phase: 1,
    breaker_a: 20,
    wire_gauge_awg: 12,
    wire_material: 'copper',
  },
  steps_mentioned: { lockout_tagout: true, test_dead: true },
}

const rulesFor = (job) => checkJob(job).findings.map(({ rule }) => rule)

describe('normalizeExtractedData', () => {
  it('normalizes valid values, aliases, and trims text', () => {
    expect(
      normalizeExtractedData({
        task: '  replace motor  ',
        equipment: {
          type: '  compressor ',
          nameplate_voltage_v: '240',
          phase: '3',
          rated_current_a: 12.5,
          has_capacitors: true,
        },
        supply: {
          voltage_v: '208',
          phase: 1,
          breaker_a: '30',
          wire_gauge_awg: '10',
          wire_material: ' AL ',
        },
        steps_mentioned: {
          lockout_tagout: true,
          test_dead: 'true',
          capacitor_discharge: 'false',
        },
        confidence: 1.5,
        unknowns: [' missing voltage ', '', 2],
      }),
    ).toEqual({
      task: 'replace motor',
      equipment: {
        type: 'compressor',
        nameplate_voltage_v: 240,
        phase: 3,
        rated_current_a: 12.5,
        has_capacitors: true,
      },
      supply: {
        voltage_v: 208,
        phase: 1,
        breaker_a: 30,
        wire_gauge_awg: 10,
        wire_material: 'aluminum',
      },
      steps_mentioned: {
        lockout_tagout: true,
        test_dead: true,
        capacitor_discharge: false,
      },
      confidence: 1,
      unknowns: ['missing voltage'],
    })
  })

  it('normalizes absent and malformed objects and clamps confidence', () => {
    expect(normalizeExtractedData(null)).toEqual({
      task: null,
      equipment: {
        type: null,
        nameplate_voltage_v: null,
        phase: null,
        rated_current_a: null,
        has_capacitors: false,
      },
      supply: {
        voltage_v: null,
        phase: null,
        breaker_a: null,
        wire_gauge_awg: null,
        wire_material: null,
      },
      steps_mentioned: {
        lockout_tagout: false,
        test_dead: false,
        capacitor_discharge: false,
      },
      confidence: 0.5,
      unknowns: [],
    })
    expect(
      normalizeExtractedData({
        equipment: [],
        supply: 'bad',
        steps_mentioned: null,
        confidence: 0,
        unknowns: 'not-an-array',
      }).confidence,
    ).toBe(0)
  })

  it('rejects malformed, negative, non-finite, and unsafe truthy values', () => {
    const result = normalizeExtractedData({
      equipment: {
        nameplate_voltage_v: -120,
        phase: 2,
        rated_current_a: true,
        has_capacitors: 'false',
      },
      supply: {
        voltage_v: ' ',
        phase: '3.0',
        breaker_a: 'Infinity',
        wire_gauge_awg: {},
        wire_material: 'steel',
      },
      steps_mentioned: {
        lockout_tagout: 'false',
        test_dead: 1,
        capacitor_discharge: 'true',
      },
      confidence: 'not-a-number',
    })
    expect(result.equipment).toEqual({
      type: null,
      nameplate_voltage_v: null,
      phase: null,
      rated_current_a: null,
      has_capacitors: false,
    })
    expect(result.supply).toEqual({
      voltage_v: null,
      phase: null,
      breaker_a: null,
      wire_gauge_awg: null,
      wire_material: null,
    })
    expect(result.steps_mentioned).toEqual({
      lockout_tagout: false,
      test_dead: false,
      capacitor_discharge: true,
    })
    expect(result.confidence).toBe(0.5)
  })

  it.each([
    ['copper', 'copper'],
    ['cu', 'copper'],
    ['Aluminium', 'aluminum'],
    ['al', 'aluminum'],
    [null, null],
    [2, null],
  ])('normalizes wire material %s', (raw, expected) => {
    expect(
      normalizeExtractedData({ supply: { wire_material: raw } }).supply
        .wire_material,
    ).toBe(expected)
  })
})

describe('checkJob', () => {
  it('returns no findings for a compliant, complete job', () => {
    expect(checkJob(safeJob)).toEqual({ status: 'safe', findings: [] })
  })

  it('applies the low-confidence threshold inclusively', () => {
    expect(rulesFor({ ...safeJob, confidence: 0.59 })).toContain(
      'LOW_CONFIDENCE',
    )
    expect(rulesFor({ ...safeJob, confidence: 0.6 })).not.toContain(
      'LOW_CONFIDENCE',
    )
    expect(rulesFor({ ...safeJob, confidence: '0.1' })).not.toContain(
      'LOW_CONFIDENCE',
    )
  })

  it('flags high voltage only above 600V using supply or nameplate voltage', () => {
    expect(
      rulesFor({ ...safeJob, supply: { ...safeJob.supply, voltage_v: 600 } }),
    ).not.toContain('HIGH_VOLTAGE')
    expect(
      rulesFor({ ...safeJob, supply: { ...safeJob.supply, voltage_v: 600.1 } }),
    ).toContain('HIGH_VOLTAGE')
    expect(
      rulesFor({
        ...safeJob,
        supply: { ...safeJob.supply, voltage_v: null },
        equipment: { ...safeJob.equipment, nameplate_voltage_v: 601 },
      }),
    ).toContain('HIGH_VOLTAGE')
  })

  it('flags voltage mismatch only when the absolute difference is greater than 10%', () => {
    expect(
      rulesFor({ ...safeJob, supply: { ...safeJob.supply, voltage_v: 264 } }),
    ).not.toContain('VOLTAGE_MISMATCH')
    expect(
      rulesFor({ ...safeJob, supply: { ...safeJob.supply, voltage_v: 264.1 } }),
    ).toContain('VOLTAGE_MISMATCH')
    expect(
      rulesFor({ ...safeJob, supply: { ...safeJob.supply, voltage_v: null } }),
    ).not.toContain('VOLTAGE_MISMATCH')
  })

  it('flags phase mismatch and permits missing or matching phase', () => {
    expect(
      rulesFor({ ...safeJob, supply: { ...safeJob.supply, phase: 3 } }),
    ).toContain('PHASE_MISMATCH')
    expect(
      rulesFor({ ...safeJob, supply: { ...safeJob.supply, phase: null } }),
    ).not.toContain('PHASE_MISMATCH')
  })

  it('checks conductor material, known ampacity, and oversized breakers', () => {
    expect(
      rulesFor({
        ...safeJob,
        supply: { ...safeJob.supply, wire_material: 'aluminum' },
      }),
    ).toContain('WIRE_MATERIAL')
    expect(
      rulesFor({
        ...safeJob,
        supply: { ...safeJob.supply, wire_material: null, wire_gauge_awg: 13 },
      }),
    ).toContain('WIRE_UNKNOWN')
    expect(
      rulesFor({
        ...safeJob,
        supply: { ...safeJob.supply, breaker_a: 21, wire_gauge_awg: 12 },
      }),
    ).toContain('BREAKER_TOO_BIG')
    expect(
      rulesFor({
        ...safeJob,
        supply: { ...safeJob.supply, breaker_a: 20, wire_gauge_awg: 12 },
      }),
    ).not.toContain('BREAKER_TOO_BIG')
    expect(
      rulesFor({
        ...safeJob,
        supply: { ...safeJob.supply, wire_gauge_awg: null },
      }),
    ).not.toContain('WIRE_UNKNOWN')
  })

  it('applies the 125% continuous-load rule at its exact threshold', () => {
    expect(
      rulesFor({
        ...safeJob,
        equipment: { ...safeJob.equipment, rated_current_a: 16 },
        supply: { ...safeJob.supply, breaker_a: 20 },
      }),
    ).not.toContain('BREAKER_TOO_SMALL')
    expect(
      rulesFor({
        ...safeJob,
        equipment: { ...safeJob.equipment, rated_current_a: 16.1 },
        supply: { ...safeJob.supply, breaker_a: 20 },
      }),
    ).toContain('BREAKER_TOO_SMALL')
  })

  it('requires LOTO and test-dead for unknown or at least 50V, but not lower voltage', () => {
    const unknownVoltage = checkJob({
      equipment: {},
      supply: {},
      steps_mentioned: {},
    })
    expect(unknownVoltage.findings.map(({ rule }) => rule)).toEqual([
      'NO_LOTO',
      'NO_TEST_DEAD',
    ])

    expect(
      rulesFor({
        ...safeJob,
        equipment: { ...safeJob.equipment, nameplate_voltage_v: 49 },
        supply: { ...safeJob.supply, voltage_v: 49 },
        steps_mentioned: {},
      }),
    ).not.toContain('NO_LOTO')
    expect(
      rulesFor({
        ...safeJob,
        equipment: { ...safeJob.equipment, nameplate_voltage_v: 50 },
        supply: { ...safeJob.supply, voltage_v: 50 },
        steps_mentioned: {},
      }),
    ).toContain('NO_LOTO')
    expect(rulesFor({ ...safeJob, steps_mentioned: {} })).toContain(
      'NO_TEST_DEAD',
    )
  })

  it('requires capacitor discharge and prioritizes danger over warnings', () => {
    const findings = checkJob({
      ...safeJob,
      confidence: 0.2,
      equipment: { ...safeJob.equipment, has_capacitors: true },
      steps_mentioned: {},
    })
    expect(findings.findings.map(({ rule }) => rule)).toEqual([
      'LOW_CONFIDENCE',
      'NO_LOTO',
      'NO_TEST_DEAD',
      'NO_CAP_DISCHARGE',
    ])
    expect(findings.status).toBe('danger')
    expect(checkJob({ ...safeJob, confidence: 0.2 }).status).toBe('warning')
  })

  it('handles malformed top-level data without throwing', () => {
    expect(checkJob(null).status).toBe('danger')
    expect(
      checkJob('not an object').findings.some(({ rule }) => rule === 'NO_LOTO'),
    ).toBe(true)
  })
})

describe('buildChecklist', () => {
  it('builds the baseline checklist and uses the existing verdict when provided', () => {
    const verdict = { status: 'safe', findings: [] }
    const checklist = buildChecklist(safeJob, verdict)
    expect(checklist.map(({ id }) => id)).toEqual([
      'spec-nameplate',
      'spec-supply',
      'core-loto',
      'core-test-dead',
      'core-ppe',
      'task-execute',
      'core-restore',
    ])
    expect(buildChecklist(safeJob).length).toBe(checklist.length)
    expect(
      buildChecklist(null, { findings: 'invalid' }).length,
    ).toBeGreaterThan(0)
  })

  it('adds hazard remediation, verification, capacitor, phase, and high-voltage PPE items', () => {
    const job = {
      task: 'Replace compressor',
      unknowns: ['phase', 'breaker'],
      equipment: {
        type: 'compressor',
        nameplate_voltage_v: 700,
        phase: 3,
        rated_current_a: 18,
        has_capacitors: true,
      },
      supply: {
        voltage_v: 800,
        phase: 1,
        breaker_a: 20,
        wire_gauge_awg: 14,
        wire_material: 'copper',
      },
      steps_mentioned: {},
    }
    const checklist = buildChecklist(job)
    const ids = checklist.map(({ id }) => id)
    expect(ids).toEqual(
      expect.arrayContaining([
        'hazard-hv',
        'hazard-voltage-mismatch',
        'hazard-phase-mismatch',
        'hazard-breaker-big',
        'hazard-breaker-small',
        'hazard-confirm-unknowns',
        'spec-capacitors',
        'spec-three-phase',
      ]),
    )
    expect(checklist.find(({ id }) => id === 'core-ppe').text).toContain(
      'voltage-rated',
    )
    expect(checklist.find(({ id }) => id === 'core-loto').critical).toBe(true)
    expect(checklist.find(({ id }) => id === 'core-test-dead').critical).toBe(
      true,
    )
  })

  it('includes unknown wire-table guidance and safe defaults for malformed jobs', () => {
    const checklist = buildChecklist({
      equipment: {},
      supply: { breaker_a: 20, wire_gauge_awg: 0 },
      steps_mentioned: {},
    })
    expect(checklist.map(({ id }) => id)).toContain('hazard-wire-table')
    expect(buildChecklist(null).map(({ id }) => id)).toContain('task-execute')
  })
})
