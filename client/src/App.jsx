import { useEffect, useId, useRef, useState } from 'react'
import closeIcon from './assets/close-svgrepo-com.svg'
import imagePlaceholderIcon from './assets/image-placeholder-svgrepo-com.svg'
import menuIcon from './assets/menu-duo-lg-svgrepo-com.svg'
import sendIcon from './assets/send-svgrepo-com.svg'
import './App.css'

const MAX_TEXT_LENGTH = 4000
const MAX_IMAGE_BYTES = 4 * 1024 * 1024

const STATUS_META = {
  safe: {
    label: 'SAFE',
    summary: 'No rule-based hazards flagged from the details provided.',
    bannerClass: 'status-banner--safe',
  },
  warning: {
    label: 'WARNING',
    summary: 'Potential hazards or missing verification steps detected.',
    bannerClass: 'status-banner--warning',
  },
  danger: {
    label: 'DANGER',
    summary: 'Critical safety hazard detected. Stop and resolve before energizing.',
    bannerClass: 'status-banner--danger',
  },
}

function StatusIcon({ status, size = 28 }) {
  if (status === 'safe') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    )
  }

  if (status === 'warning') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z" />
        <path d="M12 9v4" />
        <path d="M12 17h.01" />
      </svg>
    )
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2" />
      <path d="M12 8v4" />
      <path d="M12 16h.01" />
    </svg>
  )
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : ''
      const commaIndex = dataUrl.indexOf(',')
      if (commaIndex === -1) {
        reject(new Error('Could not read the selected image file.'))
        return
      }
      resolve({
        dataUrl,
        base64: dataUrl.slice(commaIndex + 1),
      })
    }
    reader.onerror = () => reject(new Error('Failed to read the selected image file.'))
    reader.readAsDataURL(file)
  })
}

export default function App() {
  const descriptionId = useId()
  const descriptionHintId = useId()
  const photoId = useId()
  const photoHintId = useId()
  const uploadCardId = useId()
  const sideMenuId = useId()
  const fileInputRef = useRef(null)
  const formRef = useRef(null)
  const menuButtonRef = useRef(null)

  const [jobText, setJobText] = useState('')
  const [photo, setPhoto] = useState(null)
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [isUploadCardOpen, setIsUploadCardOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const [checkedItems, setCheckedItems] = useState({})

  useEffect(() => {
    if (!isMenuOpen) return
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        setIsMenuOpen(false)
        menuButtonRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isMenuOpen])

  async function handleFileChange(event) {
    const file = event.target.files?.[0]
    if (!file) {
      setPhoto(null)
      return
    }

    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file (JPEG, PNG, WebP, etc.).')
      event.target.value = ''
      setPhoto(null)
      return
    }

    if (file.size > MAX_IMAGE_BYTES) {
      setError('Image is too large. Please choose an image under 4 MB.')
      event.target.value = ''
      setPhoto(null)
      return
    }

    try {
      const { dataUrl, base64 } = await readFileAsBase64(file)
      setError('')
      setPhoto({
        name: file.name,
        mimeType: file.type || 'image/jpeg',
        imageBase64: base64,
        previewUrl: dataUrl,
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to read the selected photo.')
      setPhoto(null)
    }
  }

  function handleRemovePhoto() {
    setPhoto(null)
    if (fileInputRef.current) {
      fileInputRef.current.value = ''
    }
  }

  function handleReset() {
    setJobText('')
    handleRemovePhoto()
    setIsUploadCardOpen(false)
    setError('')
    setResult(null)
    setCheckedItems({})
  }

  function toggleChecklistItem(index) {
    setCheckedItems((prev) => ({
      ...prev,
      [index]: !prev[index],
    }))
  }

  function handleTextareaKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      formRef.current?.requestSubmit()
    }
  }

  function handleUploadCardKeyDown(event) {
    if (event.key === 'Escape') {
      setIsUploadCardOpen(false)
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const trimmedText = jobText.trim()

    if (!trimmedText && !photo) {
      setError('Describe the job or attach a photo before analyzing.')
      return
    }

    if (trimmedText.length > MAX_TEXT_LENGTH) {
      setError(`Job description must be ${MAX_TEXT_LENGTH} characters or fewer.`)
      return
    }

    setIsLoading(true)
    setError('')

    try {
      const payload = {}
      if (trimmedText) payload.text = trimmedText
      if (photo) {
        payload.imageBase64 = photo.imageBase64
        payload.mimeType = photo.mimeType
      }

      const response = await fetch('/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const contentType = response.headers.get('content-type') || ''
      let data = null
      if (contentType.includes('application/json')) {
        data = await response.json()
      }

      if (!response.ok) {
        const message =
          data?.error ||
          (response.status === 413
            ? 'The uploaded photo is too large for the server.'
            : `Analysis failed (HTTP ${response.status}). Please try again.`)
        throw new Error(message)
      }

      if (!data || !data.status) {
        throw new Error('Received an unexpected response from the server.')
      }

      setResult(data)
      setCheckedItems({})
      setIsUploadCardOpen(false)
    } catch (err) {
      const message =
        err instanceof TypeError
          ? 'Could not reach the analysis server. Make sure the backend is running.'
          : err instanceof Error
            ? err.message
            : 'Something went wrong while analyzing the job.'
      setError(message)
    } finally {
      setIsLoading(false)
    }
  }

  const statusKey = result?.status && STATUS_META[result.status] ? result.status : 'warning'
  const statusInfo = STATUS_META[statusKey]
  const findings = Array.isArray(result?.findings) ? result.findings : []
  const checklist = Array.isArray(result?.checklist) ? result.checklist : []

  return (
    <div className={`app-shell ${result ? 'app-shell--has-results' : ''}`}>
      <button
        ref={menuButtonRef}
        type="button"
        className={`menu-toggle-btn icon-pill-btn pill-surface ${isMenuOpen ? 'icon-pill-btn--active' : ''}`}
        aria-label={isMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
        aria-expanded={isMenuOpen}
        aria-controls={sideMenuId}
        onClick={() => setIsMenuOpen((open) => !open)}
      >
        <img
          src={isMenuOpen ? closeIcon : menuIcon}
          alt=""
          className="icon-pill-img"
          aria-hidden="true"
        />
      </button>

      {isMenuOpen && (
        <div
          className="side-menu-backdrop"
          aria-hidden="true"
          onClick={() => setIsMenuOpen(false)}
        />
      )}

      <aside
        id={sideMenuId}
        className={`side-menu ${isMenuOpen ? 'side-menu--open' : ''}`}
        aria-hidden={!isMenuOpen}
      >
        <nav className="side-menu-nav" aria-label="Primary navigation">
          <p className="side-menu-heading">Navigation</p>
          <a
            href="/"
            className="side-menu-item pill-surface"
            tabIndex={isMenuOpen ? 0 : -1}
            onClick={() => setIsMenuOpen(false)}
          >
            About
          </a>
          <button
            type="button"
            className="side-menu-item pill-surface"
            tabIndex={isMenuOpen ? 0 : -1}
            onClick={() => setIsMenuOpen(false)}
          >
            Get Help
          </button>
          <a
            href="/"
            className="side-menu-item pill-surface"
            tabIndex={isMenuOpen ? 0 : -1}
            onClick={() => setIsMenuOpen(false)}
          >
            Enquiries
          </a>
        </nav>
      </aside>

      <header className="app-header">
        <h1 className="app-title">Spark Warden</h1>
        <p className="app-subtitle">
          Pre-work electrical and HVAC safety check. Describe your job or upload a nameplate or panel photo.
        </p>
      </header>

      <main className="app-main">
        <section className="prompt-section" aria-labelledby="job-input-heading">
          <h2 id="job-input-heading" className="sr-only">
            Job details input
          </h2>

          <form ref={formRef} className="job-form" onSubmit={handleSubmit} noValidate>
            <label className="sr-only" htmlFor={descriptionId}>
              Electrical or HVAC job description
            </label>

            <div className="prompt-pill pill-surface">
              <button
                type="button"
                className={`icon-pill-btn pill-surface ${isUploadCardOpen ? 'icon-pill-btn--active' : ''}`}
                aria-label={photo ? `Photo attached (${photo.name}). Open photo upload card` : 'Attach equipment or panel photo'}
                aria-expanded={isUploadCardOpen}
                aria-controls={uploadCardId}
                onClick={() => setIsUploadCardOpen((open) => !open)}
              >
                <img src={imagePlaceholderIcon} alt="" className="icon-pill-img" aria-hidden="true" />
                {photo && <span className="attached-dot" aria-hidden="true" />}
              </button>

              <textarea
                id={descriptionId}
                rows={1}
                className="prompt-textarea"
                value={jobText}
                onChange={(e) => setJobText(e.target.value)}
                onKeyDown={handleTextareaKeyDown}
                maxLength={MAX_TEXT_LENGTH}
                aria-describedby={descriptionHintId}
                placeholder="Describe voltage, phase, breaker, wire gauge, and LOTO / test-dead steps..."
              />

              <div className="prompt-actions">
                {(jobText || photo || result || error) && (
                  <button
                    type="button"
                    className="btn-pill-secondary pill-surface"
                    onClick={handleReset}
                    disabled={isLoading}
                  >
                    Clear
                  </button>
                )}

                <button
                  type="submit"
                  className="btn-pill-primary pill-surface"
                  disabled={isLoading}
                  aria-busy={isLoading}
                >
                  {isLoading ? (
                    <span className="spinner" aria-hidden="true" />
                  ) : (
                    <img src={sendIcon} alt="" className="send-pill-img" aria-hidden="true" />
                  )}
                  <span>{isLoading ? 'Analyzing...' : 'Analyze'}</span>
                </button>
              </div>
            </div>

            <div className="prompt-meta-row">
              <p id={descriptionHintId} className="prompt-hint">
                Press Enter to analyze (Shift+Enter for new line).
              </p>

              <div className="prompt-meta-right">
                {photo && (
                  <span className="attached-chip pill-surface">
                    <img src={photo.previewUrl} alt="" className="attached-chip-thumb" aria-hidden="true" />
                    <span className="attached-chip-name">{photo.name}</span>
                  </span>
                )}
                <span className="char-counter" aria-live="off">
                  {jobText.length} / {MAX_TEXT_LENGTH}
                </span>
              </div>
            </div>
          </form>

          {isUploadCardOpen && (
            <section
              id={uploadCardId}
              className="upload-card"
              aria-labelledby="upload-card-heading"
              onKeyDown={handleUploadCardKeyDown}
            >
              <div className="upload-card-header">
                <h3 id="upload-card-heading" className="upload-card-title">
                  Upload equipment or panel photo (optional)
                </h3>
                <button
                  type="button"
                  className="btn-pill-secondary pill-surface"
                  onClick={() => setIsUploadCardOpen(false)}
                >
                  Done
                </button>
              </div>

              <ul id={photoHintId} className="upload-constraints">
                <li>Attach a clear photo of a nameplate, breaker panel, or wiring.</li>
                <li>Accepted formats: image files only (JPEG, PNG, WebP, etc.).</li>
                <li>Maximum file size: 4 MB.</li>
              </ul>

              <label className="sr-only" htmlFor={photoId}>
                Choose an equipment or panel photo
              </label>
              <input
                ref={fileInputRef}
                id={photoId}
                type="file"
                accept="image/*"
                className="file-input"
                aria-describedby={photoHintId}
                onChange={handleFileChange}
              />

              {photo && (
                <div className="photo-preview-row">
                  <div className="photo-preview-info">
                    <img
                      src={photo.previewUrl}
                      alt={`Selected photo: ${photo.name}`}
                      className="photo-thumb"
                    />
                    <span className="photo-name">{photo.name}</span>
                  </div>
                  <button
                    type="button"
                    className="btn-pill-secondary pill-surface"
                    onClick={handleRemovePhoto}
                  >
                    Remove photo
                  </button>
                </div>
              )}
            </section>
          )}

          {error && (
            <div className="error-alert" role="alert">
              <span className="error-alert-icon" aria-hidden="true">
                <StatusIcon status="danger" size={20} />
              </span>
              <span>{error}</span>
            </div>
          )}
        </section>

        <section
          className="results-region"
          aria-live="polite"
          aria-atomic="false"
          aria-label="Safety analysis results"
        >
          {result && (
            <>
              <div className={`status-banner ${statusInfo.bannerClass}`} role="status">
                <span className="status-banner-icon">
                  <StatusIcon status={statusKey} size={32} />
                </span>
                <div className="status-banner-body">
                  <h2 className="status-banner-title">{statusInfo.label}</h2>
                  <p className="status-banner-summary">
                    {statusInfo.summary} ({findings.length}{' '}
                    {findings.length === 1 ? 'finding' : 'findings'})
                  </p>
                </div>
              </div>

              <section className="panel" aria-labelledby="findings-heading">
                <h2 id="findings-heading" className="section-heading">
                  Findings
                </h2>
                {findings.length === 0 ? (
                  <p className="empty-findings">
                    No safety rule violations were flagged from the provided job details. Still complete every step in the checklist below before touching live equipment.
                  </p>
                ) : (
                  <ul className="findings-list">
                    {findings.map((finding, index) => {
                      const level = finding.level === 'danger' ? 'danger' : 'warning'
                      return (
                        <li
                          key={`${finding.rule || 'finding'}-${index}`}
                          className={`finding-item finding-item--${level}`}
                        >
                          <span className={`finding-badge finding-badge--${level}`}>
                            <StatusIcon status={level} size={14} />
                            <span>{level.toUpperCase()}</span>
                          </span>
                          <p className="finding-message">{finding.message}</p>
                          <p className="finding-fix">
                            <strong>Fix:</strong> {finding.fix}
                          </p>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>

              {checklist.length > 0 && (
                <section className="panel" aria-labelledby="checklist-heading">
                  <h2 id="checklist-heading" className="section-heading">
                    Pre-work checklist
                  </h2>
                  <ul className="checklist-list">
                    {checklist.map((item, index) => {
                      const isChecked = Boolean(checkedItems[index])
                      return (
                        <li key={index} className="checklist-item">
                          <label className="checklist-label">
                            <input
                              type="checkbox"
                              className="checklist-checkbox"
                              checked={isChecked}
                              onChange={() => toggleChecklistItem(index)}
                            />
                            <span className={isChecked ? 'checklist-text--done' : undefined}>
                              {item}
                            </span>
                          </label>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )}

              {result.disclaimer && (
                <aside className="disclaimer-box" aria-label="Safety disclaimer">
                  <strong>Disclaimer:</strong> {result.disclaimer}
                </aside>
              )}
            </>
          )}
        </section>
      </main>
    </div>
  )
}
