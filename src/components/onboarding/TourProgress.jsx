export function TourProgress({ currentIndex, totalSteps }) {
  const safeTotal = Math.max(1, totalSteps)
  const current = Math.min(safeTotal, Math.max(1, currentIndex + 1))

  return (
    <div className="tour-progress" aria-label={`Step ${current} of ${safeTotal}`}>
      <div className="tour-progress-dots" aria-hidden="true">
        {Array.from({ length: safeTotal }, (_, index) => {
          const stateClass = index === currentIndex
            ? 'is-active'
            : index < currentIndex
              ? 'is-done'
              : ''
          return <span key={index} className={`tour-progress-dot ${stateClass}`} />
        })}
      </div>
      <span className="tour-progress-label">
        {current} of {safeTotal}
      </span>
    </div>
  )
}
