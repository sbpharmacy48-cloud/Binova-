import assert from 'node:assert/strict'
import test from 'node:test'
import {
  UNIFIED_INVESTMENT_DURATION_DAYS,
  calculateInvestmentMaturityDate,
  calculateInvestmentReturns,
  calculateMaturityProgress,
  calculateRemainingMaturityPayout,
  formatMaturityCountdown,
  isInvestmentAmountInRange,
} from './investment.js'

const packages = [
  { name: 'Starter', minimum: 150, maximum: 500, rate: 3, estimatedReturn: 100, maximumExclusive: true },
  { name: 'Explorer', minimum: 500, maximum: 1000, rate: 4, estimatedReturn: 100, maximumExclusive: true },
  { name: 'Advanced', minimum: 1000, maximum: 2000, rate: 6, estimatedReturn: 100, maximumExclusive: true },
  { name: 'Professional', minimum: 2000, maximum: 3000, rate: 6, estimatedReturn: 100, maximumExclusive: true },
  { name: 'Premium', minimum: 3000, maximum: 4000, rate: 6, estimatedReturn: 100, maximumExclusive: true },
  { name: 'Elite', minimum: 4000, maximum: 4500, rate: 6, estimatedReturn: 100, maximumExclusive: true },
  { name: 'Ultimate', minimum: 4500, maximum: 5000, rate: 6, estimatedReturn: 100, maximumExclusive: false },
]

test('all package boundaries are valid and adjacent plans do not overlap', () => {
  for (const [index, plan] of packages.entries()) {
    assert.equal(isInvestmentAmountInRange(plan.minimum, plan.minimum, plan.maximum, plan.maximumExclusive), true, `${plan.name} accepts its minimum`)
    assert.equal(isInvestmentAmountInRange(plan.maximum, plan.minimum, plan.maximum, plan.maximumExclusive), !plan.maximumExclusive, `${plan.name} applies its upper-bound rule`)

    if (index > 0) {
      assert.equal(plan.minimum, packages[index - 1].maximum, `${plan.name} starts at the preceding package boundary`)
      assert.equal(isInvestmentAmountInRange(plan.minimum, packages[index - 1].minimum, packages[index - 1].maximum, true), false, `${plan.name} exclusively owns its lower boundary`)
    }
  }

  assert.equal(isInvestmentAmountInRange(149.99, 150, 500, true), false)
  assert.equal(isInvestmentAmountInRange(5000.01, 4500, 5000, false), false)
})

test('every package uses unified 7-day maturity with configured 100% profit (2x total payout)', () => {
  assert.equal(UNIFIED_INVESTMENT_DURATION_DAYS, 7)

  for (const plan of packages) {
    const result = calculateInvestmentReturns(plan.minimum, plan.rate, 34, plan.estimatedReturn)
    assert.equal(result.durationDays, 7, `${plan.name} must enforce 7D duration`)
    assert.equal(result.totalProfit, plan.minimum, `${plan.name} net profit matches 100% config`)
    assert.equal(result.totalReturn, plan.minimum * 2, `${plan.name} total payout includes principal + profit`)
    assert.equal(result.returnPercentage, 100)
  }

  const starterExample = calculateInvestmentReturns(150, 3, 7, 100)
  assert.equal(starterExample.durationDays, 7)
  assert.equal(starterExample.totalProfit, 150)
  assert.equal(starterExample.totalReturn, 300)
})

test('maturity engine falls back to daily rate over 7 days when estimated_return is null', () => {
  const expected = [
    [150, 3, 4.5, 31.5, 181.5],
    [500, 4, 20, 140, 640],
    [1000, 6, 60, 420, 1420],
  ]

  for (const [amount, rate, daily, profit, total] of expected) {
    const result = calculateInvestmentReturns(amount, rate, 7, null)
    assert.equal(result.durationDays, 7)
    assert.equal(result.dailyProfit, daily)
    assert.equal(result.totalProfit, profit)
    assert.equal(result.totalReturn, total)
  }
})

test('maturity timestamp is always exactly 7 days after start timestamp', () => {
  const start = new Date('2026-12-27T11:00:00.000Z')
  const maturity = calculateInvestmentMaturityDate(start)
  assert.equal(maturity.toISOString(), '2027-01-03T11:00:00.000Z')
  assert.equal(calculateMaturityProgress(start, maturity, start), 0)
  assert.equal(calculateMaturityProgress(start, maturity, new Date('2026-12-30T23:00:00.000Z')), 50)
  assert.equal(calculateMaturityProgress(start, maturity, maturity), 100)
  assert.equal(calculateMaturityProgress(start, maturity, new Date('2027-01-10T00:00:00.000Z')), 100)
})

test('maturity countdown formats days, hours, minutes, seconds, and matured state accurately', () => {
  const start = new Date('2026-12-27T11:00:00.000Z')
  const maturity = calculateInvestmentMaturityDate(start)

  const multiDay = formatMaturityCountdown(maturity, start)
  assert.equal(multiDay.isMatured, false)
  assert.equal(multiDay.days, 7)
  assert.equal(multiDay.label, '7d 00h 00m 00s')

  const underDay = formatMaturityCountdown(maturity, new Date('2027-01-02T22:30:15.000Z'))
  assert.equal(underDay.isMatured, false)
  assert.equal(underDay.label, '12h 29m 45s')

  const underHour = formatMaturityCountdown(maturity, new Date('2027-01-03T10:55:05.000Z'))
  assert.equal(underHour.isMatured, false)
  assert.equal(underHour.label, '04m 55s')

  const matured = formatMaturityCountdown(maturity, new Date('2027-01-03T11:05:00.000Z'))
  assert.equal(matured.isMatured, true)
  assert.equal(matured.label, 'Matured')

  assert.equal(formatMaturityCountdown('invalid').label, '7-day term')
})

test('remaining maturity payout prevents duplicate profit or principal credits on legacy rows', () => {
  assert.deepEqual(
    calculateRemainingMaturityPayout({
      principal: 150,
      expectedProfit: 150,
      alreadyCreditedProfit: 0,
      principalAlreadyReturned: false,
    }),
    { principalToReturn: 150, remainingProfit: 150, totalPayout: 300 },
  )

  assert.deepEqual(
    calculateRemainingMaturityPayout({
      principal: 150,
      expectedProfit: 150,
      alreadyCreditedProfit: 13.5,
      principalAlreadyReturned: false,
    }),
    { principalToReturn: 150, remainingProfit: 136.5, totalPayout: 286.5 },
  )

  assert.deepEqual(
    calculateRemainingMaturityPayout({
      principal: 150,
      expectedProfit: 150,
      alreadyCreditedProfit: 200,
      principalAlreadyReturned: true,
    }),
    { principalToReturn: 0, remainingProfit: 0, totalPayout: 0 },
  )
})

test('invalid range amounts and maturity inputs are rejected', () => {
  assert.equal(isInvestmentAmountInRange('', 150, 500, true), false)
  assert.equal(isInvestmentAmountInRange(Number.NaN, 150, 500, true), false)
  assert.throws(() => calculateInvestmentReturns(-1, 3, 7, 100), RangeError)
  assert.throws(() => calculateInvestmentReturns(150, Number.NaN, 7, null), RangeError)
  assert.throws(() => calculateInvestmentReturns(150, 3, 7, -10), RangeError)
  assert.throws(() => calculateInvestmentMaturityDate('not-a-date'), RangeError)
  assert.throws(() => calculateRemainingMaturityPayout({ principal: -1, expectedProfit: 10 }), RangeError)
})
