import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { formatCurrencyPDF, formatDate } from '@/lib/utils'
import { BRAND } from '@/config/branding'

const BRAND_DARK: [number, number, number] = [17, 24, 39]
const BRAND_MID: [number, number, number]  = [75, 85, 99]
const BRAND_LIGHT: [number, number, number]= [243, 244, 246]
const ACCENT: [number, number, number]     = [217, 119, 6]
const WHITE: [number, number, number]      = [255, 255, 255]
const GREEN: [number, number, number]      = [21, 128, 61]
const RED: [number, number, number]        = [185, 28, 28]

export interface StatementSale {
  property_label: string          // "Estate — Plot N"
  purchase_date: string
  sale_price: number
  payments: {
    payment_date: string
    amount: number
    entry_type?: string | null
    payment_method?: string | null
    reference_number?: string | null
  }[]
  next_due?: { amount: number; due_date: string } | null
}

export interface StatementData {
  client_name: string
  company_name?: string | null
  email?: string | null
  phone?: string | null
  address?: string | null
  sales: StatementSale[]
}

async function loadImageAsDataUrl(src: string): Promise<string | null> {
  try {
    const res = await fetch(src)
    if (!res.ok) return null
    const blob = await res.blob()
    return await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload  = () => resolve(reader.result as string)
      reader.onerror = reject
      reader.readAsDataURL(blob)
    })
  } catch {
    return null
  }
}

export async function generateStatementPDF(data: StatementData): Promise<void> {
  // PORTRAIT A4: 210 × 297mm
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()

  const companyName    = BRAND.name
  const companyAddress = 'No.8, Lake Chad Crescent, Maitama, Abuja.'
  const companyPhone   = process.env.NEXT_PUBLIC_COMPANY_PHONE ?? '+2348088880619'
  const companyEmail   = process.env.NEXT_PUBLIC_COMPANY_EMAIL ?? BRAND.supportEmail
  const companyWebsite = process.env.NEXT_PUBLIC_COMPANY_WEBSITE ?? ''

  const bankName      = process.env.NEXT_PUBLIC_BANK_NAME    ?? 'Lotus Bank'
  const accountName   = process.env.NEXT_PUBLIC_ACCOUNT_NAME ?? 'VITA NOVA GENERAL ENTERPRISES'
  const accountNumber = process.env.NEXT_PUBLIC_ACCOUNT_NO   ?? '1009179526'

  // ── HEADER BAR ─────────────────────────────────────────────
  doc.setFillColor(...BRAND_DARK)
  doc.rect(0, 0, pageW, 38, 'F')
  doc.setFillColor(...ACCENT)
  doc.rect(0, 0, pageW, 3, 'F')

  const logoDataUrl = await loadImageAsDataUrl(BRAND.logoPath)
  if (logoDataUrl) doc.addImage(logoDataUrl, 'PNG', 12, 6, 26, 26)

  const textX = logoDataUrl ? 44 : 14
  doc.setTextColor(...WHITE)
  doc.setFontSize(15)
  doc.setFont('helvetica', 'bold')
  doc.text(companyName, textX, 14)
  doc.setFontSize(7.5)
  doc.setFont('helvetica', 'normal')
  doc.text(companyAddress, textX, 20)
  doc.text(`${companyPhone}  |  ${companyEmail}  |  ${companyWebsite}`, textX, 25)

  doc.setFontSize(17)
  doc.setFont('helvetica', 'bold')
  doc.text('STATEMENT OF ACCOUNT', pageW - 14, 16, { align: 'right' })
  doc.setFontSize(8.5)
  doc.setFont('helvetica', 'normal')
  doc.text(`As at ${formatDate(new Date().toISOString())}`, pageW - 14, 24, { align: 'right' })

  // ── CLIENT BLOCK ───────────────────────────────────────────
  let y = 48
  doc.setTextColor(...BRAND_MID)
  doc.setFontSize(7.5)
  doc.setFont('helvetica', 'bold')
  doc.text('STATEMENT FOR', 14, y)
  doc.setDrawColor(...BRAND_MID)
  doc.setLineWidth(0.3)
  doc.line(14, y + 1.5, pageW - 14, y + 1.5)
  y += 7
  doc.setTextColor(...BRAND_DARK)
  doc.setFontSize(12)
  doc.setFont('helvetica', 'bold')
  doc.text(data.client_name, 14, y)
  doc.setFontSize(8)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...BRAND_MID)
  const contact = [data.company_name, data.email, data.phone].filter(Boolean).join('  |  ')
  if (contact) { y += 5; doc.text(contact, 14, y) }
  if (data.address) { y += 4.5; doc.text(data.address, 14, y) }
  y += 8

  // ── OVERALL SUMMARY ────────────────────────────────────────
  const totalContracted = data.sales.reduce((t, s) => t + Number(s.sale_price), 0)
  const totalPaid = data.sales.reduce(
    (t, s) => t + s.payments.reduce((u, p) => u + Number(p.amount), 0), 0)
  const totalOutstanding = Math.max(totalContracted - totalPaid, 0)

  const sumCols: [string, string, [number, number, number]][] = [
    ['TOTAL CONTRACT VALUE', formatCurrencyPDF(totalContracted), BRAND_DARK],
    ['TOTAL PAID', formatCurrencyPDF(totalPaid), GREEN],
    ['BALANCE OUTSTANDING', formatCurrencyPDF(totalOutstanding), totalOutstanding > 0 ? RED : GREEN],
  ]
  const sumW = (pageW - 28 - 8) / 3
  sumCols.forEach(([label, value, color], i) => {
    const x = 14 + i * (sumW + 4)
    doc.setFillColor(...BRAND_LIGHT)
    doc.roundedRect(x, y, sumW, 18, 2, 2, 'F')
    doc.setFontSize(6.5)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...BRAND_MID)
    doc.text(label, x + 4, y + 6)
    let size = 11
    doc.setFontSize(size)
    while (size > 7.5 && doc.getTextWidth(value) > sumW - 8) { size -= 0.5; doc.setFontSize(size) }
    doc.setTextColor(...color)
    doc.text(value, x + 4, y + 13.5)
  })
  y += 26

  // ── PER-SALE LEDGERS ───────────────────────────────────────
  for (const sale of data.sales) {
    if (y > pageH - 70) { doc.addPage(); y = 20 }

    doc.setFontSize(10)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...BRAND_DARK)
    doc.text(sale.property_label, 14, y)
    doc.setFontSize(7.5)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(...BRAND_MID)
    doc.text(`Purchased ${formatDate(sale.purchase_date)}`, pageW - 14, y, { align: 'right' })
    y += 3

    // Ledger rows: contract debit, then payments chronologically with running balance
    let balance = Number(sale.sale_price)
    const body: (string | { content: string; styles?: object })[][] = [[
      formatDate(sale.purchase_date),
      'Property purchase — contract value',
      formatCurrencyPDF(Number(sale.sale_price)),
      '',
      formatCurrencyPDF(balance),
    ]]
    const sorted = [...sale.payments].sort((a, b) => a.payment_date.localeCompare(b.payment_date))
    for (const p of sorted) {
      const amt = Number(p.amount)
      balance -= amt
      const isReversal = p.entry_type && p.entry_type !== 'payment'
      const desc = isReversal
        ? `${(p.entry_type ?? '').toUpperCase()}${p.reference_number ? ` — ${p.reference_number}` : ''}`
        : `Payment received${p.payment_method ? ` (${p.payment_method.replace('_', ' ')})` : ''}${p.reference_number ? ` — ${p.reference_number}` : ''}`
      body.push([
        formatDate(p.payment_date),
        desc,
        amt < 0 ? formatCurrencyPDF(-amt) : '',
        amt >= 0 ? formatCurrencyPDF(amt) : '',
        formatCurrencyPDF(Math.max(balance, 0)),
      ])
    }

    autoTable(doc, {
      startY: y,
      head: [['Date', 'Description', 'Debit', 'Credit', 'Balance']],
      body: body as never,
      margin: { left: 14, right: 14 },
      styles: { fontSize: 7.5, cellPadding: 2, textColor: BRAND_DARK },
      headStyles: { fillColor: BRAND_DARK, textColor: WHITE, fontSize: 7, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [250, 250, 250] },
      columnStyles: {
        0: { cellWidth: 22 },
        2: { cellWidth: 30, halign: 'right' },
        3: { cellWidth: 30, halign: 'right', textColor: GREEN },
        4: { cellWidth: 32, halign: 'right', fontStyle: 'bold' },
      },
    })
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4

    if (sale.next_due) {
      doc.setFontSize(8)
      doc.setFont('helvetica', 'bold')
      doc.setTextColor(...ACCENT)
      doc.text(
        `Next installment: ${formatCurrencyPDF(sale.next_due.amount)} due ${formatDate(sale.next_due.due_date)}`,
        14, y + 2)
      y += 7
    }
    y += 4
  }

  // ── BANK DETAILS + FOOTER (last page) ──────────────────────
  if (y > pageH - 42) { doc.addPage(); y = 20 }
  const bankY = pageH - 32
  doc.setFillColor(...BRAND_LIGHT)
  doc.setDrawColor(...BRAND_MID)
  doc.setLineWidth(0.3)
  doc.roundedRect(14, bankY, pageW - 28, 16, 2, 2, 'FD')
  doc.setFontSize(7)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...BRAND_MID)
  doc.text('PAYMENTS TO:', 18, bankY + 5)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...BRAND_DARK)
  const bankLine = `${bankName}  —  ${accountName}  —  Acc: ${accountNumber}`
  let bankSize = 9.5
  doc.setFontSize(bankSize)
  while (bankSize > 7 && doc.getTextWidth(bankLine) > pageW - 40) { bankSize -= 0.5; doc.setFontSize(bankSize) }
  doc.text(bankLine, 18, bankY + 11.5)

  doc.setFillColor(...BRAND_DARK)
  doc.rect(0, pageH - 12, pageW, 12, 'F')
  doc.setFontSize(7.5)
  doc.setFont('helvetica', 'italic')
  doc.setTextColor(...BRAND_LIGHT)
  doc.text(
    'This statement reflects all recorded transactions as at the date above. Please report any discrepancy within 7 days.',
    pageW / 2, pageH - 5, { align: 'center' })

  const safe = data.client_name.replace(/[^\w\- ]/g, '').trim().replace(/\s+/g, '-')
  doc.save(`statement-${safe}-${new Date().toISOString().slice(0, 10)}.pdf`)
}
