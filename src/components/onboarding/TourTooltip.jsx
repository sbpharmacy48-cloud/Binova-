import { useEffect, useRef } from 'react'
import { motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, CheckCircle2, Sparkles, X } from 'lucide-react'
import { TourProgress } from './TourProgress'

export function TourTooltip({
  step,
  stepIndex,
  totalSteps,
  position,
  onNext,
  onPrev,
  onSkip,
  onClose,
  onFinish,
}) {
  const isFirst = stepIndex === 0
  const isLast = stepIndex === totalSteps - 1 || Boolean(step.isCompletion)
  const primaryButtonRef = useRef(null)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      primaryButtonRef.current?.focus({ preventScroll: true })
    }, 60)
    return () => window.clearTimeout(timer)
  }, [step.id])

  return (
    <motion.section
      key={step.id}
      className={`tour-tooltip${position.placement === 'center' ? ' is-centered' : ''}`}
      style={{
        width: `${position.width}px`,
        top: `${position.top}px`,
        left: `${position.left}px`,
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`tour-title-${step.id}`}
      aria-describedby={`tour-desc-${step.id}`}
      aria-live="polite"
      initial={{ opacity: 0, y: position.placement === 'top' ? 10 : -10, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 8, scale: 0.97 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
    >
      <div className="tour-tooltip-head">
        <span className="tour-step-badge">
          {isLast ? <CheckCircle2 size={12} /> : <Sparkles size={12} />}
          {step.badge}
        </span>
        <button
          type="button"
          className="tour-close-button"
          onClick={onClose}
          aria-label="Close tour"
        >
          <X size={16} />
        </button>
      </div>

      <h3 id={`tour-title-${step.id}`} className="tour-tooltip-title">
        {step.title}
      </h3>
      <p id={`tour-desc-${step.id}`} className="tour-tooltip-copy">
        {step.description}
      </p>

      <TourProgress currentIndex={stepIndex} totalSteps={totalSteps} />

      <div className="tour-tooltip-actions">
        {!isLast ? (
          <button
            type="button"
            className="tour-text-action"
            onClick={onSkip}
          >
            Skip
          </button>
        ) : (
          <span className="tour-spacer" />
        )}

        <div className="tour-nav-buttons">
          {!isFirst && (
            <button
              type="button"
              className="tour-secondary-button"
              onClick={onPrev}
              aria-label="Previous step"
            >
              <ArrowLeft size={14} />
              <span>Previous</span>
            </button>
          )}
          <button
            ref={primaryButtonRef}
            type="button"
            className="tour-primary-button"
            onClick={isLast ? onFinish : onNext}
          >
            <span>{isLast ? 'Finish Tour' : 'Next'}</span>
            {!isLast && <ArrowRight size={14} />}
          </button>
        </div>
      </div>
    </motion.section>
  )
}
