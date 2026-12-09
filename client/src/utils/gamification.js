const STORAGE_KEY = 'spark_warden_safety_profile_v1'
export const COUPON_THRESHOLD = 100
export const COUPON_CODE = 'SPARKWARDEN-40OFF'

export const TRUST_LEVELS = [
  { level: 1, minScore: 0, title: 'Probationary Tech', badge: 'L1' },
  { level: 2, minScore: 40, title: 'Safety Apprentice', badge: 'L2' },
  { level: 3, minScore: 60, title: 'Reliable Journeyman', badge: 'L3' },
  { level: 4, minScore: 75, title: 'Senior Guardian', badge: 'L4' },
  { level: 5, minScore: 90, title: 'Master Spark Warden', badge: 'L5' },
]

export function getTrustLevel(score) {
  let current = TRUST_LEVELS[0]
  for (const tier of TRUST_LEVELS) {
    if (score >= tier.minScore) current = tier
  }
  return current
}

/**
 * Computes Trust Score (0-100) completely independently of reward points.
 * Evaluates consistent and responsible safety habits over recent runs.
 */
export function calculateTrustScore(profile) {
  const runs = Array.isArray(profile?.recentRuns) ? profile.recentRuns : []
  if (runs.length === 0) {
    return {
      score: 50,
      factors: {
        completionRate: null,
        proceduralRate: null,
        verificationRate: null,
        safeStreak: 0,
        rushedCount: 0,
        abandonedCount: 0,
      },
    }
  }

  const total = runs.length
  const maturity = Math.min(1, total / 5)

  const nonRushedCompleted = runs.filter((r) => r.checklistCompleted && !r.rushed).length
  const proceduralCompliant = runs.filter(
    (r) => r.hadLoto && r.hadTestDead && r.hadCapSafety
  ).length
  const verifiedRuns = runs.filter((r) => r.hadPhoto || r.hadManualVerification).length
  const rushedCount = runs.filter((r) => r.rushed).length
  const abandonedCount = runs.filter((r) => r.abandoned).length

  const completionRate = nonRushedCompleted / total
  const proceduralRate = proceduralCompliant / total
  const verificationRate = verifiedRuns / total

  const streak = Math.max(0, Number(profile?.safeStreak) || 0)
  const streakBonus = Math.min(10, streak * 2)

  // Baseline 50; consistent safe habits raise toward 100 over time, risky habits lower it.
  let score = 50
  score += Math.round(completionRate * 22 * maturity)
  score += Math.round(proceduralRate * 16 * maturity)
  score += Math.round(verificationRate * 10 * maturity)
  score += streakBonus

  if (total >= 2 && proceduralRate < 0.5) {
    score -= Math.round((0.5 - proceduralRate) * 20 * maturity)
  }
  score -= Math.min(18, rushedCount * 6)
  score -= Math.min(12, abandonedCount * 4)

  return {
    score: Math.max(0, Math.min(100, score)),
    factors: {
      completionRate: Math.round(completionRate * 100),
      proceduralRate: Math.round(proceduralRate * 100),
      verificationRate: Math.round(verificationRate * 100),
      safeStreak: streak,
      rushedCount,
      abandonedCount,
    },
  }
}

export function createInitialProfile() {
  return {
    version: 1,
    points: 0,
    checklistsCompleted: 0,
    couponUnlocked: false,
    couponCode: null,
    awardedRunIds: [],
    safeStreak: 0,
    recentRuns: [],
    lastUpdated: null,
  }
}

export function loadSafetyProfile() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return createInitialProfile()
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return createInitialProfile()
    return {
      ...createInitialProfile(),
      ...parsed,
      awardedRunIds: Array.isArray(parsed.awardedRunIds) ? parsed.awardedRunIds.slice(-40) : [],
      recentRuns: Array.isArray(parsed.recentRuns) ? parsed.recentRuns.slice(-12) : [],
    }
  } catch {
    return createInitialProfile()
  }
}

export function saveSafetyProfile(profile) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(profile))
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function resetSafetyProfile() {
  const fresh = createInitialProfile()
  saveSafetyProfile(fresh)
  return fresh
}

export function buildRunBehaviorSnapshot({
  runId,
  result,
  hasPhoto,
  hasManualVerification,
}) {
  const findings = Array.isArray(result?.findings) ? result.findings : []
  const ruleSet = new Set(findings.map((f) => f.rule))
  return {
    id: runId,
    timestamp: Date.now(),
    hadLoto: !ruleSet.has('NO_LOTO'),
    hadTestDead: !ruleSet.has('NO_TEST_DEAD'),
    hadCapSafety: !ruleSet.has('NO_CAP_DISCHARGE'),
    hadPhoto: Boolean(hasPhoto),
    hadManualVerification: Boolean(hasManualVerification),
    checklistCompleted: false,
    rushed: false,
    abandoned: false,
  }
}

export function recordNewAnalysisRun(profile, snapshot) {
  const prevRuns = Array.isArray(profile.recentRuns) ? [...profile.recentRuns] : []
  let nextStreak = profile.safeStreak || 0

  // If the previous run never had its checklist completed, mark it as abandoned for trust tracking
  if (prevRuns.length > 0) {
    const lastIdx = prevRuns.length - 1
    if (!prevRuns[lastIdx].checklistCompleted && !prevRuns[lastIdx].abandoned) {
      prevRuns[lastIdx] = { ...prevRuns[lastIdx], abandoned: true }
      nextStreak = 0
    }
  }

  const updatedRuns = [...prevRuns, snapshot].slice(-12)
  const next = {
    ...profile,
    safeStreak: nextStreak,
    recentRuns: updatedRuns,
    lastUpdated: Date.now(),
  }
  saveSafetyProfile(next)
  return next
}

export function updateRunVerificationBehavior(profile, runId, { result, hasManualVerification }) {
  const prevRuns = Array.isArray(profile.recentRuns) ? profile.recentRuns : []
  const idx = prevRuns.findIndex((r) => r.id === runId)
  if (idx === -1) return profile

  const findings = Array.isArray(result?.findings) ? result.findings : []
  const ruleSet = new Set(findings.map((f) => f.rule))

  const updated = [...prevRuns]
  updated[idx] = {
    ...updated[idx],
    hadLoto: !ruleSet.has('NO_LOTO'),
    hadTestDead: !ruleSet.has('NO_TEST_DEAD'),
    hadCapSafety: !ruleSet.has('NO_CAP_DISCHARGE'),
    hadManualVerification: updated[idx].hadManualVerification || Boolean(hasManualVerification),
  }

  const next = { ...profile, recentRuns: updated, lastUpdated: Date.now() }
  saveSafetyProfile(next)
  return next
}

export function computeChecklistPoints({ result, hasPhoto, hasManualVerification }) {
  let pts = 10
  if (hasPhoto) pts += 2
  if (hasManualVerification) pts += 2
  if (result?.status === 'danger') pts += 3
  else if (result?.status === 'warning') pts += 1
  return pts
}

export function recordChecklistCompletion(
  profile,
  { runId, result, hasPhoto, hasManualVerification, elapsedMs, itemCount }
) {
  if (!runId) return { profile, pointsAwarded: 0, newlyUnlockedCoupon: false, wasRushed: false }
  if (profile.awardedRunIds.includes(runId)) {
    return { profile, pointsAwarded: 0, newlyUnlockedCoupon: false, wasRushed: false }
  }

  // Detect unrealistically fast speed-clicking across 4+ checklist items
  const wasRushed = itemCount >= 4 && typeof elapsedMs === 'number' && elapsedMs < 1500
  const pointsAwarded = computeChecklistPoints({ result, hasPhoto, hasManualVerification })
  const nextPoints = (profile.points || 0) + pointsAwarded
  const newlyUnlockedCoupon = !profile.couponUnlocked && nextPoints >= COUPON_THRESHOLD

  const prevRuns = Array.isArray(profile.recentRuns) ? [...profile.recentRuns] : []
  const idx = prevRuns.findIndex((r) => r.id === runId)
  if (idx !== -1) {
    prevRuns[idx] = {
      ...prevRuns[idx],
      checklistCompleted: true,
      rushed: wasRushed,
      abandoned: false,
      hadManualVerification: prevRuns[idx].hadManualVerification || Boolean(hasManualVerification),
    }
  }

  const runCompliant =
    idx !== -1
      ? prevRuns[idx].hadLoto && prevRuns[idx].hadTestDead && prevRuns[idx].hadCapSafety
      : true

  const nextStreak = wasRushed
    ? 0
    : runCompliant
      ? (profile.safeStreak || 0) + 1
      : profile.safeStreak || 0

  const next = {
    ...profile,
    points: nextPoints,
    checklistsCompleted: (profile.checklistsCompleted || 0) + 1,
    couponUnlocked: profile.couponUnlocked || nextPoints >= COUPON_THRESHOLD,
    couponCode: profile.couponUnlocked || nextPoints >= COUPON_THRESHOLD ? COUPON_CODE : null,
    awardedRunIds: [...profile.awardedRunIds, runId].slice(-40),
    safeStreak: nextStreak,
    recentRuns: prevRuns,
    lastUpdated: Date.now(),
  }

  saveSafetyProfile(next)
  return { profile: next, pointsAwarded, newlyUnlockedCoupon, wasRushed }
}
