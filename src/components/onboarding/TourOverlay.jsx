import { motion } from 'framer-motion'

export function TourOverlay({ targetRect, padding = 8, isCompletion = false, onBackdropClick }) {
  if (isCompletion || !targetRect) {
    return (
      <motion.div
        className="tour-overlay-dim"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.24 }}
        onClick={onBackdropClick}
        aria-hidden="true"
      />
    )
  }

  const top = Math.max(4, targetRect.top - padding)
  const left = Math.max(4, targetRect.left - padding)
  const width = Math.max(24, targetRect.width + padding * 2)
  const height = Math.max(24, targetRect.height + padding * 2)

  return (
    <>
      <div className="tour-overlay-blocker" onClick={onBackdropClick} aria-hidden="true" />
      <motion.div
        className="tour-spotlight"
        initial={false}
        animate={{ top, left, width, height, opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 28 }}
        aria-hidden="true"
      />
    </>
  )
}
