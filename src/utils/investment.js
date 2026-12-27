export const UNIFIED_INVESTMENT_DURATION_DAYS = 7

const MS_PER_DAY = 24 * 60 * 60 * 1000

function formatAmount(value) {
  return Number(value).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })
}

export function isInvestmentAmountInRange(amount, minimum, maximum, maximumExclusive) {
  const value = Number(amount)
  return Number.isFinite(value)
    && value >= minimum
    && (maximumExclusive ? value < maximum : value <= maximum)
}

export function calculateInvestmentReturns(
  amount,
  dailyProfitPercentage = 0,
  durationDays = UNIFIED_INVESTMENT_DURATION_DAYS,
  estimatedReturnPercentage = null,
) {
  const principal = Number(amount)
  const dailyRate = Number(dailyProfitPercentage ?? 0)
  const requestedDays = Number(durationDays ?? UNIFIED_INVESTMENT_DURATION_DAYS)
  const hasEstimatedReturn = estimatedReturnPercentage !== null
    && estimatedReturnPercentage !== undefined
    && estimatedReturnPercentage !== ''
  const targetReturnPct = hasEstimatedReturn ? Number(estimatedReturnPercentage) : null

  if (
    !Number.isFinite(principal) || principal < 0
    || !Number.isFinite(dailyRate) || dailyRate < 0
    || !Number.isFinite(requestedDays) || requestedDays < 0
    || (targetReturnPct !== null && (!Number.isFinite(targetReturnPct) || targetReturnPct < 0))
  ) {
    throw new RangeError('Investment return inputs must be finite non-negative numbers.')
  }

  const effectiveDuration = UNIFIED_INVESTMENT_DURATION_DAYS
  const totalProfit = targetReturnPct !== null
    ? principal * targetReturnPct / 100
    : principal * dailyRate * effectiveDuration / 100
  const returnPercentage = targetReturnPct !== null
    ? targetReturnPct
    : dailyRate * effectiveDuration
  const dailyProfit = effectiveDuration > 0 ? totalProfit / effectiveDuration : 0

  return {
    durationDays: effectiveDuration,
    dailyProfit,
    totalProfit,
    totalReturn: principal + totalProfit,
    returnPercentage,
  }
}

export function calculateInvestmentMaturityDate(startDate) {
  const start = startDate instanceof Date ? startDate : new Date(startDate)
  if (Number.isNaN(start.getTime())) {
    throw new RangeError('Investment start date must be a valid date.')
  }
  return new Date(start.getTime() + UNIFIED_INVESTMENT_DURATION_DAYS * MS_PER_DAY)
}

export function calculateMaturityProgress(startDate, endDate, now = new Date()) {
  const startMs = new Date(startDate).getTime()
  const endMs = endDate ? new Date(endDate).getTime() : startMs + UNIFIED_INVESTMENT_DURATION_DAYS * MS_PER_DAY
  const nowMs = new Date(now).getTime()
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return 0
  const ratio = (nowMs - startMs) / (endMs - startMs)
  return Math.max(0, Math.min(100, Math.round(ratio * 100)))
}

export function formatMaturityCountdown(endDate, now = new Date()) {
  const endMs = new Date(endDate).getTime()
  const nowMs = new Date(now).getTime()
  if (!Number.isFinite(endMs) || !Number.isFinite(nowMs)) {
    return {
      isMatured: false,
      remainingMs: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      label: '7-day term',
    }
  }

  const remainingMs = Math.max(0, endMs - nowMs)
  if (remainingMs <= 0) {
    return {
      isMatured: true,
      remainingMs: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      label: 'Matured',
    }
  }

  const totalSeconds = Math.floor(remainingMs / 1000)
  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor((totalSeconds % 86400) / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const pad = (value) => String(value).padStart(2, '0')

  const label = days > 0
    ? `${days}d ${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`
    : hours > 0
      ? `${hours}h ${pad(minutes)}m ${pad(seconds)}s`
      : `${pad(minutes)}m ${pad(seconds)}s`

  return { isMatured: false, remainingMs, days, hours, minutes, seconds, label }
}

export function calculateRemainingMaturityPayout({
  principal,
  expectedProfit,
  alreadyCreditedProfit = 0,
  principalAlreadyReturned = false,
}) {
  const safePrincipal = Number(principal)
  const safeExpectedProfit = Number(expectedProfit)
  const safeCreditedProfit = Number(alreadyCreditedProfit)
  if (
    !Number.isFinite(safePrincipal) || safePrincipal < 0
    || !Number.isFinite(safeExpectedProfit) || safeExpectedProfit < 0
    || !Number.isFinite(safeCreditedProfit) || safeCreditedProfit < 0
  ) {
    throw new RangeError('Maturity payout inputs must be finite non-negative numbers.')
  }
  const principalToReturn = principalAlreadyReturned ? 0 : safePrincipal
  const remainingProfit = Math.max(safeExpectedProfit - safeCreditedProfit, 0)
  return {
    principalToReturn,
    remainingProfit,
    totalPayout: principalToReturn + remainingProfit,
  }
}

export function formatInvestmentRange(minimum, maximum, maximumExclusive) {
  const first = `$${formatAmount(minimum)}`
  const last = `$${formatAmount(maximum)}`
  return maximumExclusive ? `${first} to under ${last}` : `${first} to ${last}`
}
