import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { Invoice } from '@/types/database'
import { formatCurrency, calculateInvoiceTotals } from '@/lib/utils'

export function generateInvoicePDF(invoice: Invoice) {
  const doc = new jsPDF()
  const pageW = doc.internal.pageSize.getWidth()

  const companyName = process.env.NEXT_PUBLIC_COMPANY_NAME ?? 'VITA NOVA GROUP'
  const companyAddress = process.env.NEXT_PUBLIC_COMPANY_ADDRESS ?? 'Lagos, Nigeria'
  const companyPhone = process.env.NEXT_PUBLIC_COMPANY_PHONE ?? ''
  const companyEmail = process.env.NEXT_PUBLIC_COMPANY_EMAIL ?? ''

  // Header bar
  doc.setFillColor(120, 53, 15) // amber-900
  doc.rect(0, 0, pageW, 38, 'F')

  doc.setTextColor(255, 255, 255)
  doc.setFontSize(20)
  doc.setFont('helvetica', 'bold')
  doc.text(companyName, 14, 16)

  doc.setFontSize(9)
  doc.setFont('helvetica', 'normal')
  doc.text(companyAddress, 14, 24)
  if (companyPhone) doc.text(companyPhone, 14, 30)
  if (companyEmail) doc.text(companyEmail, 14, 36)

  // Invoice title (right side)
  doc.setFontSize(26)
  doc.setFont('helvetica', 'bold')
  doc.text('INVOICE', pageW - 14, 20, { align: 'right' })

  doc.setFontSize(10)
  doc.setFont('helvetica', 'normal')
  doc.text(invoice.invoice_number ?? '', pageW - 14, 30, { align: 'right' })

  // Reset text color
  doc.setTextColor(0, 0, 0)

  // Bill To / Invoice Details block
  let y = 50

  doc.setFontSize(9)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(120, 53, 15)
  doc.text('BILL TO', 14, y)
  doc.text('INVOICE DETAILS', pageW / 2, y)

  doc.setTextColor(0, 0, 0)
  doc.setFont('helvetica', 'normal')
  y += 6

  const client = invoice.client as any
  doc.setFontSize(11)
  doc.setFont('helvetica', 'bold')
  doc.text(client?.client_name ?? '—', 14, y)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  y += 5
  if (client?.company_name) { doc.text(client.company_name, 14, y); y += 4 }
  if (client?.email) { doc.text(client.email, 14, y); y += 4 }
  if (client?.phone) { doc.text(client.phone, 14, y); y += 4 }
  if (client?.address) {
    const wrapped = doc.splitTextToSize(client.address, 85)
    doc.text(wrapped, 14, y)
    y += wrapped.length * 4
  }

  // Invoice detail rows (right column)
  const detailY = 56
  const detailRows = [
    ['Invoice Date:', invoice.invoice_date ?? ''],
    ['Due Date:', invoice.due_date ?? ''],
    ['Status:', (invoice.status ?? '').toUpperCase()],
  ]
  const sale = invoice.sale as any
  if (sale?.property) {
    detailRows.push(['Property:', `${sale.property.estate_name} — ${sale.property.plot_number}`])
  }
  detailRows.forEach(([label, value], i) => {
    doc.setFont('helvetica', 'bold')
    doc.text(label, pageW / 2, detailY + i * 6)
    doc.setFont('helvetica', 'normal')
    doc.text(String(value), pageW / 2 + 30, detailY + i * 6)
  })

  y = Math.max(y, detailY + detailRows.length * 6) + 8

  // Items table
  const items = (invoice.items as any[]) ?? []
  const tableBody = items.map(item => [
    item.description,
    Number(item.quantity).toLocaleString(),
    formatCurrency(item.unit_price),
    formatCurrency(Number(item.quantity) * Number(item.unit_price)),
  ])

  autoTable(doc, {
    startY: y,
    head: [['Description', 'Qty', 'Unit Price', 'Amount']],
    body: tableBody,
    headStyles: { fillColor: [120, 53, 15], textColor: 255, fontSize: 9, fontStyle: 'bold' },
    bodyStyles: { fontSize: 9 },
    columnStyles: {
      0: { cellWidth: 'auto' },
      1: { cellWidth: 20, halign: 'center' },
      2: { cellWidth: 42, halign: 'right' },
      3: { cellWidth: 42, halign: 'right' },
    },
    alternateRowStyles: { fillColor: [254, 243, 199] },
    margin: { left: 14, right: 14 },
  })

  const finalY = (doc as any).lastAutoTable.finalY + 6

  // Totals
  const parsedItems = items.map(i => ({ quantity: Number(i.quantity), unit_price: Number(i.unit_price) }))
  const totals = calculateInvoiceTotals(parsedItems, Number(invoice.vat_rate ?? 0), Number(invoice.discount ?? 0))

  const totalsX = pageW - 14
  let ty = finalY

  doc.setFontSize(9)
  doc.setFont('helvetica', 'normal')
  doc.text('Subtotal:', totalsX - 50, ty)
  doc.text(formatCurrency(totals.subtotal), totalsX, ty, { align: 'right' })
  ty += 6

  if (totals.discountAmount > 0) {
    doc.setTextColor(220, 38, 38)
    doc.text('Discount:', totalsX - 50, ty)
    doc.text(`-${formatCurrency(totals.discountAmount)}`, totalsX, ty, { align: 'right' })
    doc.setTextColor(0, 0, 0)
    ty += 6
  }

  doc.text(`VAT (${invoice.vat_rate}%):`, totalsX - 50, ty)
  doc.text(formatCurrency(totals.vatAmount), totalsX, ty, { align: 'right' })
  ty += 2

  doc.setLineWidth(0.4)
  doc.setDrawColor(120, 53, 15)
  doc.line(totalsX - 65, ty, totalsX, ty)
  ty += 5

  doc.setFontSize(11)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(120, 53, 15)
  doc.text('TOTAL DUE:', totalsX - 50, ty)
  doc.text(formatCurrency(totals.total), totalsX, ty, { align: 'right' })
  doc.setTextColor(0, 0, 0)
  ty += 10

  // PAID watermark
  if (invoice.status === 'paid') {
    doc.setFontSize(72)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(34, 197, 94)
    doc.setGState(new (doc as any).GState({ opacity: 0.15 }))
    doc.text('PAID', pageW / 2, doc.internal.pageSize.getHeight() / 2, { align: 'center', angle: 45 })
    doc.setGState(new (doc as any).GState({ opacity: 1 }))
    doc.setTextColor(0, 0, 0)
  }

  // Notes
  if (invoice.notes) {
    doc.setFontSize(9)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(120, 53, 15)
    doc.text('NOTES', 14, ty)
    doc.setTextColor(0, 0, 0)
    doc.setFont('helvetica', 'normal')
    ty += 5
    const noteLines = doc.splitTextToSize(invoice.notes, pageW - 28)
    doc.text(noteLines, 14, ty)
    ty += noteLines.length * 4 + 6
  }

  // Footer
  const footerY = doc.internal.pageSize.getHeight() - 12
  doc.setFontSize(8)
  doc.setTextColor(156, 163, 175)
  doc.setFont('helvetica', 'normal')
  doc.text('Thank you for your business.', pageW / 2, footerY, { align: 'center' })

  doc.save(`${invoice.invoice_number ?? 'invoice'}.pdf`)
}
