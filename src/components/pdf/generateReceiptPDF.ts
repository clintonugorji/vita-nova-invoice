import jsPDF from 'jspdf'
import { formatCurrencyPDF, formatDate } from '@/lib/utils'

const BRAND_DARK: [number, number, number] = [17, 24, 39]
const BRAND_MID: [number, number, number]  = [75, 85, 99]
const BRAND_LIGHT: [number, number, number]= [243, 244, 246]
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
  property_name?: string
  plot_number?: string
  sale_price?: number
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
  const doc = new jsPDF()
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()

  const companyName    = 'VITA NOVA GROUP'
  const companyAddress = 'No.8, Lake Chad Crescent, Maitama, Abuja.'
  const companyPhone   = process.env.NEXT_PUBLIC_COMPANY_PHONE ?? '+2348088880619'
  const companyEmail   = process.env.NEXT_PUBLIC_COMPANY_EMAIL ?? 'info@vitanovagroup.ng'
  const companyWebsite = process.env.NEXT_PUBLIC_COMPANY_WEBSITE ?? 'www.vitanovagroup.ng'

  const bankName      = process.env.NEXT_PUBLIC_BANK_NAME    ?? 'Zenith Bank Plc'
  const accountName   = process.env.NEXT_PUBLIC_ACCOUNT_NAME ?? 'Vita Nova Group Ltd'
  const accountNumber = process.env.NEXT_PUBLIC_ACCOUNT_NO   ?? '1234567890'
  const sortCode      = process.env.NEXT_PUBLIC_SORT_CODE    ?? ''

  // ── HEADER BAR ───────────────────────────────────────────────────────────────
  doc.setFillColor(...BRAND_DARK)
  doc.rect(0, 0, pageW, 42, 'F')

  doc.setFillColor(...BRAND_MID)
  doc.rect(0, 0, pageW, 3, 'F')

  const logoDataUrl = await loadImageAsDataUrl('/logo.png')
  if (logoDataUrl) {
    doc.addImage(logoDataUrl, 'PNG', 10, 6, 28, 28)
  }

  const textX = logoDataUrl ? 42 : 14
  doc.setTextColor(...WHITE)
  doc.setFontSize(16)
  doc.setFont('helvetica', 'bold')
  doc.text(companyName, textX, 17)
  doc.setFontSize(8)
  doc.setFont('helvetica', 'normal')
  doc.text(companyAddress, textX, 24)
  doc.text(`${companyPhone}  |  ${companyEmail}`, textX, 30)
  doc.text(companyWebsite, textX, 36)

  doc.setFontSize(24)
  doc.setFont('helvetica', 'bold')
  doc.text('RECEIPT', pageW - 14, 18, { align: 'right' })
  doc.setFontSize(10)
  doc.setFont('helvetica', 'normal')
  doc.text(data.receipt_number, pageW - 14, 28, { align: 'right' })

  doc.setTextColor(0, 0, 0)

  // ── RECEIVED FROM ────────────────────────────────────────────────────────────
  let y = 52

  doc.setFontSize(8)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...BRAND_DARK)
  doc.text('RECEIVED FROM', 14, y)
  doc.setDrawColor(...BRAND_MID)
  doc.setLineWidth(0.3)
  doc.line(14, y + 1.5, 90, y + 1.5)

  y += 7
  doc.setFontSize(13)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(0, 0, 0)
  doc.text(data.client_name, 14, y)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  y += 6
  if (data.client_email) { doc.text(data.client_email, 14, y); y += 5 }
  if (data.client_phone) { doc.text(data.client_phone, 14, y); y += 5 }

  y += 4

  // ── AMOUNT BOX ───────────────────────────────────────────────────────────────
  doc.setFillColor(...BRAND_DARK)
  doc.setDrawColor(...BRAND_DARK)
  doc.setLineWidth(0)
  doc.roundedRect(14, y, pageW - 28, 26, 2, 2, 'F')

  doc.setFontSize(9)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...BRAND_LIGHT)
  doc.text('AMOUNT PAID', pageW / 2, y + 8, { align: 'center' })

  doc.setFontSize(22)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...WHITE)
  doc.text(formatCurrencyPDF(data.amount), pageW / 2, y + 20, { align: 'center' })

  doc.setTextColor(0, 0, 0)
  y += 34

  // ── PAYMENT DETAILS GRID ─────────────────────────────────────────────────────
  doc.setFontSize(8)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...BRAND_DARK)
  doc.text('PAYMENT DETAILS', 14, y)
  doc.setDrawColor(...BRAND_MID)
  doc.setLineWidth(0.3)
  doc.line(14, y + 1.5, pageW - 14, y + 1.5)
  y += 8

  const details: [string, string][] = [
    ['Payment Date',    formatDate(data.payment_date)],
    ['Payment Method',  (data.payment_method ?? 'N/A').replace('_', ' ').toUpperCase()],
    ['Reference No.',   data.reference_number ?? '—'],
    ...(data.property_name ? [['Property', `${data.property_name} — Plot ${data.plot_number ?? ''}`] as [string, string]] : []),
    ...(data.sale_price    ? [['Sale Price', formatCurrencyPDF(data.sale_price)] as [string, string]] : []),
  ]

  const colW = (pageW - 28) / 2
  details.forEach(([label, value], i) => {
    const col = i % 2
    const row = Math.floor(i / 2)
    const cx = 14 + col * colW
    const ry = y + row * 16

    doc.setFillColor(...BRAND_LIGHT)
    doc.rect(cx, ry - 3, colW - 4, 14, 'F')

    doc.setFontSize(7)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...BRAND_MID)
    doc.text(label.toUpperCase(), cx + 3, ry + 2)

    doc.setFontSize(9)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...BRAND_DARK)
    doc.text(value, cx + 3, ry + 8)
  })

  y += Math.ceil(details.length / 2) * 16 + 8

  // ── BANK ACCOUNT DETAILS ─────────────────────────────────────────────────────
  doc.setFillColor(...BRAND_LIGHT)
  doc.setDrawColor(...BRAND_MID)
  doc.setLineWidth(0.3)
  doc.roundedRect(14, y, pageW - 28, sortCode ? 34 : 28, 2, 2, 'FD')

  doc.setFontSize(8.5)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...BRAND_DARK)
  doc.text('PAYMENT DETAILS', 20, y + 7)
  doc.setDrawColor(...BRAND_MID)
  doc.setLineWidth(0.3)
  doc.line(20, y + 9, pageW - 20, y + 9)

  const bankCols = [
    ['BANK NAME',      bankName],
    ['ACCOUNT NAME',   accountName],
    ['ACCOUNT NUMBER', accountNumber],
    ...(sortCode ? [['SORT CODE', sortCode]] : []),
  ]
  const bankColW = (pageW - 40) / bankCols.length
  bankCols.forEach(([lbl, val], i) => {
    const cx = 20 + i * bankColW
    doc.setFontSize(7)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...BRAND_MID)
    doc.text(lbl, cx, y + 15)
    doc.setFontSize(9)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...BRAND_DARK)
    doc.text(val, cx, y + 21)
  })

  y += (sortCode ? 34 : 28) + 10

  // ── ACKNOWLEDGMENT ───────────────────────────────────────────────────────────
  doc.setDrawColor(...BRAND_LIGHT)
  doc.setLineWidth(0.5)
  doc.line(14, y, pageW - 14, y)
  y += 8

  doc.setFontSize(8.5)
  doc.setFont('helvetica', 'italic')
  doc.setTextColor(...BRAND_MID)
  const ack = `This receipt confirms payment of ${formatCurrencyPDF(data.amount)} received from ${data.client_name} on ${formatDate(data.payment_date)}.`
  const ackLines = doc.splitTextToSize(ack, pageW - 28)
  doc.text(ackLines, 14, y)
  y += ackLines.length * 5 + 14

  // ── SIGNATURE LINES ──────────────────────────────────────────────────────────
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(0, 0, 0)
  doc.setLineWidth(0.4)
  doc.setDrawColor(...BRAND_MID)
  doc.line(14, y, 80, y)
  doc.line(pageW - 80, y, pageW - 14, y)
  doc.setFontSize(8)
  doc.setTextColor(...BRAND_MID)
  doc.text('Authorized Signature', 14, y + 5)
  doc.text("Client's Signature", pageW - 80, y + 5)

  // ── FOOTER ───────────────────────────────────────────────────────────────────
  doc.setFillColor(...BRAND_DARK)
  doc.rect(0, pageH - 14, pageW, 14, 'F')
  doc.setFontSize(8)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...BRAND_LIGHT)
  doc.text('Thank you for your business. This is a computer-generated receipt.', pageW / 2, pageH - 7, { align: 'center' })
  doc.setTextColor(...BRAND_MID)
  doc.text(companyWebsite, pageW / 2, pageH - 3, { align: 'center' })

  if (options?.returnBase64) {
    const dataUri = doc.output('datauristring')
    return dataUri.split(',')[1]
  }
  doc.save(`${data.receipt_number}.pdf`)
}
