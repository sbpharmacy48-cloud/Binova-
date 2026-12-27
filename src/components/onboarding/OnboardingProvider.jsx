import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'react-hot-toast'
import { supabase } from '../../services/supabase/client'
import { fetchOnboardingStatus, saveOnboardingStatus } from '../../services/onboarding/onboarding'
import { OnboardingContext } from './OnboardingContext'
import { WelcomeModal } from './WelcomeModal'
import { GuidedTour } from './GuidedTour'
import { TOUR_STEPS } from './tourSteps'
import './Onboarding.css'

function resolveAvailableSteps() {
  if (typeof document === 'undefined') return TOUR_STEPS
  return TOUR_STEPS.filter((step) => !step.target || Boolean(document.querySelector(step.target)))
}

export function OnboardingProvider({ children }) {
  const location = useLocation()
  const navigate = useNavigate()
  const [userId, setUserId] = useState(null)
  const [status, setStatus] = useState('pending')
  const [loading, setLoading] = useState(() => Boolean(supabase))
  const [isWelcomeOpen, setIsWelcomeOpen] = useState(false)
  const [isTourActive, setIsTourActive] = useState(false)
  const [stepIndex, setStepIndex] = useState(0)
  const [activeSteps, setActiveSteps] = useState(TOUR_STEPS)
  const pendingRestartRef = useRef(false)
  const autoOpenedForUserRef = useRef(null)

  // Track authenticated user identity across login, logout, and account switches.
  useEffect(() => {
    if (!supabase) return undefined

    let active = true

    const syncUser = async (session) => {
      const nextUserId = session?.user?.id ?? null
      if (!active) return

      setUserId((prev) => {
        if (prev !== nextUserId) {
          setIsWelcomeOpen(false)
          setIsTourActive(false)
          setStepIndex(0)
          autoOpenedForUserRef.current = null
        }
        return nextUserId
      })

      if (!nextUserId) {
        setStatus('pending')
        setLoading(false)
        return
      }

      setLoading(true)
      const result = await fetchOnboardingStatus(nextUserId)
      if (!active) return
      setStatus(result.status)
      setLoading(false)
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      syncUser(session)
    }).catch(() => {
      if (active) setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      syncUser(session)
    })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  // Auto-launch the welcome modal once per first-time user on /dashboard.
  useEffect(() => {
    if (loading || !userId || location.pathname !== '/dashboard') return undefined

    if (pendingRestartRef.current) {
      pendingRestartRef.current = false
      const timer = window.setTimeout(() => {
        const steps = resolveAvailableSteps()
        setActiveSteps(steps)
        setStepIndex(0)
        setIsWelcomeOpen(false)
        setIsTourActive(true)
      }, 280)
      return () => window.clearTimeout(timer)
    }

    if (status === 'pending' && autoOpenedForUserRef.current !== userId && !isTourActive) {
      autoOpenedForUserRef.current = userId
      const timer = window.setTimeout(() => setIsWelcomeOpen(true), 520)
      return () => window.clearTimeout(timer)
    }

    return undefined
  }, [loading, userId, status, location.pathname, isTourActive])

  // Close overlays cleanly if the user navigates away from the dashboard during the tour.
  useEffect(() => {
    if (location.pathname !== '/dashboard' && !pendingRestartRef.current) {
      setIsWelcomeOpen(false)
      setIsTourActive(false)
    }
  }, [location.pathname])

  const startTour = useCallback(() => {
    setIsWelcomeOpen(false)
    const steps = resolveAvailableSteps()
    setActiveSteps(steps)
    setStepIndex(0)
    setIsTourActive(true)
  }, [])

  const skipOnboarding = useCallback(async () => {
    setIsWelcomeOpen(false)
    setIsTourActive(false)
    setStepIndex(0)
    setStatus('skipped')
    if (userId) await saveOnboardingStatus(userId, 'skipped')
  }, [userId])

  const closeTour = useCallback(async () => {
    setIsTourActive(false)
    setIsWelcomeOpen(false)
    setStepIndex(0)
    setStatus('skipped')
    if (userId) await saveOnboardingStatus(userId, 'skipped')
  }, [userId])

  const finishTour = useCallback(async () => {
    setIsTourActive(false)
    setIsWelcomeOpen(false)
    setStepIndex(0)
    setStatus('completed')
    if (userId) await saveOnboardingStatus(userId, 'completed')
    toast.success('Tour completed! Welcome to Veltrix.')
  }, [userId])

  const nextStep = useCallback(() => {
    setStepIndex((current) => Math.min(activeSteps.length - 1, current + 1))
  }, [activeSteps.length])

  const prevStep = useCallback(() => {
    setStepIndex((current) => Math.max(0, current - 1))
  }, [])

  const restartTour = useCallback(async () => {
    setStatus('pending')
    if (userId) await saveOnboardingStatus(userId, 'pending')
    autoOpenedForUserRef.current = userId

    if (location.pathname !== '/dashboard') {
      pendingRestartRef.current = true
      navigate('/dashboard')
      return
    }

    const steps = resolveAvailableSteps()
    setActiveSteps(steps)
    setStepIndex(0)
    setIsWelcomeOpen(false)
    setIsTourActive(true)
  }, [location.pathname, navigate, userId])

  const value = useMemo(() => ({
    status,
    loading,
    isWelcomeOpen,
    isTourActive,
    stepIndex,
    totalSteps: activeSteps.length,
    startTour,
    restartTour,
    skipOnboarding,
    closeTour,
    finishTour,
    nextStep,
    prevStep,
  }), [
    status,
    loading,
    isWelcomeOpen,
    isTourActive,
    stepIndex,
    activeSteps.length,
    startTour,
    restartTour,
    skipOnboarding,
    closeTour,
    finishTour,
    nextStep,
    prevStep,
  ])

  return (
    <OnboardingContext.Provider value={value}>
      {children}
      <WelcomeModal
        open={isWelcomeOpen}
        onStart={startTour}
        onSkip={skipOnboarding}
      />
      <GuidedTour
        open={isTourActive}
        steps={activeSteps}
        stepIndex={stepIndex}
        onNext={nextStep}
        onPrev={prevStep}
        onSkip={skipOnboarding}
        onClose={closeTour}
        onFinish={finishTour}
      />
    </OnboardingContext.Provider>
  )
}
