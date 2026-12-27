import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import { TourOverlay } from './TourOverlay'
import { TourTooltip } from './TourTooltip'
import { computeTooltipPosition } from './tourSteps'

function readTargetRect(selector) {
  if (!selector || typeof document === 'undefined') return null
  const element = document.querySelector(selector)
  if (!element) return null
  const rect = element.getBoundingClientRect()
  if (rect.width === 0 && rect.height === 0) return null
  return {
    top: rect.top,
    left: rect.left,
    right: rect.right,
    bottom: rect.bottom,
    width: rect.width,
    height: rect.height,
  }
}

export function GuidedTour({
  open,
  steps,
  stepIndex,
  onNext,
  onPrev,
  onSkip,
  onClose,
  onFinish,
}) {
  const step = steps[stepIndex] || steps[0]
  const [targetRect, setTargetRect] = useState(null)
  const [viewport, setViewport] = useState(() => ({
    width: typeof window === 'undefined' ? 390 : window.innerWidth,
    height: typeof window === 'undefined' ? 844 : window.innerHeight,
  }))

  const updateMeasurement = useCallback(() => {
    if (!open || !step) return
    setViewport({ width: window.innerWidth, height: window.innerHeight })
    setTargetRect(step.target ? readTargetRect(step.target) : null)
  }, [open, step])

  useEffect(() => {
    if (!open || !step) return undefined

    let cancelled = false
    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    if (step.target) {
      const element = document.querySelector(step.target)
      if (element && !step.isFixedBottom) {
        element.scrollIntoView({
          behavior: prefersReducedMotion ? 'auto' : 'smooth',
          block: 'center',
          inline: 'nearest',
        })
      }
    }

    const measure = () => {
      if (!cancelled) updateMeasurement()
    }

    const raf = window.requestAnimationFrame(measure)
    const settleTimer = window.setTimeout(measure, prefersReducedMotion ? 20 : 320)

    const onViewportChange = () => window.requestAnimationFrame(measure)
    window.addEventListener('scroll', onViewportChange, true)
    window.addEventListener('resize', onViewportChange)
    window.addEventListener('orientationchange', onViewportChange)

    return () => {
      cancelled = true
      window.cancelAnimationFrame(raf)
      window.clearTimeout(settleTimer)
      window.removeEventListener('scroll', onViewportChange, true)
      window.removeEventListener('resize', onViewportChange)
      window.removeEventListener('orientationchange', onViewportChange)
    }
  }, [open, step, updateMeasurement])

  useLayoutEffect(() => {
    if (!open || !step) return undefined
    const raf = window.requestAnimationFrame(updateMeasurement)
    return () => window.cancelAnimationFrame(raf)
  }, [open, step, updateMeasurement])

  useEffect(() => {
    if (!open || !step) return undefined
    const isLast = stepIndex === steps.length - 1 || Boolean(step.isCompletion)

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        if (isLast) onFinish()
        else onNext()
      } else if (event.key === 'ArrowLeft' && stepIndex > 0) {
        event.preventDefault()
        onPrev()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, step, stepIndex, steps.length, onClose, onFinish, onNext, onPrev])

  const position = useMemo(() => {
    const tooltipWidth = Math.min(352, viewport.width - 24)
    const estimatedHeight = step?.isCompletion ? 250 : 232
    const navRect = readTargetRect('[data-tour="bottom-navigation"]')
    const bottomNavReserve = !step?.isFixedBottom && navRect
      ? Math.max(0, viewport.height - navRect.top + 8)
      : 0

    return computeTooltipPosition({
      targetRect,
      tooltipWidth,
      tooltipHeight: estimatedHeight,
      viewportWidth: viewport.width,
      viewportHeight: viewport.height,
      preferredPlacement: step?.preferredPlacement || 'bottom',
      bottomNavReserve,
      gutter: 12,
      gap: 14,
    })
  }, [step, targetRect, viewport])

  return (
    <AnimatePresence>
      {open && step && (
        <div className="guided-tour-root">
          <TourOverlay
            targetRect={targetRect}
            padding={step.padding ?? 8}
            isCompletion={Boolean(step.isCompletion)}
            onBackdropClick={onClose}
          />
          <TourTooltip
            step={step}
            stepIndex={stepIndex}
            totalSteps={steps.length}
            position={position}
            onNext={onNext}
            onPrev={onPrev}
            onSkip={onSkip}
            onClose={onClose}
            onFinish={onFinish}
          />
        </div>
      )}
    </AnimatePresence>
  )
}
