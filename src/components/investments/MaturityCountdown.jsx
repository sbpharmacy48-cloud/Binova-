import { useEffect, useState } from 'react'
import { CheckCircle2, Clock3 } from 'lucide-react'
import { formatMaturityCountdown } from '../../utils/investment'
import './MaturityCountdown.css'

export function MaturityCountdown({ endDate, status = 'active', compact = false }) {
  const [now, setNow] = useState(() => Date.now())
  const isCompleted = status === 'completed'
  const countdown = formatMaturityCountdown(endDate, now)
  const matured = isCompleted || countdown.isMatured

  useEffect(() => {
    if (matured || !endDate) return undefined
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [endDate, matured])

  return (
    <span
      className={`maturity-countdown${matured ? ' is-matured' : ''}${compact ? ' is-compact' : ''}`}
      aria-live="off"
    >
      {matured ? <CheckCircle2 size={compact ? 11 : 12} /> : <Clock3 size={compact ? 11 : 12} />}
      <span>{matured ? (isCompleted ? 'Completed' : 'Ready to settle') : `${countdown.label} left`}</span>
    </span>
  )
}
