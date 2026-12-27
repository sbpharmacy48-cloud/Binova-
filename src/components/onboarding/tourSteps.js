export const TOUR_STEPS = [
  {
    id: 'dashboard-overview',
    target: '[data-tour="dashboard-overview"]',
    title: 'Your Dashboard',
    description:
      'This is your main dashboard. You can explore your account information and access important platform features from here.',
    badge: 'Overview',
    preferredPlacement: 'bottom',
    padding: 8,
  },
  {
    id: 'account-card',
    target: '[data-tour="account-card"]',
    title: 'Your Account Overview',
    description:
      'Use this section to review your live portfolio balance, quick actions, and key account figures displayed in your dashboard.',
    badge: 'Account',
    preferredPlacement: 'bottom',
    padding: 8,
  },
  {
    id: 'investment-plans',
    target: '[data-tour="investment-plans"]',
    title: 'Explore Investment Plans',
    description:
      'Explore available 7-day packages, review active positions and maturity countdowns, and compare plan terms before making a decision.',
    badge: '7D Plans',
    preferredPlacement: 'top',
    padding: 8,
  },
  {
    id: 'invite-earn',
    target: '[data-tour="invite-earn"]',
    title: 'Invite & Earn',
    description:
      'Share your personal referral code with friends. When a referred member completes their first deposit, you receive a $1 referral bonus.',
    badge: 'Referrals',
    preferredPlacement: 'top',
    padding: 8,
  },
  {
    id: 'performance-overview',
    target: '[data-tour="performance-overview"]',
    title: 'Track Your Performance',
    description:
      'Review your 7-day or 30-day transaction flow and recent account activity right from this section.',
    badge: 'Performance',
    preferredPlacement: 'top',
    padding: 8,
  },
  {
    id: 'live-market',
    target: '[data-tour="live-market"]',
    title: 'Live Market Overview',
    description:
      'Monitor live cryptocurrency prices and 24-hour market indicators here. Displaying market data does not execute any trade.',
    badge: 'Markets',
    preferredPlacement: 'top',
    padding: 8,
  },
  {
    id: 'navigation',
    target: '[data-tour="bottom-navigation"]',
    title: 'Explore Navigation',
    description:
      'Use the navigation bar to move quickly between Home, Invest, Wallet, Activity, and Profile.',
    badge: 'Navigation',
    preferredPlacement: 'top',
    padding: 6,
    isFixedBottom: true,
  },
  {
    id: 'complete',
    target: null,
    title: "You're Ready!",
    description:
      "You've completed the Veltrix dashboard tour. You can now explore the platform at your own pace, and restart this tour anytime from Profile.",
    badge: 'Complete',
    preferredPlacement: 'center',
    isCompletion: true,
  },
]

/**
 * Compute a viewport-safe tooltip position near a spotlight rect while
 * avoiding horizontal overflow and floating bottom navigation overlap.
 */
export function computeTooltipPosition({
  targetRect,
  tooltipWidth,
  tooltipHeight,
  viewportWidth,
  viewportHeight,
  preferredPlacement = 'bottom',
  bottomNavReserve = 0,
  gutter = 12,
  gap = 14,
}) {
  const safeWidth = Math.min(tooltipWidth, Math.max(240, viewportWidth - gutter * 2))

  if (!targetRect || preferredPlacement === 'center') {
    return {
      placement: 'center',
      width: safeWidth,
      top: Math.max(gutter, Math.round((viewportHeight - tooltipHeight) / 2)),
      left: Math.max(gutter, Math.round((viewportWidth - safeWidth) / 2)),
    }
  }

  const maxBottom = Math.max(gutter + tooltipHeight, viewportHeight - gutter - bottomNavReserve)
  const spaceBelow = maxBottom - (targetRect.bottom + gap)
  const spaceAbove = targetRect.top - gap - gutter

  let placement = preferredPlacement
  if (placement === 'bottom' && spaceBelow < tooltipHeight && spaceAbove >= spaceBelow) {
    placement = 'top'
  } else if (placement === 'top' && spaceAbove < tooltipHeight && spaceBelow >= spaceAbove) {
    placement = 'bottom'
  }

  let top = placement === 'top'
    ? targetRect.top - gap - tooltipHeight
    : targetRect.bottom + gap

  // Clamp strictly inside the visible viewport (above bottom nav).
  top = Math.min(Math.max(gutter, top), Math.max(gutter, maxBottom - tooltipHeight))

  const idealLeft = targetRect.left + targetRect.width / 2 - safeWidth / 2
  const left = Math.min(
    Math.max(gutter, idealLeft),
    Math.max(gutter, viewportWidth - safeWidth - gutter),
  )

  return {
    placement,
    width: safeWidth,
    top: Math.round(top),
    left: Math.round(left),
  }
}
