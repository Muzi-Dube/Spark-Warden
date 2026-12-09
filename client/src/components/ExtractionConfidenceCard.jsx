export default function ExtractionConfidenceCard({ confidence }) {
  if (!confidence) return null

  const score = Math.max(1, Math.min(10, Math.round(Number(confidence.score) || 5)))
  const unknowns = Array.isArray(confidence.unknowns) ? confidence.unknowns : []

  let tierClass = 'confidence-tier--moderate'
  let tierLabel = 'Moderate Clarity'
  if (score <= 5) {
    tierClass = 'confidence-tier--low'
    tierLabel = 'Low Clarity — Verify Carefully'
  } else if (score >= 8) {
    tierClass = 'confidence-tier--high'
    tierLabel = 'High Clarity'
  }

  return (
    <section className="panel confidence-panel" aria-labelledby="confidence-heading">
      <div className="confidence-header">
        <div>
          <span className="panel-eyebrow">AI Interpretation (Non-Authoritative)</span>
          <h2 id="confidence-heading" className="section-heading confidence-heading">
            AI Extraction Confidence
          </h2>
        </div>

        <div className={`confidence-score-pill ${tierClass}`} aria-label={`AI confidence ${score} out of 10`}>
          <span className="confidence-score-value">{score}</span>
          <span className="confidence-score-max">/ 10</span>
          <span className="confidence-tier-label">{tierLabel}</span>
        </div>
      </div>

      <div className="confidence-meter" role="img" aria-label={`Confidence bar: ${score} of 10`}>
        {Array.from({ length: 10 }, (_, idx) => {
          const filled = idx < score
          return (
            <span
              key={idx}
              className={`confidence-segment ${filled ? `confidence-segment--filled ${tierClass}` : ''}`}
            />
          )
        })}
      </div>

      <p className="confidence-explanation">{confidence.explanation}</p>

      {unknowns.length > 0 && (
        <div className="confidence-unknowns">
          <span className="confidence-unknowns-label">Uncertain or missing details:</span>
          <ul className="confidence-unknowns-list">
            {unknowns.map((item, idx) => (
              <li key={idx} className="confidence-unknown-chip">
                {item}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="confidence-notice">
        <strong>Note:</strong>{' '}
        {confidence.notice ||
          'AI confidence reflects input clarity only and is not a guarantee of correctness or safety.'}
      </p>
    </section>
  )
}
