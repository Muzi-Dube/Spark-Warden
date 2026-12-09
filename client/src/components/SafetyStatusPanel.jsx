import { useState } from 'react'
import medalIcon from '../assets/medal-svgrepo-com.svg'
import tickIcon from '../assets/tick-svgrepo-com(1).svg'
import {
  COUPON_CODE,
  COUPON_THRESHOLD,
  calculateTrustScore,
  getTrustLevel,
} from '../utils/gamification'

export default function SafetyStatusPanel({
  profile,
  recentRewardToast,
  onResetProfile,
}) {
  const [isExpanded, setIsExpanded] = useState(false)
  const [copiedCoupon, setCopiedCoupon] = useState(false)

  const points = profile?.points || 0
  const progressPoints = Math.min(COUPON_THRESHOLD, points)
  const progressPct = Math.round((progressPoints / COUPON_THRESHOLD) * 100)
  const couponUnlocked = Boolean(profile?.couponUnlocked || points >= COUPON_THRESHOLD)

  const { score: trustScore, factors } = calculateTrustScore(profile)
  const levelInfo = getTrustLevel(trustScore)

  async function handleCopyCoupon() {
    try {
      await navigator.clipboard.writeText(COUPON_CODE)
      setCopiedCoupon(true)
      window.setTimeout(() => setCopiedCoupon(false), 2000)
    } catch {
      setCopiedCoupon(false)
    }
  }

  return (
    <section className="safety-status-strip" aria-label="Safety trust level and points progress">
      <div className="safety-status-summary">
        <div className="trust-summary-group">
          <span className="level-badge" title={`Level ${levelInfo.level}: ${levelInfo.title}`}>
            <img src={medalIcon} alt="" className="level-medal-img" aria-hidden="true" />
            <span>{levelInfo.badge}</span>
          </span>
          <div className="trust-meta">
            <div className="trust-title-row">
              <span className="trust-level-name">
                Lv.{levelInfo.level} · {levelInfo.title}
              </span>
              <span className="trust-score-chip">Trust {trustScore}/100</span>
            </div>
            <span className="trust-subcaption">
              Calculated from safety habits independently of points
            </span>
          </div>
        </div>

        <div className="points-summary-group">
          <div className="points-label-row">
            <span className="points-title">
              Checklist Points: <strong>{points}</strong>
            </span>
            <span className="points-target">
              {couponUnlocked ? (
                <span className="points-unlocked-inline">
                  <img src={tickIcon} alt="" className="inline-tick-img" aria-hidden="true" />
                  <span>40% Coupon Unlocked!</span>
                </span>
              ) : (
                `${progressPoints} / ${COUPON_THRESHOLD} to 40% Off`
              )}
            </span>
          </div>

          <div
            className="points-progress-track"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={COUPON_THRESHOLD}
            aria-valuenow={progressPoints}
            aria-label="Points toward 40% electrical tools discount coupon"
          >
            <div
              className={`points-progress-fill ${couponUnlocked ? 'points-progress-fill--unlocked' : ''}`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <button
          type="button"
          className="btn-pill-secondary pill-surface safety-details-btn"
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded((open) => !open)}
        >
          {isExpanded ? 'Hide Details' : couponUnlocked ? 'View 40% Coupon' : 'Trust & Rewards'}
        </button>
      </div>

      {recentRewardToast && (
        <div className="reward-toast" role="status">
          <img src={tickIcon} alt="" className="inline-tick-img" aria-hidden="true" />
          <span>{recentRewardToast}</span>
        </div>
      )}

      {isExpanded && (
        <div className="safety-status-details">
          <div className="trust-breakdown-section">
            <h3 className="details-subheading">Trust Score Factors (Independent of Points)</h3>
            <p className="details-description">
              Trust reflects consistent, non-rushed safety practices across jobs—never raw point totals.
            </p>
            <dl className="trust-factors-grid">
              <div className="trust-factor-item">
                <dt>Checklist Follow-through</dt>
                <dd>{factors.completionRate === null ? 'No runs yet' : `${factors.completionRate}%`}</dd>
              </div>
              <div className="trust-factor-item">
                <dt>LOTO &amp; Test-Dead Habit</dt>
                <dd>{factors.proceduralRate === null ? 'No runs yet' : `${factors.proceduralRate}%`}</dd>
              </div>
              <div className="trust-factor-item">
                <dt>Photo / Manual Verification</dt>
                <dd>{factors.verificationRate === null ? 'No runs yet' : `${factors.verificationRate}%`}</dd>
              </div>
              <div className="trust-factor-item">
                <dt>Safe Streak</dt>
                <dd>{factors.safeStreak} {factors.safeStreak === 1 ? 'job' : 'jobs'}</dd>
              </div>
            </dl>
            {(factors.rushedCount > 0 || factors.abandonedCount > 0) && (
              <p className="trust-warning-note">
                Recent deductions: {factors.rushedCount > 0 ? `${factors.rushedCount} rushed checklist(s)` : ''}
                {factors.rushedCount > 0 && factors.abandonedCount > 0 ? ' · ' : ''}
                {factors.abandonedCount > 0 ? `${factors.abandonedCount} skipped checklist(s)` : ''}
              </p>
            )}
          </div>

          <div className={`coupon-section ${couponUnlocked ? 'coupon-section--unlocked' : ''}`}>
            <h3 className="details-subheading">
              <img src={medalIcon} alt="" className="inline-medal-img" aria-hidden="true" />
              <span>40% Electrical Tools Discount Coupon (Demo Reward)</span>
            </h3>
            {couponUnlocked ? (
              <>
                <p className="details-description">
                  You reached {COUPON_THRESHOLD} checklist points! Use this hypothetical reward code:
                </p>
                <div className="coupon-code-row">
                  <code className="coupon-code-box">{COUPON_CODE}</code>
                  <button
                    type="button"
                    className="btn-pill-secondary pill-surface"
                    onClick={handleCopyCoupon}
                  >
                    {copiedCoupon ? 'Copied!' : 'Copy Code'}
                  </button>
                </div>
              </>
            ) : (
              <p className="details-description">
                Complete pre-work safety checklists (+10 to +17 pts each) to reach {COUPON_THRESHOLD} points and unlock a hypothetical 40% off electrical tools coupon. Progress is saved locally in this browser.
              </p>
            )}

            <div className="profile-footer-actions">
              <span className="local-storage-note">
                Stored locally for demonstration ({profile.checklistsCompleted || 0} checklists completed).
              </span>
              <button
                type="button"
                className="btn-text-reset"
                onClick={onResetProfile}
              >
                Reset demo progress
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
