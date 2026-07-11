import jsPDF from 'jspdf'
import { formatCurrencyPDF, formatDate } from '@/lib/utils'
import { BRAND } from '@/config/branding'

const BRAND_DARK: [number, number, number] = [17, 24, 39]
const BRAND_MID: [number, number, number]  = [75, 85, 99]
const BRAND_LIGHT: [number, number, number]= [243, 244, 246]
const ACCENT: [number, number, number]     = [217, 119, 6]
const WHITE: [number, number, number]      = [255, 255, 255]

interface ReceiptData {
  receipt_number: string
  payment_date: string
  amount: number
  payment_method?: string
  reference_number?: string
  client_name: string
  client_email?: string
  client_phone?: string
  // Property
  property_name?: string
  plot_number?: string
  plot_size?: string
  // Sale + balance
  sale_price?: number
  total_paid?: number
  outstanding?: number
  // Next installment
  next_installment_number?: number
  next_installment_amount?: number
  next_installment_due?: string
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

export async function generateReceiptPDF(data: ReceiptData, options?: { returnBase64?: boolean }): Promise<string | void> {
  // LANDSCAPE A4: 297 × 210mm
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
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

  // ── HEADER BAR ───────────────────────────────────────────────────────────────
  doc.setFillColor(...BRAND_DARK)
  doc.rect(0, 0, pageW, 38, 'F')
  doc.setFillColor(...ACCENT)
  doc.rect(0, 0, pageW, 3, 'F')

  const logoDataUrl = await loadImageAsDataUrl(BRAND.logoPath)
  if (logoDataUrl) {
    doc.addImage(logoDataUrl, 'PNG', 12, 6, 26, 26)
  }

  const textX = logoDataUrl ? 44 : 14
  doc.setTextColor(...WHITE)
  doc.setFontSize(16)
  doc.setFont('helvetica', 'bold')
  doc.text(companyName, textX, 15)
  doc.setFontSize(8)
  doc.setFont('helvetica', 'normal')
  doc.text(companyAddress, textX, 21)
  doc.text(`${companyPhone}  |  ${companyEmail}  |  ${companyWebsite}`, textX, 26)

  doc.setFontSize(26)
  doc.setFont('helvetica', 'bold')
  doc.text('RECEIPT', pageW - 14, 18, { align: 'right' })
  doc.setFontSize(10)
  doc.setFont('helvetica', 'normal')
  doc.text(data.receipt_number, pageW - 14, 28, { align: 'right' })

  doc.setTextColor(0, 0, 0)

  // ── TWO-COLUMN BODY ──────────────────────────────────────────────────────────
  const bodyTop = 48
  const colGap = 6
  const colW = (pageW - 28 - colGap) / 2
  const leftX = 14
  const rightX = leftX + colW + colGap

  // === LEFT COLUMN ============================================================
  let yL = bodyTop

  // Client
  doc.setFontSize(8)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...BRAND_MID)
  doc.text('RECEIVED FROM', leftX, yL)
  doc.setDrawColor(...BRAND_MID)
  doc.setLineWidth(0.3)
  doc.line(leftX, yL + 1.5, leftX + colW, yL + 1.5)

  yL += 7
  doc.setFontSize(13)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(0, 0, 0)
  doc.text(data.client_name, leftX, yL)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  yL += 5.5
  if (data.client_email) { doc.text(data.client_email, leftX, yL); yL += 4.5 }
  if (data.client_phone) { doc.text(data.client_phone, leftX, yL); yL += 4.5 }

  yL += 4

  // Property Description
  doc.setFontSize(8)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...BRAND_MID)
  doc.text('PROPERTY DESCRIPTION', leftX, yL)
  doc.line(leftX, yL + 1.5, leftX + colW, yL + 1.5)
  yL += 5

  doc.setFillColor(...BRAND_LIGHT)
  doc.roundedRect(leftX, yL, colW, 26, 2, 2, 'F')
  doc.setFontSize(11)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...BRAND_DARK)
  doc.text(data.property_name ?? '—', leftX + 4, yL + 7)
  doc.setFontSize(8.5)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...BRAND_MID)
  const propLines = [
    data.plot_number ? `Plot Number: ${data.plot_number}` : null,
    data.plot_size ? `Plot Size: ${data.plot_size}` : null,
    data.sale_price !== undefined ? `Sale Price: ${formatCurrencyPDF(data.sale_price)}` : null,
  ].filter(Boolean) as string[]
  propLines.forEach((line, i) => doc.text(line, leftX + 4, yL + 14 + i * 4.5))

  yL += 32

  // Payment Details
  doc.setFontSize(8)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...BRAND_MID)
  doc.text('PAYMENT DETAILS', leftX, yL)
  doc.line(leftX, yL + 1.5, leftX + colW, yL + 1.5)
  yL += 6

  const details: [string, string][] = [
    ['Payment Date', formatDate(data.payment_date)],
    ['Method', (data.payment_method ?? 'N/A').replace('_', ' ').toUpperCase()],
    ['Reference', data.reference_number ?? '—'],
  ]
  const dColW = colW / 3
  details.forEach(([label, value], i) => {
    const cx = leftX + i * dColW
    doc.setFontSize(6.5)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...BRAND_MID)
    doc.text(label.toUpperCase(), cx, yL + 3)
    doc.setFontSize(9)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...BRAND_DARK)
    doc.text(value, cx, yL + 9)
  })

  // === RIGHT COLUMN ===========================================================
  let yR = bodyTop

  // AMOUNT PAID — big box
  doc.setFillColor(...BRAND_DARK)
  doc.roundedRect(rightX, yR, colW, 32, 2, 2, 'F')
  doc.setFontSize(9)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...BRAND_LIGHT)
  doc.text('AMOUNT PAID', rightX + colW / 2, yR + 9, { align: 'center' })
  doc.setFontSize(24)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...WHITE)
  doc.text(formatCurrencyPDF(data.amount), rightX + colW / 2, yR + 23, { align: 'center' })
  yR += 38

  // Account Summary (outstanding etc)
  if (data.sale_price !== undefined) {
    doc.setFontSize(8)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...BRAND_MID)
    doc.text('ACCOUNT SUMMARY', rightX, yR)
    doc.setDrawColor(...BRAND_MID)
    doc.setLineWidth(0.3)
    doc.line(rightX, yR + 1.5, rightX + colW, yR + 1.5)
    yR += 7

    const rows: [string, string, [number, number, number]][] = [
      ['Sale Price', formatCurrencyPDF(data.sale_price), BRAND_DARK],
      ['Total Paid To Date', formatCurrencyPDF(data.total_paid ?? data.amount), [22, 163, 74]],
      ['Outstanding Balance', formatCurrencyPDF(data.outstanding ?? Math.max(0, data.sale_price - (data.total_paid ?? data.amount))), [220, 38, 38]],
    ]
    rows.forEach(([label, value, color]) => {
      doc.setFontSize(9)
      doc.setFont('helvetica', 'normal')
      doc.setTextColor(...BRAND_MID)
      doc.text(label, rightX + 3, yR + 4)
      doc.setFont('helvetica', 'bold')
      doc.setTextColor(...color)
      doc.text(value, rightX + colW - 3, yR + 4, { align: 'right' })
      yR += 7
    })

    // Next installment
    if (data.next_installment_due && data.next_installment_amount !== undefined) {
      yR += 2
      doc.setFillColor(255, 251, 235)
      doc.setDrawColor(...ACCENT)
      doc.setLineWidth(0.3)
      doc.roundedRect(rightX, yR, colW, 18, 2, 2, 'FD')
      doc.setFontSize(7.5)
      doc.setFont('helvetica', 'bold')
      doc.setTextColor(...ACCENT)
      doc.text('NEXT INSTALLMENT DUE', rightX + 3, yR + 5)
      doc.setFontSize(10)
      doc.setFont('helvetica', 'bold')
      doc.setTextColor(...BRAND_DARK)
      const label = data.next_installment_number !== undefined && data.next_installment_number > 0
        ? `Installment ${data.next_installment_number}` : 'Down Payment'
      doc.text(label, rightX + 3, yR + 11)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8.5)
      doc.text(`Due ${formatDate(data.next_installment_due)}`, rightX + 3, yR + 15.5)
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(12)
      doc.setTextColor(...ACCENT)
      doc.text(formatCurrencyPDF(data.next_installment_amount), rightX + colW - 3, yR + 13, { align: 'right' })
      yR += 22
    }
  }

  // ── BANK DETAILS (bottom strip) ──────────────────────────────────────────────
  const bankY = pageH - 32
  doc.setFillColor(...BRAND_LIGHT)
  doc.setDrawColor(...BRAND_MID)
  doc.setLineWidth(0.3)
  doc.roundedRect(14, bankY, pageW - 28, 16, 2, 2, 'FD')
  doc.setFontSize(7)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...BRAND_MID)
  doc.text('FOR FURTHER PAYMENTS, TRANSFER TO:', 18, bankY + 5)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...BRAND_DARK)
  const bankLine = `${bankName}  —  ${accountName}  —  Acc: ${accountNumber}`
  let bankSize = 10
  doc.setFontSize(bankSize)
  while (bankSize > 7 && doc.getTextWidth(bankLine) > pageW - 36) {
    bankSize -= 0.5
    doc.setFontSize(bankSize)
  }
  doc.text(bankLine, 18, bankY + 12)

  // ── FOOTER ───────────────────────────────────────────────────────────────────
  doc.setFillColor(...BRAND_DARK)
  doc.rect(0, pageH - 12, pageW, 12, 'F')
  doc.setFontSize(8)
  doc.setFont('helvetica', 'italic')
  doc.setTextColor(...BRAND_LIGHT)
  doc.text('Thank you for your payment. This is a computer-generated receipt.', pageW / 2, pageH - 6, { align: 'center' })
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...BRAND_MID)
  doc.text(companyWebsite, pageW / 2, pageH - 2.5, { align: 'center' })

  if (options?.returnBase64) {
    const dataUri = doc.output('datauristring')
    return dataUri.split(',')[1]
  }
  doc.save(`${data.receipt_number}.pdf`)
}
