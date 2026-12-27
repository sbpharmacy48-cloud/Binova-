import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { toast } from 'react-hot-toast'
import { activateInvestment, fetchInvestmentData, subscribeInvestment } from '../../services/investment/investments'
import AppPageHeader from '../../components/common/AppPageHeader'
import { MaturityCountdown } from '../../components/investments/MaturityCountdown'
import {
  UNIFIED_INVESTMENT_DURATION_DAYS,
  calculateInvestmentReturns,
  calculateMaturityProgress,
  formatInvestmentRange,
  isInvestmentAmountInRange,
} from '../../utils/investment'
import {
  Bell,
  Check,
  ChevronRight,
  CircleDollarSign,
  Gem,
  Gift,
  LockKeyhole,
  Plus,
  Sparkles,
  TrendingUp,
  WalletCards,
  X,
} from 'lucide-react'
import './InvestmentPage.css'

const iconMap = { 'circle-dollar-sign': CircleDollarSign, 'trending-up': TrendingUp, 'bar-chart-3': TrendingUp, 'wallet-cards': WalletCards, gem: Gem, sparkles: Sparkles, crown: Gift }
const toneNames = ['starter', 'silver', 'gold', 'diamond', 'platinum', 'vip']

function PlanCard({ plan, onInvest }) {
  const Icon = plan.icon
  return (
    <motion.article className={`plan-card plan-${plan.tone}`} initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }} whileHover={{ y: -4 }}>
      <div className="plan-card-top"><span className={`plan-icon ${plan.tone}`}><Icon size={19} /></span>{plan.badge && <span className="plan-badge">{plan.badge}</span>}</div>
      <h3>{plan.name} <span>plan</span></h3><p className="plan-description">{plan.description}</p>
      <div className="plan-range"><span>Investment range</span><strong>{formatInvestmentRange(plan.min, plan.max, plan.maximumExclusive)}</strong></div>
      <div className="plan-facts"><div><span>Duration</span><strong>{plan.duration} days</strong></div><div><span>Net profit</span><strong className="plan-profit">{plan.totalLabel}</strong></div><div><span>Maturity payout</span><strong>{plan.payoutLabel}</strong></div></div>
      <div className="plan-meta"><span><b className={`risk-dot risk-${plan.risk.toLowerCase()}`} />{plan.risk} risk</span><span>{plan.badge || 'Single payout at 7D maturity'}</span></div>
      <div className="plan-progress"><span><i style={{ width: `${Math.min(92, Math.max(24, plan.total * 0.85))}%` }} /></span><small>Matures after {plan.duration} days</small></div>
      <motion.button className="invest-button" whileTap={{ scale: 0.97 }} onClick={() => onInvest(plan)}>Invest now <ChevronRight size={15} /></motion.button>
    </motion.article>
  )
}

function InvestmentSheet({ plan, onClose }) {
  const PlanIcon = plan.icon
  const [amount, setAmount] = useState(plan.min)
  const [agreed, setAgreed] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const enteredAmount = Number(amount)
  const amountNumber = Number.isFinite(enteredAmount) ? Math.max(enteredAmount, 0) : 0
  const { totalProfit, totalReturn, durationDays } = calculateInvestmentReturns(
    amountNumber,
    plan.daily,
    UNIFIED_INVESTMENT_DURATION_DAYS,
    plan.estimated_return,
  )
  const validAmount = isInvestmentAmountInRange(amount, plan.min, plan.max, plan.maximumExclusive)
  const maximumAmount = plan.maximumExclusive ? Number((plan.max - 0.01).toFixed(2)) : plan.max
  const quickAmounts = [...new Set([
    plan.min,
    Number(((plan.min + maximumAmount) / 2).toFixed(2)),
    maximumAmount,
  ])]

  async function confirmInvestment() {
    setSubmitting(true)
    try {
      await activateInvestment({ planId: plan.id, amount: amountNumber })
      toast.success(`Investment activated. Matures in ${UNIFIED_INVESTMENT_DURATION_DAYS} days.`)
      onClose()
    } catch (error) {
      toast.error(error.message || 'Unable to activate investment')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <motion.div className="sheet-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.section className="investment-sheet" initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', damping: 28, stiffness: 280 }} onClick={(event) => event.stopPropagation()} role="dialog" aria-modal="true" aria-label={`${plan.name} investment`}>
        <div className="sheet-handle" /><header className="sheet-header"><div><p className="overline">YOUR NEXT MOVE</p><h2>Invest in {plan.name}</h2></div><button className="sheet-close" onClick={onClose} aria-label="Close investment sheet"><X size={18} /></button></header>
        <div className="sheet-plan-summary"><span className={`plan-icon ${plan.tone}`}><PlanIcon size={19} /></span><div><strong>{plan.description}</strong><span>{formatInvestmentRange(plan.min, plan.max, plan.maximumExclusive)} · {durationDays} days · single maturity payout</span></div><LockKeyhole size={15} /></div>
        <div className="sheet-field"><label htmlFor="investment-amount">Investment amount</label><div className="amount-input"><span>$</span><input id="investment-amount" type="number" min={plan.min} max={maximumAmount} step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} /><span>USD</span></div><small>Available balance: ${Number(plan.availableBalance || 0).toFixed(2)}</small></div>
        <div className="quick-amounts">{quickAmounts.map((quickAmount, index) => <button key={quickAmount} onClick={() => setAmount(quickAmount)}>{index === quickAmounts.length - 1 ? 'MAX' : `$${quickAmount.toLocaleString()}`}</button>)}</div>
        <div className="sheet-results"><div><span>Initial wallet deduction</span><strong>-${amountNumber.toFixed(2)}</strong></div><div><span>Net profit at maturity</span><strong>+${totalProfit.toFixed(2)}</strong></div><div><span>Total payout after {durationDays} days</span><strong>${totalReturn.toFixed(2)}</strong></div></div>
        <div className="sheet-progress"><div><span>Maturity return target</span><strong>{plan.totalLabel} profit ({plan.payoutLabel} total)</strong></div><span><i style={{ width: `${Math.min(94, Math.max(24, plan.total * 0.85))}%` }} /></span></div>
        <p className="investment-estimate-note">Your investment amount is deducted immediately and matures exactly {durationDays} days after activation. Principal and profit are credited together once at maturity.</p>
        <label className="terms-check"><input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} /><span>{agreed ? <Check size={12} /> : null}</span>I understand the plan terms and risk.</label>
        <button className="confirm-button" disabled={!agreed || !validAmount || submitting} onClick={confirmInvestment}>{submitting ? 'Activating...' : <><Plus size={17} /> Confirm investment <ChevronRight size={16} /></>}</button>
      </motion.section>
    </motion.div>
  )
}

function InvestmentPage() {
  const navigate = useNavigate()
  const [filter, setFilter] = useState('All')
  const [positionFilter, setPositionFilter] = useState('all')
  const [selectedPlan, setSelectedPlan] = useState(null)
  const [plans, setPlans] = useState([])
  const [investments, setInvestments] = useState([])
  const [wallet, setWallet] = useState(null)
  const [profile, setProfile] = useState(null)
  const [unreadNotifications, setUnreadNotifications] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const load = async () => { setLoading(true); setError(''); try { const data = await fetchInvestmentData(); const normalized = data.plans.map((plan, index) => { const daily = Number(plan.daily_profit_percentage || 0); const duration = UNIFIED_INVESTMENT_DURATION_DAYS; const returns = calculateInvestmentReturns(1, daily, duration, plan.estimated_return); const total = returns.returnPercentage; const payoutMultiplier = returns.totalReturn; return { ...plan, min: Number(plan.minimum_deposit), max: Number(plan.maximum_deposit), maximumExclusive: index < data.plans.length - 1, duration, daily, total, totalLabel: `${total.toFixed(0)}%`, payoutLabel: `${payoutMultiplier.toFixed(2).replace(/\.00$/, '')}x`, risk: plan.risk_level || 'balanced', tone: toneNames[index % toneNames.length], icon: iconMap[plan.icon] || Sparkles, badge: plan.badge || '', category: plan.name, description: plan.description || '', availableBalance: Number(data.wallet?.main_balance || 0) } }); setPlans(normalized); setInvestments(data.investments || []); setWallet(data.wallet); setProfile(data.profile || null); setUnreadNotifications(data.unreadNotifications || 0) } catch (caught) { setError(caught.message || 'Unable to load investment plans') } finally { setLoading(false) } }
  useEffect(() => { const timer = window.setTimeout(() => load(), 0); let unsubscribe; try { unsubscribe = subscribeInvestment(load) } catch { unsubscribe = undefined } return () => { window.clearTimeout(timer); unsubscribe?.() } }, [])
  const filters = ['All', ...plans.map((plan) => plan.name)]
  const filteredPlans = useMemo(() => filter === 'All' ? plans : plans.filter((plan) => plan.category === filter), [filter, plans])
  const planMap = useMemo(() => new Map(plans.map((plan) => [plan.id, plan])), [plans])
  const visibleInvestments = useMemo(() => positionFilter === 'all' ? investments : investments.filter((item) => item.status === positionFilter), [investments, positionFilter])
  const profileInitial = (profile?.full_name || 'U').trim().slice(0, 1).toUpperCase() || 'U'

  return (
    <main className="investment-shell">
      <div className="invest-orb invest-orb-one" /><div className="invest-orb invest-orb-two" /><div className="invest-particle invest-particle-one" /><div className="invest-particle invest-particle-two" />
      <AppPageHeader subtitle="Investment plans" onBack={() => navigate('/dashboard')} actions={<><button type="button" onClick={() => navigate('/notifications')} aria-label="Notifications"><Bell size={18} />{unreadNotifications > 0 && <i>{unreadNotifications > 99 ? '99+' : unreadNotifications}</i>}</button><button type="button" className="profile-dot" onClick={() => navigate('/profile')} aria-label="Open profile">{profile?.avatar_url ? <img src={profile.avatar_url} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} /> : profileInitial}</button></>} />
      <section className="investment-intro page-enter"><p className="overline">GROW WITH INTENTION</p><h1>Make your money<br /><em>work beautifully.</em></h1><p>Thoughtful plans for every stage of your wealth journey.</p></section>
      <section className="available-card"><div className="available-glow" /><div className="available-head"><span className="wallet-symbol"><WalletCards size={18} /></span><div><p>Wallet balance</p><strong>Available balance</strong></div><button aria-label="Wallet details" onClick={() => navigate('/wallet')}><ChevronRight size={16} /></button></div><div className="available-bottom"><strong>${Number(wallet?.main_balance || 0).toFixed(2)}</strong><button onClick={() => navigate('/deposit')}>Deposit <Plus size={15} /></button></div><div className="wallet-animation"><span /><span /><span /><span /><span /></div></section>
      <section className="plans-section"><div className="plans-heading"><div><p className="overline">CURATED PORTFOLIOS</p><h2>Choose your level</h2></div><span className="plan-count">{filteredPlans.length} plans</span></div><div className="filter-row">{filters.map((item) => <button key={item} className={filter === item ? 'active' : ''} onClick={() => setFilter(item)}>{item}</button>)}</div>{loading ? <div className="plans-list"><div className="plan-card skeleton-card" /><div className="plan-card skeleton-card" /></div> : error ? <div className="history-empty">{error} <button onClick={load}>Retry</button></div> : <div className="plans-list">{filteredPlans.map((plan) => <PlanCard key={plan.id} plan={plan} onInvest={setSelectedPlan} />)}</div>}</section>
      <section className="positions-section"><div className="plans-heading"><div><p className="overline">MY POSITIONS</p><h2>7-day portfolio</h2></div><span className="plan-count">{visibleInvestments.length} total</span></div><div className="filter-row">{[['all', 'All'], ['active', 'Active'], ['completed', 'Completed']].map(([key, label]) => <button key={key} className={positionFilter === key ? 'active' : ''} onClick={() => setPositionFilter(key)}>{label}</button>)}</div>{visibleInvestments.length ? <div className="positions-list">{visibleInvestments.map((item) => { const principal = Number(item.amount || 0); const expectedProfit = Number(item.expected_return || 0); const totalPayout = principal + expectedProfit; const progress = item.status === 'completed' ? 100 : calculateMaturityProgress(item.start_date, item.end_date); return <article className="position-card" key={item.id}><div className="position-card-head"><div><strong>{planMap.get(item.plan_id)?.name || 'Investment plan'}</strong><small>{item.end_date ? `${item.status === 'completed' ? 'Matured' : 'Matures'} ${new Date(item.end_date).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : '7-day maturity'}</small></div><MaturityCountdown endDate={item.end_date} status={item.status} compact /></div><div className="position-card-metrics"><div><span>Invested</span><strong>${principal.toFixed(2)}</strong></div><div><span>Net profit</span><strong>+${expectedProfit.toFixed(2)}</strong></div><div><span>Total payout</span><strong>${totalPayout.toFixed(2)}</strong></div></div><div className="position-progress"><i style={{ width: `${progress}%` }} /></div></article> })}</div> : <div className="positions-empty">No {positionFilter === 'all' ? '' : `${positionFilter} `}investments yet.</div>}</section>
      <AnimatePresence>{selectedPlan && <InvestmentSheet plan={selectedPlan} onClose={() => setSelectedPlan(null)} />}</AnimatePresence>
    </main>
  )
}

export { InvestmentPage }