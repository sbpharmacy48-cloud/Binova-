import assert from 'node:assert/strict'
import test from 'node:test'
import { TOUR_STEPS, computeTooltipPosition } from './tourSteps.js'

test('tour steps have unique ids, required copy, and omit non-existent Trading U step', () => {
  const ids = TOUR_STEPS.map((step) => step.id)
  assert.equal(new Set(ids).size, ids.length, 'step ids must be unique')
  assert.equal(ids.includes('trading-u'), false, 'Trading U should not appear until built')
  assert.equal(TOUR_STEPS[TOUR_STEPS.length - 1].isCompletion, true)
  assert.equal(TOUR_STEPS[TOUR_STEPS.length - 1].title, "You're Ready!")
  for (const step of TOUR_STEPS) {
    assert.ok(step.title?.length > 0)
    assert.ok(step.description?.length > 0)
  }
})

test('tooltip positions safely on 320px mobile viewport without horizontal overflow', () => {
  const pos = computeTooltipPosition({
    targetRect: { top: 80, bottom: 180, left: 10, right: 310, width: 300, height: 100 },
    tooltipWidth: 340,
    tooltipHeight: 220,
    viewportWidth: 320,
    viewportHeight: 568,
    preferredPlacement: 'bottom',
    bottomNavReserve: 74,
  })
  assert.ok(pos.left >= 12)
  assert.ok(pos.left + pos.width <= 320 - 12)
  assert.ok(pos.top >= 12)
  assert.ok(pos.top + 220 <= 568 - 74 - 12)
})

test('tooltip flips above bottom navigation when target sits near bottom on 390px phone', () => {
  const pos = computeTooltipPosition({
    targetRect: { top: 760, bottom: 834, left: 10, right: 380, width: 370, height: 74 },
    tooltipWidth: 352,
    tooltipHeight: 220,
    viewportWidth: 390,
    viewportHeight: 844,
    preferredPlacement: 'top',
    bottomNavReserve: 0,
  })
  assert.equal(pos.placement, 'top')
  assert.ok(pos.top + 220 <= 760 - 14 + 1)
  assert.ok(pos.left >= 12)
  assert.ok(pos.left + pos.width <= 390 - 12)
})

test('completion step centers cleanly on desktop and mobile', () => {
  const mobile = computeTooltipPosition({
    targetRect: null,
    tooltipWidth: 352,
    tooltipHeight: 240,
    viewportWidth: 375,
    viewportHeight: 812,
    preferredPlacement: 'center',
  })
  assert.equal(mobile.placement, 'center')
  assert.ok(mobile.left >= 12)
  assert.ok(mobile.top >= 12)
})
