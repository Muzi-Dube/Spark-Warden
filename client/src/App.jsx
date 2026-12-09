import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import clipIcon from './assets/clip-svgrepo-com.svg'
import closeIcon from './assets/close-svgrepo-com.svg'
import imagePlaceholderIcon from './assets/image-placeholder-svgrepo-com.svg'
import menuIcon from './assets/menu-duo-lg-svgrepo-com.svg'
import recordingIcon from './assets/recording-svgrepo-com.svg'
import sendIcon from './assets/send-svgrepo-com.svg'
import tickIcon from './assets/tick-svgrepo-com(1).svg'
import EvidenceExtractionPanel from './components/EvidenceExtractionPanel'
import ExtractionConfidenceCard from './components/ExtractionConfidenceCard'
import RotatingPrecaution from './components/RotatingPrecaution'
import SafetyStatusPanel from './components/SafetyStatusPanel'
import {
  buildRunBehaviorSnapshot,
  loadSafetyProfile,
  recordChecklistCompletion,
  recordNewAnalysisRun,
  resetSafetyProfile,
  updateRunVerificationBehavior,
} from './utils/gamification'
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
    summary:
      'Critical safety hazard detected. Stop and resolve before energizing.',
    bannerClass: 'status-banner--danger',
  },
}

function setValueAtPath(obj, path, value) {
  const clone = structuredClone(obj)
  const parts = path.split('.')
  let cursor = clone
  for (let i = 0; i < parts.length - 1; i += 1) {
    if (!cursor[parts[i]] || typeof cursor[parts[i]] !== 'object') {
      cursor[parts[i]] = {}
    }
    cursor = cursor[parts[i]]
  }
  cursor[parts[parts.length - 1]] = value
  return clone
}

function getValueAtPath(obj, path) {
  return path
    .split('.')
    .reduce(
      (acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined),
      obj,
    )
}

function createRunId() {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID()
  }
  return `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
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
    reader.onerror = () =>
      reject(new Error('Failed to read the selected image file.'))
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
  const promptTextareaRef = useRef(null)
  const fileInputRef = useRef(null)
  const formRef = useRef(null)
  const menuButtonRef = useRef(null)
  const firstCheckAtRef = useRef(null)
  const recognitionRef = useRef(null)

  const [jobText, setJobText] = useState('')
  const [photo, setPhoto] = useState(null)
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [isUploadCardOpen, setIsUploadCardOpen] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [isEvaluating, setIsEvaluating] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)
  const [runId, setRunId] = useState(null)
  const [draftExtracted, setDraftExtracted] = useState(null)
  const [manualCorrections, setManualCorrections] = useState({})
  const [keepCorrectionsOnAnalyze, setKeepCorrectionsOnAnalyze] = useState(true)
  const [checkedItems, setCheckedItems] = useState({})
  const [safetyProfile, setSafetyProfile] = useState(() => loadSafetyProfile())
  const [recentRewardToast, setRecentRewardToast] = useState('')

  useLayoutEffect(() => {
    const textarea = promptTextareaRef.current
    if (!textarea) return

    textarea.style.height = 'auto'
    const contentHeight = textarea.scrollHeight
    const maxHeight = Number.parseFloat(
      window.getComputedStyle(textarea).maxHeight,
    )
    const cappedHeight = Number.isFinite(maxHeight)
      ? Math.min(contentHeight, maxHeight)
      : contentHeight

    textarea.style.height = `${cappedHeight}px`
    textarea.style.overflowY = contentHeight > cappedHeight ? 'auto' : 'hidden'
  }, [jobText])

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

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop()
    }
  }, [])

  function stopVoiceDictation() {
    recognitionRef.current?.stop()
    recognitionRef.current = null
    setIsRecording(false)
  }

  function handleToggleRecording() {
    if (isRecording) {
      stopVoiceDictation()
      return
    }

    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      setError('Voice dictation is not supported in this browser.')
      return
    }

    setError('')
    const recognition = new SpeechRecognition()
    recognition.lang = 'en-US'
    recognition.interimResults = false
    recognition.continuous = false

    recognition.onresult = (event) => {
      const transcript = Array.from(event.results || [])
        .map((res) => res[0]?.transcript || '')
        .join(' ')
        .trim()
      if (transcript) {
        setJobText((prev) => {
          const joined = prev.trim()
            ? `${prev.trim()} ${transcript}`
            : transcript
          return joined.slice(0, MAX_TEXT_LENGTH)
        })
      }
    }

    recognition.onerror = () => {
      setIsRecording(false)
      recognitionRef.current = null
      setError(
        'Could not capture voice input. Please check microphone permissions.',
      )
    }

    recognition.onend = () => {
      setIsRecording(false)
      recognitionRef.current = null
    }

    recognitionRef.current = recognition
    setIsRecording(true)
    recognition.start()
  }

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
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to read the selected photo.',
      )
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
    stopVoiceDictation()
    setJobText('')
    handleRemovePhoto()
    setIsUploadCardOpen(false)
    setError('')
    setResult(null)
    setRunId(null)
    setDraftExtracted(null)
    setManualCorrections({})
    setKeepCorrectionsOnAnalyze(true)
    setCheckedItems({})
    setRecentRewardToast('')
    firstCheckAtRef.current = null
  }

  function handleResetProfile() {
    const fresh = resetSafetyProfile()
    setSafetyProfile(fresh)
    setRecentRewardToast('Demo Trust Score and Points progress reset.')
  }

  function handleDraftFieldChange(path, value) {
    setDraftExtracted((prev) =>
      prev ? setValueAtPath(prev, path, value) : prev,
    )
    setManualCorrections((prev) => ({
      ...prev,
      [path]: value,
    }))
  }

  const hasPendingEdits = useMemo(() => {
    if (!result?.extracted || !draftExtracted) return false
    return Object.keys(manualCorrections).some(
      (path) =>
        getValueAtPath(draftExtracted, path) !==
        getValueAtPath(result.extracted, path),
    )
  }, [draftExtracted, manualCorrections, result])

  const allCorrectedFields = useMemo(() => {
    const fromResult = Array.isArray(result?.correctedFields)
      ? result.correctedFields
      : []
    return Array.from(
      new Set([...fromResult, ...Object.keys(manualCorrections)]),
    )
  }, [manualCorrections, result])

  const checklist = useMemo(() => {
    const raw = Array.isArray(result?.checklist) ? result.checklist : []
    return raw.map((item, idx) =>
      typeof item === 'string'
        ? { id: `step-${idx}`, text: item, category: 'Safety', critical: false }
        : {
            id: item.id || `step-${idx}`,
            text: item.text || '',
            category: item.category || 'Safety',
            critical: Boolean(item.critical),
          },
    )
  }, [result])

  function toggleChecklistItem(itemId) {
    if (checkedItems[itemId]) return

    const now = new Date().getTime()
    if (!firstCheckAtRef.current) {
      firstCheckAtRef.current = now
    }

    const next = {
      ...checkedItems,
      [itemId]: true,
    }
    setCheckedItems(next)

    if (checklist.length > 0 && runId) {
      const allDone = checklist.every((item) => Boolean(next[item.id]))
      if (allDone) {
        const elapsedMs = firstCheckAtRef.current
          ? now - firstCheckAtRef.current
          : 0
        const hasManualVerification = allCorrectedFields.length > 0
        const outcome = recordChecklistCompletion(safetyProfile, {
          runId,
          result,
          hasPhoto: Boolean(photo),
          hasManualVerification,
          elapsedMs,
          itemCount: checklist.length,
        })

        if (outcome.pointsAwarded > 0) {
          setSafetyProfile(outcome.profile)
          if (outcome.newlyUnlockedCoupon) {
            setRecentRewardToast(
              `+${outcome.pointsAwarded} points! You unlocked the 40% Electrical Tools Discount Coupon!`,
            )
          } else if (outcome.wasRushed) {
            setRecentRewardToast(
              `+${outcome.pointsAwarded} points earned. Tip: take time to verify each checklist step—rushed checks reduce Trust Score.`,
            )
          } else {
            setRecentRewardToast(
              `+${outcome.pointsAwarded} points earned for completing the pre-work safety checklist!`,
            )
          }
        }
      }
    }
  }

  async function handleApplyCorrections() {
    if (!draftExtracted || !result) return
    setIsEvaluating(true)
    setError('')

    try {
      const response = await fetch('/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          extracted: draftExtracted,
          sources: result.sources,
          confidence: result.confidence,
          correctedFields: allCorrectedFields,
        }),
      })

      const data = await response.json().catch(() => null)
      if (!response.ok || !data?.status) {
        throw new Error(
          data?.error || 'Could not re-evaluate corrected values.',
        )
      }

      setResult(data)
      setDraftExtracted(structuredClone(data.extracted))

      if (runId) {
        const updatedProfile = updateRunVerificationBehavior(
          safetyProfile,
          runId,
          {
            result: data,
            hasManualVerification: true,
          },
        )
        setSafetyProfile(updatedProfile)
      }
      setRecentRewardToast(
        'Safety rules re-evaluated using your manual corrections.',
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to re-evaluate safety rules.',
      )
    } finally {
      setIsEvaluating(false)
    }
  }

  function handleTextareaKeyDown(event) {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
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
      setError(
        `Job description must be ${MAX_TEXT_LENGTH} characters or fewer.`,
      )
      return
    }

    setIsLoading(true)
    setError('')
    setRecentRewardToast('')

    try {
      const payload = {}
      if (trimmedText) payload.text = trimmedText
      if (photo) {
        payload.imageBase64 = photo.imageBase64
        payload.mimeType = photo.mimeType
      }
      if (
        keepCorrectionsOnAnalyze &&
        Object.keys(manualCorrections).length > 0
      ) {
        payload.manualOverrides = manualCorrections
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

      const nextRunId = createRunId()
      setResult(data)
      setRunId(nextRunId)
      setDraftExtracted(structuredClone(data.extracted || {}))
      if (!keepCorrectionsOnAnalyze) {
        setManualCorrections({})
      }
      setCheckedItems({})
      firstCheckAtRef.current = null
      setIsUploadCardOpen(false)

      const snapshot = buildRunBehaviorSnapshot({
        runId: nextRunId,
        result: data,
        hasPhoto: Boolean(photo),
        hasManualVerification:
          keepCorrectionsOnAnalyze && Object.keys(manualCorrections).length > 0,
      })
      const updatedProfile = recordNewAnalysisRun(safetyProfile, snapshot)
      setSafetyProfile(updatedProfile)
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

  const statusKey =
    result?.status && STATUS_META[result.status] ? result.status : 'warning'
  const statusInfo = STATUS_META[statusKey]
  const findings = Array.isArray(result?.findings) ? result.findings : []
  const completedCount = checklist.filter((item) =>
    Boolean(checkedItems[item.id]),
  ).length

  return (
    <div className={`app-shell ${result ? 'app-shell--has-results' : ''}`}>
      <button
        ref={menuButtonRef}
        type="button"
        className={`menu-toggle-btn icon-pill-btn pill-surface ${isMenuOpen ? 'icon-pill-btn--active' : ''}`}
        aria-label={
          isMenuOpen ? 'Close navigation menu' : 'Open navigation menu'
        }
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
            href="#job-input-heading"
            className="side-menu-link"
            tabIndex={isMenuOpen ? 0 : -1}
            onClick={() => setIsMenuOpen(false)}
          >
            About
          </a>
          <a
            href="#findings-heading"
            className="side-menu-link"
            tabIndex={isMenuOpen ? 0 : -1}
            onClick={() => setIsMenuOpen(false)}
          >
            Get Help
          </a>
          <a
            href="#checklist-heading"
            className="side-menu-link"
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
          Pre-work electrical and HVAC safety check. Describe your job or upload
          a nameplate or panel photo.
        </p>
      </header>

      <main className="app-main">
        <SafetyStatusPanel
          profile={safetyProfile}
          recentRewardToast={recentRewardToast}
          onResetProfile={handleResetProfile}
        />

        <section className="prompt-section" aria-labelledby="job-input-heading">
          <h2 id="job-input-heading" className="sr-only">
            Job details input
          </h2>

          <form
            ref={formRef}
            className="job-form"
            onSubmit={handleSubmit}
            noValidate
          >
            <label className="sr-only" htmlFor={descriptionId}>
              Electrical or HVAC job description
            </label>

            <div className="prompt-pill pill-surface">
              <button
                type="button"
                className={`icon-pill-btn pill-surface ${isUploadCardOpen ? 'icon-pill-btn--active' : ''}`}
                aria-label={
                  photo
                    ? `Photo attached (${photo.name}). Open photo upload card`
                    : 'Attach equipment or panel photo'
                }
                aria-expanded={isUploadCardOpen}
                aria-controls={uploadCardId}
                onClick={() => setIsUploadCardOpen((open) => !open)}
              >
                <img
                  src={imagePlaceholderIcon}
                  alt=""
                  className="icon-pill-img"
                  aria-hidden="true"
                />
                {photo && <span className="attached-dot" aria-hidden="true" />}
              </button>

              <button
                type="button"
                className={`icon-pill-btn pill-surface ${isRecording ? 'icon-pill-btn--recording' : ''}`}
                aria-label={
                  isRecording
                    ? 'Stop voice dictation'
                    : 'Dictate job description with microphone'
                }
                aria-pressed={isRecording}
                onClick={handleToggleRecording}
              >
                <img
                  src={recordingIcon}
                  alt=""
                  className="icon-pill-img"
                  aria-hidden="true"
                />
                {isRecording && (
                  <span className="recording-dot" aria-hidden="true" />
                )}
              </button>

              <textarea
                ref={promptTextareaRef}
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
                    disabled={isLoading || isEvaluating}
                  >
                    Clear
                  </button>
                )}

                <button
                  type="submit"
                  className="btn-pill-primary pill-surface"
                  disabled={isLoading || isEvaluating}
                  aria-busy={isLoading}
                >
                  {isLoading ? (
                    <span className="spinner" aria-hidden="true" />
                  ) : (
                    <img
                      src={sendIcon}
                      alt=""
                      className="send-pill-img"
                      aria-hidden="true"
                    />
                  )}
                  <span>{isLoading ? 'Analyzing...' : 'Analyze'}</span>
                </button>
              </div>
            </div>

            <RotatingPrecaution />

            <div className="prompt-meta-row">
              <p id={descriptionHintId} className="prompt-hint">
                Press Enter to analyze (Shift+Enter for new line).
              </p>

              <div className="prompt-meta-right">
                {photo && (
                  <span className="attached-chip pill-surface">
                    <img
                      src={clipIcon}
                      alt=""
                      className="attached-clip-img"
                      aria-hidden="true"
                    />
                    <img
                      src={photo.previewUrl}
                      alt=""
                      className="attached-chip-thumb"
                      aria-hidden="true"
                    />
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
                  <img
                    src={clipIcon}
                    alt=""
                    className="inline-clip-img"
                    aria-hidden="true"
                  />
                  <span>Upload equipment or panel photo (optional)</span>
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
                <li>
                  Attach a clear photo of a nameplate, breaker panel, or wiring.
                </li>
                <li>Accepted formats: JPEG, PNG, or WebP images.</li>
                <li>Maximum file size: 4 MB.</li>
              </ul>

              <label className="sr-only" htmlFor={photoId}>
                Choose an equipment or panel photo
              </label>
              <input
                ref={fileInputRef}
                id={photoId}
                type="file"
                accept="image/jpeg,image/png,image/webp"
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
              <div
                className={`status-banner ${statusInfo.bannerClass}`}
                role="status"
              >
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
                <span className="panel-eyebrow">
                  Authoritative Rule-Based Verdicts
                </span>
                <h2 id="findings-heading" className="section-heading">
                  Safety Findings &amp; Explanations
                </h2>
                {findings.length === 0 ? (
                  <p className="empty-findings">
                    No safety rule violations were flagged from the provided job
                    details. Still complete every step in the checklist below
                    before touching live equipment.
                  </p>
                ) : (
                  <ul className="findings-list">
                    {findings.map((finding, index) => {
                      const level =
                        finding.level === 'danger' ? 'danger' : 'warning'
                      return (
                        <li
                          key={`${finding.rule || 'finding'}-${index}`}
                          className={`finding-item finding-item--${level}`}
                        >
                          <div className="finding-top-row">
                            <span
                              className={`finding-badge finding-badge--${level}`}
                            >
                              <StatusIcon status={level} size={14} />
                              <span>{level.toUpperCase()}</span>
                            </span>
                            {finding.rule && (
                              <span className="finding-rule-code">
                                {finding.rule}
                              </span>
                            )}
                          </div>

                          <div className="finding-explain-grid">
                            <p className="finding-detail">
                              <strong>What it is:</strong>{' '}
                              {finding.what || finding.message}
                            </p>
                            {finding.why && (
                              <p className="finding-detail finding-detail--why">
                                <strong>Why it is dangerous:</strong>{' '}
                                {finding.why}
                              </p>
                            )}
                            <p className="finding-detail finding-detail--fix">
                              <strong>What to check / correct:</strong>{' '}
                              {finding.fix}
                            </p>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>

              {checklist.length > 0 && (
                <section className="panel" aria-labelledby="checklist-heading">
                  <div className="checklist-header-row">
                    <div>
                      <span className="panel-eyebrow">
                        Tailored to Job, Specs &amp; Hazards
                      </span>
                      <h2
                        id="checklist-heading"
                        className="section-heading checklist-heading"
                      >
                        Pre-work checklist
                      </h2>
                    </div>
                    <span className="checklist-progress-pill">
                      {completedCount} / {checklist.length} done
                    </span>
                  </div>
                  <ul className="checklist-list">
                    {checklist.map((item) => {
                      const isChecked = Boolean(checkedItems[item.id])
                      return (
                        <li
                          key={item.id}
                          className={`checklist-item ${item.critical ? 'checklist-item--critical' : ''}`}
                        >
                          <label className="checklist-label">
                            <input
                              type="checkbox"
                              className="checklist-checkbox sr-only"
                              checked={isChecked}
                              disabled={isChecked}
                              onChange={() => toggleChecklistItem(item.id)}
                            />
                            <span
                              className={`checklist-check-box ${isChecked ? 'checklist-check-box--checked' : ''}`}
                              aria-hidden="true"
                            >
                              {isChecked && (
                                <img
                                  src={tickIcon}
                                  alt=""
                                  className="checklist-tick-img"
                                />
                              )}
                            </span>
                            <div className="checklist-content">
                              <span
                                className={
                                  isChecked ? 'checklist-text--done' : undefined
                                }
                              >
                                {item.text}
                              </span>
                              <span
                                className={`checklist-category ${item.critical ? 'checklist-category--critical' : ''}`}
                              >
                                {item.category}
                              </span>
                            </div>
                          </label>
                        </li>
                      )
                    })}
                  </ul>
                </section>
              )}

              <ExtractionConfidenceCard confidence={result.confidence} />

              <EvidenceExtractionPanel
                draftExtracted={draftExtracted}
                sources={result.sources}
                correctedFields={allCorrectedFields}
                hasPendingEdits={hasPendingEdits}
                isEvaluating={isEvaluating}
                keepCorrectionsOnAnalyze={keepCorrectionsOnAnalyze}
                onToggleKeepCorrections={setKeepCorrectionsOnAnalyze}
                onFieldChange={handleDraftFieldChange}
                onApplyCorrections={handleApplyCorrections}
              />

              {result.disclaimer && (
                <aside
                  className="disclaimer-box"
                  aria-label="Safety disclaimer"
                >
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
