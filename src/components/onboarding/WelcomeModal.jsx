import { useEffect, useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Compass, X } from 'lucide-react'

export function WelcomeModal({ open, onStart, onSkip }) {
  const startButtonRef = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const timer = window.setTimeout(() => {
      startButtonRef.current?.focus({ preventScroll: true })
    }, 80)

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onSkip()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [open, onSkip])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="onboarding-welcome-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.24 }}
          onClick={onSkip}
        >
          <motion.section
            className="onboarding-welcome-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="onboarding-welcome-title"
            aria-describedby="onboarding-welcome-desc"
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 280, damping: 26 }}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="onboarding-welcome-glow" aria-hidden="true" />
            <button
              type="button"
              className="tour-close-button onboarding-welcome-close"
              onClick={onSkip}
              aria-label="Skip welcome modal"
            >
              <X size={17} />
            </button>

            <div className="onboarding-welcome-icon" aria-hidden="true">
              <img src="/veltrix-mark.svg" alt="" />
              <span><Compass size={13} /></span>
            </div>

            <p className="onboarding-welcome-eyebrow">FIRST-TIME GUIDE</p>
            <h2 id="onboarding-welcome-title">Welcome to Veltrix!</h2>
            <p id="onboarding-welcome-desc">
              Your journey starts here. Let&apos;s take a quick tour to help you understand your dashboard and explore the platform.
            </p>

            <div className="onboarding-welcome-highlights" aria-hidden="true">
              <span>Dashboard</span>
              <span>7D Plans</span>
              <span>Referrals</span>
              <span>Live Markets</span>
            </div>

            <div className="onboarding-welcome-actions">
              <button
                ref={startButtonRef}
                type="button"
                className="tour-primary-button onboarding-start-btn"
                onClick={onStart}
              >
                <span>Start Tour</span>
                <ArrowRight size={16} />
              </button>
              <button
                type="button"
                className="tour-secondary-button onboarding-skip-btn"
                onClick={onSkip}
              >
                Skip for Now
              </button>
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
