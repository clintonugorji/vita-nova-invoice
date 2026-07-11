import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { Invoice } from '@/types/database'
import { BRAND } from '@/config/branding'
import { formatCurrencyPDF, calculateInvoiceTotals } from '@/lib/utils'
const fmt = formatCurrencyPDF

// Company brand colours (charcoal / grey / white)
const BRAND_DARK: [number, number, number] = [17, 24, 39]    // #111827
const BRAND_MID: [number, number, number]  = [75, 85, 99]    // #4b5563
const BRAND_LIGHT: [number, number, number]= [243, 244, 246] // #f3f4f6
const WHITE: [number, number, number]      = [255, 255, 255]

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

export async function generateInvoicePDF(invoice: Invoice, options?: { returnBase64?: boolean }): Promise<string | void> {
  const doc = new jsPDF()
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()

  const companyName    = BRAND.name
  const companyAddress = 'No.8, Lake Chad Crescent, Maitama, Abuja.'
  const companyPhone   = process.env.NEXT_PUBLIC_COMPANY_PHONE ?? '+2348088880619'
  const companyEmail   = process.env.NEXT_PUBLIC_COMPANY_EMAIL ?? BRAND.supportEmail
  const companyWebsite = process.env.NEXT_PUBLIC_COMPANY_WEBSITE ?? ''

  // Bank account details
  const bankName      = process.env.NEXT_PUBLIC_BANK_NAME    ?? 'Lotus Bank'
  const accountName   = process.env.NEXT_PUBLIC_ACCOUNT_NAME ?? 'VITA NOVA GENERAL ENTERPRISES'
  const accountNumber = process.env.NEXT_PUBLIC_ACCOUNT_NO   ?? '1009179526'
  const sortCode      = process.env.NEXT_PUBLIC_SORT_CODE    ?? ''

  // ── HEADER BAR ───────────────────────────────────────────────────────────────
  doc.setFillColor(...BRAND_DARK)
  doc.rect(0, 0, pageW, 42, 'F')

  // Thin accent stripe at top
  doc.setFillColor(...BRAND_MID)
  doc.rect(0, 0, pageW, 3, 'F')

  // Load & place logo
  const logoDataUrl = await loadImageAsDataUrl(BRAND.logoPath)
  if (logoDataUrl) {
    doc.addImage(logoDataUrl, 'PNG', 10, 6, 28, 28)
  }

  // Company name & address (offset right if logo loaded)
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

  // INVOICE label (right)
  doc.setFontSize(24)
  doc.setFont('helvetica', 'bold')
  doc.text('INVOICE', pageW - 14, 18, { align: 'right' })

  doc.setFontSize(10)
  doc.setFont('helvetica', 'normal')
  doc.text(invoice.invoice_number ?? '', pageW - 14, 28, { align: 'right' })

  // ── BILL TO / INVOICE DETAILS BLOCK ─────────────────────────────────────────
  doc.setTextColor(0, 0, 0)
  let y = 52

  // Section labels
  doc.setFontSize(8)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...BRAND_DARK)
  doc.text('BILL TO', 14, y)
  doc.text('INVOICE DETAILS', pageW / 2 + 4, y)

  // Thin underlines
  doc.setDrawColor(...BRAND_MID)
  doc.setLineWidth(0.3)
  doc.line(14, y + 1.5, 80, y + 1.5)
  doc.line(pageW / 2 + 4, y + 1.5, pageW - 14, y + 1.5)

  y += 7
  doc.setTextColor(0, 0, 0)
  const client = invoice.client as any

  doc.setFontSize(11)
  doc.setFont('helvetica', 'bold')
  doc.text(client?.client_name ?? '—', 14, y)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  y += 5
  if (client?.company_name) { doc.text(client.company_name, 14, y); y += 4 }
  if (client?.email)        { doc.text(client.email, 14, y);        y += 4 }
  if (client?.phone)        { doc.text(client.phone, 14, y);        y += 4 }
  if (client?.address) {
    const wrapped = doc.splitTextToSize(client.address, 82)
    doc.text(wrapped, 14, y)
    y += wrapped.length * 4
  }

  // Invoice detail rows (right column)
  const detailStartY = 59
  const sale = invoice.sale as any
  const detailRows: [string, string][] = [
    ['Invoice Date:', invoice.invoice_date ?? ''],
    ['Due Date:',     invoice.due_date ?? ''],
    ['Status:',       (invoice.status ?? '').toUpperCase()],
  ]
  if (sale?.property) {
    detailRows.push(['Property:', `${sale.property.estate_name} — ${sale.property.plot_number}`])
  }

  doc.setFontSize(9)
  detailRows.forEach(([label, value], i) => {
    const ry = detailStartY + i * 7
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...BRAND_DARK)
    doc.text(label, pageW / 2 + 4, ry)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(0, 0, 0)
    const val = doc.splitTextToSize(String(value), 55)
    doc.text(val, pageW / 2 + 36, ry)
  })

  y = Math.max(y, detailStartY + detailRows.length * 7) + 10

  // ── LINE ITEMS TABLE ─────────────────────────────────────────────────────────
  const items = (invoice.items as any[]) ?? []
  const tableBody = items.map(item => [
    item.description,
    Number(item.quantity).toLocaleString(),
    fmt(item.unit_price),
    fmt(Number(item.quantity) * Number(item.unit_price)),
  ])

  autoTable(doc, {
    startY: y,
    head: [['Description', 'Qty', 'Unit Price', 'Amount']],
    body: tableBody,
    headStyles: {
      fillColor: BRAND_DARK,
      textColor: WHITE,
      fontSize: 9,
      fontStyle: 'bold',
      cellPadding: 4,
    },
    bodyStyles: { fontSize: 9, cellPadding: 3 },
    columnStyles: {
      0: { cellWidth: 'auto' },
      1: { cellWidth: 18, halign: 'center' },
      2: { cellWidth: 44, halign: 'right' },
      3: { cellWidth: 44, halign: 'right' },
    },
    alternateRowStyles: { fillColor: BRAND_LIGHT },
    margin: { left: 14, right: 14 },
    tableLineColor: BRAND_MID,
    tableLineWidth: 0.1,
  })

  const finalY = (doc as any).lastAutoTable.finalY + 8

  // ── TOTALS ───────────────────────────────────────────────────────────────────
  const parsedItems = items.map(i => ({ quantity: Number(i.quantity), unit_price: Number(i.unit_price) }))
  const totals = calculateInvoiceTotals(parsedItems, Number(invoice.vat_rate ?? 0), Number(invoice.discount ?? 0))

  const totalsX = pageW - 14
  let ty = finalY

  const labelX = pageW - 80
  const amtX   = pageW - 14

  doc.setFontSize(9)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(0, 0, 0)
  doc.text('Subtotal:', labelX, ty)
  doc.text(fmt(totals.subtotal), amtX, ty, { align: 'right' })
  ty += 6

  if (totals.discountAmount > 0) {
    doc.setTextColor(220, 38, 38)
    doc.text('Discount:', labelX, ty)
    doc.text(`-${fmt(totals.discountAmount)}`, amtX, ty, { align: 'right' })
    doc.setTextColor(0, 0, 0)
    ty += 6
  }

  doc.text(`VAT (${invoice.vat_rate ?? 0}%):`, labelX, ty)
  doc.text(fmt(totals.vatAmount), amtX, ty, { align: 'right' })
  ty += 4

  doc.setDrawColor(...BRAND_DARK)
  doc.setLineWidth(0.5)
  doc.line(labelX - 4, ty, amtX, ty)
  ty += 6

  // Total due box — full width so label and amount never clash
  doc.setFillColor(...BRAND_DARK)
  doc.roundedRect(14, ty - 4, pageW - 28, 14, 1, 1, 'F')
  doc.setFontSize(11)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...WHITE)
  doc.text('TOTAL DUE:', 22, ty + 5)
  doc.text(fmt(totals.total), pageW - 18, ty + 5, { align: 'right' })
  doc.setTextColor(0, 0, 0)
  ty += 18

  // ── PAID WATERMARK ───────────────────────────────────────────────────────────
  if (invoice.status === 'paid') {
    doc.setFontSize(80)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(34, 197, 94)
    doc.setGState(new (doc as any).GState({ opacity: 0.12 }))
    doc.text('PAID', pageW / 2, pageH / 2 + 10, { align: 'center', angle: 45 })
    doc.setGState(new (doc as any).GState({ opacity: 1 }))
    doc.setTextColor(0, 0, 0)
  }

  // ── BANK ACCOUNT DETAILS ─────────────────────────────────────────────────────
  ty = Math.max(ty, finalY + 40)

  // Box background
  doc.setFillColor(...BRAND_LIGHT)
  doc.setDrawColor(...BRAND_MID)
  doc.setLineWidth(0.3)
  doc.roundedRect(14, ty, pageW - 28, sortCode ? 34 : 28, 2, 2, 'FD')

  doc.setFontSize(8.5)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...BRAND_DARK)
  doc.text('PAYMENT DETAILS', 20, ty + 7)

  doc.setDrawColor(...BRAND_MID)
  doc.setLineWidth(0.3)
  doc.line(20, ty + 9, pageW - 20, ty + 9)

  const labelY = ty + 15
  const valueY = ty + 21

  const bankCols = [
    ['BANK NAME', bankName],
    ['ACCOUNT NAME', accountName],
    ['ACCOUNT NUMBER', accountNumber],
    ...(sortCode ? [['SORT CODE', sortCode]] : []),
  ]

  // Account name is the longest value — give it the widest column,
  // and shrink any value that would still overflow into its neighbour.
  const colWeights = sortCode ? [0.20, 0.40, 0.22, 0.18] : [0.24, 0.46, 0.30]
  let cx = 20
  bankCols.forEach(([label, value], i) => {
    const w = (pageW - 40) * colWeights[i]
    doc.setFontSize(7)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...BRAND_MID)
    doc.text(label, cx, labelY)
    let valueSize = 9
    doc.setFontSize(valueSize)
    doc.setFont('helvetica', 'bold')
    while (valueSize > 6 && doc.getTextWidth(value) > w - 4) {
      valueSize -= 0.5
      doc.setFontSize(valueSize)
    }
    doc.setTextColor(...BRAND_DARK)
    doc.text(value, cx, valueY)
    cx += w
  })

  ty += sortCode ? 42 : 36

  // ── NOTES ────────────────────────────────────────────────────────────────────
  if (invoice.notes) {
    doc.setFontSize(8.5)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...BRAND_DARK)
    doc.text('NOTES', 14, ty)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(60, 60, 60)
    ty += 5
    const noteLines = doc.splitTextToSize(invoice.notes, pageW - 28)
    doc.text(noteLines, 14, ty)
    ty += noteLines.length * 4 + 6
  }

  // ── FOOTER ───────────────────────────────────────────────────────────────────
  doc.setFillColor(...BRAND_DARK)
  doc.rect(0, pageH - 14, pageW, 14, 'F')

  doc.setFontSize(8)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...BRAND_LIGHT)
  doc.text('Thank you for your business.', pageW / 2, pageH - 7, { align: 'center' })
  doc.setTextColor(...BRAND_MID)
  doc.text(companyWebsite, pageW / 2, pageH - 3, { align: 'center' })

  if (options?.returnBase64) {
    const dataUri = doc.output('datauristring')
    return dataUri.split(',')[1] // strip "data:application/pdf;base64," prefix
  }
  doc.save(`${invoice.invoice_number ?? 'invoice'}.pdf`)
}
