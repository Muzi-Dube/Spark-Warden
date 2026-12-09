import clipIcon from '../assets/clip-svgrepo-com.svg'
import tickIcon from '../assets/tick-svgrepo-com(1).svg'

const FIELD_GROUPS = [
  {
    title: 'Job Scope',
    fields: [
      { path: 'task', label: 'Task Description', type: 'text', placeholder: 'e.g., Replace compressor contactor' },
    ],
  },
  {
    title: 'Equipment Specifications',
    fields: [
      { path: 'equipment.type', label: 'Equipment Type', type: 'text', placeholder: 'e.g., HVAC Compressor' },
      { path: 'equipment.nameplate_voltage_v', label: 'Nameplate Voltage (V)', type: 'number', placeholder: 'e.g., 240' },
      { path: 'equipment.phase', label: 'Equipment Phase', type: 'phase' },
      { path: 'equipment.rated_current_a', label: 'Rated Current (A)', type: 'number', step: '0.1', placeholder: 'e.g., 18.5' },
      { path: 'equipment.has_capacitors', label: 'Contains Capacitors', type: 'boolean' },
    ],
  },
  {
    title: 'Supply Circuit',
    fields: [
      { path: 'supply.voltage_v', label: 'Supply Voltage (V)', type: 'number', placeholder: 'e.g., 240' },
      { path: 'supply.phase', label: 'Supply Phase', type: 'phase' },
      { path: 'supply.breaker_a', label: 'Breaker Rating (A)', type: 'number', placeholder: 'e.g., 30' },
      { path: 'supply.wire_gauge_awg', label: 'Wire Gauge (AWG)', type: 'number', placeholder: 'e.g., 10' },
      { path: 'supply.wire_material', label: 'Wire Material', type: 'material' },
    ],
  },
  {
    title: 'Safety Steps Mentioned',
    fields: [
      { path: 'steps_mentioned.lockout_tagout', label: 'Lockout / Tagout (LOTO)', type: 'boolean' },
      { path: 'steps_mentioned.test_dead', label: 'Test Before Touch (0V)', type: 'boolean' },
      { path: 'steps_mentioned.capacitor_discharge', label: 'Capacitor Discharge', type: 'boolean' },
    ],
  },
]

function getValueAtPath(obj, path) {
  return path.split('.').reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), obj)
}

function getSourceClass(source) {
  if (source === 'Job Description') return 'source-badge--text'
  if (source === 'Uploaded Image') return 'source-badge--image'
  return 'source-badge--unknown'
}

export default function EvidenceExtractionPanel({
  draftExtracted,
  sources,
  correctedFields,
  hasPendingEdits,
  isEvaluating,
  keepCorrectionsOnAnalyze,
  onToggleKeepCorrections,
  onFieldChange,
  onApplyCorrections,
}) {
  if (!draftExtracted) return null

  const correctedSet = new Set(correctedFields || [])

  return (
    <section className="panel evidence-panel" aria-labelledby="evidence-heading">
      <div className="evidence-header">
        <div>
          <span className="panel-eyebrow evidence-eyebrow">
            <img src={clipIcon} alt="" className="inline-clip-img" aria-hidden="true" />
            <span>Traceability &amp; Manual Review</span>
          </span>
          <h2 id="evidence-heading" className="section-heading evidence-heading">
            Evidence-Linked Extraction
          </h2>
          <p className="evidence-subtitle">
            Each value shows where it came from. Correct any misread or missing field and re-run the authoritative safety rules.
          </p>
        </div>

        <button
          type="button"
          className={`btn-pill-primary pill-surface ${hasPendingEdits ? 'btn-reevaluate--pending' : ''}`}
          onClick={onApplyCorrections}
          disabled={isEvaluating || !hasPendingEdits}
        >
          {isEvaluating ? (
            <>
              <span className="spinner" aria-hidden="true" />
              <span>Re-evaluating...</span>
            </>
          ) : hasPendingEdits ? (
            <span>Apply Corrections &amp; Re-evaluate</span>
          ) : (
            <>
              <img src={tickIcon} alt="" className="inline-tick-img" aria-hidden="true" />
              <span>Rules Up to Date</span>
            </>
          )}
        </button>
      </div>

      {correctedSet.size > 0 && (
        <div className="evidence-carryover-bar">
          <label className="evidence-carryover-label">
            <input
              type="checkbox"
              className="checklist-checkbox"
              checked={keepCorrectionsOnAnalyze}
              onChange={(e) => onToggleKeepCorrections(e.target.checked)}
            />
            <span>
              Keep {correctedSet.size} manual {correctedSet.size === 1 ? 'correction' : 'corrections'} for subsequent safety evaluations
            </span>
          </label>
        </div>
      )}

      <div className="evidence-groups">
        {FIELD_GROUPS.map((group) => (
          <div key={group.title} className="evidence-group">
            <h3 className="evidence-group-title">{group.title}</h3>
            <div className="evidence-grid">
              {group.fields.map((field) => {
                const value = getValueAtPath(draftExtracted, field.path)
                const source = sources?.[field.path] || 'Unknown'
                const isCorrected = correctedSet.has(field.path)
                const inputId = `extract-${field.path.replace(/\./g, '-')}`

                return (
                  <div
                    key={field.path}
                    className={`evidence-field-card ${isCorrected ? 'evidence-field-card--corrected' : ''}`}
                  >
                    <div className="evidence-field-top">
                      <label htmlFor={inputId} className="evidence-field-label">
                        {field.label}
                      </label>
                      <div className="evidence-badges">
                        <span className={`source-badge ${getSourceClass(source)}`}>
                          {source}
                        </span>
                        {isCorrected && (
                          <span className="source-badge source-badge--corrected">
                            Corrected
                          </span>
                        )}
                      </div>
                    </div>

                    {field.type === 'text' && (
                      <input
                        id={inputId}
                        type="text"
                        className="evidence-input"
                        value={value ?? ''}
                        placeholder={field.placeholder || 'Unknown'}
                        onChange={(e) => onFieldChange(field.path, e.target.value || null)}
                      />
                    )}

                    {field.type === 'number' && (
                      <input
                        id={inputId}
                        type="number"
                        step={field.step || 'any'}
                        className="evidence-input"
                        value={value ?? ''}
                        placeholder={field.placeholder || 'Unknown'}
                        onChange={(e) => {
                          const raw = e.target.value
                          onFieldChange(field.path, raw === '' ? null : Number(raw))
                        }}
                      />
                    )}

                    {field.type === 'phase' && (
                      <select
                        id={inputId}
                        className="evidence-input evidence-select"
                        value={value === 1 || value === 3 ? String(value) : ''}
                        onChange={(e) => {
                          const raw = e.target.value
                          onFieldChange(field.path, raw === '' ? null : Number(raw))
                        }}
                      >
                        <option value="">Unknown</option>
                        <option value="1">1-Phase</option>
                        <option value="3">3-Phase</option>
                      </select>
                    )}

                    {field.type === 'material' && (
                      <select
                        id={inputId}
                        className="evidence-input evidence-select"
                        value={value ?? ''}
                        onChange={(e) => onFieldChange(field.path, e.target.value || null)}
                      >
                        <option value="">Unknown</option>
                        <option value="copper">Copper</option>
                        <option value="aluminum">Aluminum</option>
                      </select>
                    )}

                    {field.type === 'boolean' && (
                      <select
                        id={inputId}
                        className="evidence-input evidence-select"
                        value={value ? 'true' : 'false'}
                        onChange={(e) => onFieldChange(field.path, e.target.value === 'true')}
                      >
                        <option value="true">Yes</option>
                        <option value="false">No / Not Mentioned</option>
                      </select>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
