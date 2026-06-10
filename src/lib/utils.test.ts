import { describe, it, expect } from 'vitest'
import { calculateInvoiceTotals } from './utils'

// The money math is the highest-risk code in the system. These tests pin the
// canonical formula that the SQL `invoice_with_totals` view and `mark_invoice_paid`
// must also satisfy:  total = GREATEST(subtotal - discount, 0) * (1 + vat/100)

describe('calculateInvoiceTotals', () => {
  it('should return zeros when there are no items', () => {
    const t = calculateInvoiceTotals([], 7.5, 0)
    expect(t).toEqual({ subtotal: 0, discountAmount: 0, vatAmount: 0, total: 0 })
  })

  it('should sum line items into the subtotal', () => {
    const t = calculateInvoiceTotals(
      [{ quantity: 2, unit_price: 1500 }, { quantity: 1, unit_price: 1000 }],
      0, 0,
    )
    expect(t.subtotal).toBe(4000)
    expect(t.total).toBe(4000)
  })

  it('should add VAT on the discounted subtotal', () => {
    const t = calculateInvoiceTotals([{ quantity: 1, unit_price: 1000 }], 7.5, 0)
    expect(t.vatAmount).toBe(75)
    expect(t.total).toBe(1075)
  })

  it('should apply a flat-amount discount before VAT', () => {
    const t = calculateInvoiceTotals([{ quantity: 1, unit_price: 1000 }], 10, 200)
    // discounted = 800, vat = 80, total = 880
    expect(t.discountAmount).toBe(200)
    expect(t.vatAmount).toBe(80)
    expect(t.total).toBe(880)
  })

  it('should clamp a discount larger than the subtotal to zero (never negative)', () => {
    const t = calculateInvoiceTotals([{ quantity: 1, unit_price: 1000 }], 7.5, 5000)
    expect(t.total).toBe(0)
    expect(t.vatAmount).toBe(0)
    expect(t.discountAmount).toBe(1000) // effective discount capped at subtotal
  })

  it('should stay exact (kobo-precise) on large naira values', () => {
    // 125,000,000 with 7.5% VAT = 134,375,000.00 exactly
    const t = calculateInvoiceTotals([{ quantity: 1, unit_price: 125_000_000 }], 7.5, 0)
    expect(t.total).toBe(134_375_000)
  })

  it('should round half-kobo amounts deterministically', () => {
    // 333.33 * 3 = 999.99 subtotal; 7.5% VAT = 74.99925 -> 75.00 (rounded to kobo)
    const t = calculateInvoiceTotals([{ quantity: 3, unit_price: 333.33 }], 7.5, 0)
    expect(t.subtotal).toBe(999.99)
    expect(t.vatAmount).toBe(75) // 74.99925 rounds to 75.00
    expect(t.total).toBe(1074.99)
  })

  it('should handle fractional quantities', () => {
    const t = calculateInvoiceTotals([{ quantity: 2.5, unit_price: 400 }], 0, 0)
    expect(t.subtotal).toBe(1000)
  })
})
