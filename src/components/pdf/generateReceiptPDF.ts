import jsPDF from 'jspdf'
import { formatCurrency, formatDate } from '@/lib/utils'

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

export function generateReceiptPDF(data: ReceiptData) {
  const doc = new jsPDF()
  const pageW = doc.internal.pageSize.getWidth()

  const companyName = process.env.NEXT_PUBLIC_COMPANY_NAME ?? 'VITA NOVA GROUP'
  const companyAddress = process.env.NEXT_PUBLIC_COMPANY_ADDRESS ?? 'Lagos, Nigeria'
  const companyPhone = process.env.NEXT_PUBLIC_COMPANY_PHONE ?? ''

  // Header bar
  doc.setFillColor(120, 53, 15)
  doc.rect(0, 0, pageW, 38, 'F')

  doc.setTextColor(255, 255, 255)
  doc.setFontSize(20)
  doc.setFont('helvetica', 'bold')
  doc.text(companyName, 14, 16)
  doc.setFontSize(9)
  doc.setFont('helvetica', 'normal')
  doc.text(companyAddress, 14, 24)
  if (companyPhone) doc.text(companyPhone, 14, 30)

  doc.setFontSize(24)
  doc.setFont('helvetica', 'bold')
  doc.text('RECEIPT', pageW - 14, 20, { align: 'right' })
  doc.setFontSize(10)
  doc.setFont('helvetica', 'normal')
  doc.text(data.receipt_number, pageW - 14, 30, { align: 'right' })

  doc.setTextColor(0, 0, 0)

  // Decorative line
  doc.setDrawColor(120, 53, 15)
  doc.setLineWidth(1)
  doc.line(14, 44, pageW - 14, 44)

  let y = 56

  // Received From
  doc.setFontSize(10)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(120, 53, 15)
  doc.text('RECEIVED FROM', 14, y)
  doc.setTextColor(0, 0, 0)
  doc.setFont('helvetica', 'normal')
  y += 7

  doc.setFontSize(13)
  doc.setFont('helvetica', 'bold')
  doc.text(data.client_name, 14, y)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  y += 6
  if (data.client_email) { doc.text(data.client_email, 14, y); y += 5 }
  if (data.client_phone) { doc.text(data.client_phone, 14, y); y += 5 }

  // Payment amount box
  doc.setFillColor(254, 243, 199)
  doc.setDrawColor(217, 119, 6)
  doc.roundedRect(14, y + 4, pageW - 28, 24, 3, 3, 'FD')
  doc.setFontSize(12)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(120, 53, 15)
  doc.text('AMOUNT PAID', pageW / 2, y + 13, { align: 'center' })
  doc.setFontSize(20)
  doc.text(formatCurrency(data.amount), pageW / 2, y + 23, { align: 'center' })
  doc.setTextColor(0, 0, 0)
  y += 38

  // Payment details grid
  const details: [string, string][] = [
    ['Payment Date', formatDate(data.payment_date)],
    ['Payment Method', (data.payment_method ?? 'N/A').replace('_', ' ').toUpperCase()],
    ['Reference Number', data.reference_number ?? '—'],
  ]
  if (data.property_name) {
    details.push(['Property', `${data.property_name} — Plot ${data.plot_number ?? ''}`])
  }
  if (data.sale_price) {
    details.push(['Sale Price', formatCurrency(data.sale_price)])
  }

  doc.setFontSize(9)
  details.forEach(([label, value], i) => {
    const row = Math.floor(i / 2)
    const col = i % 2
    const bx = 14 + col * (pageW / 2 - 14)
    const by = y + row * 16

    doc.setFont('helvetica', 'bold')
    doc.setTextColor(107, 114, 128)
    doc.text(label, bx, by)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(17, 24, 39)
    doc.text(value, bx, by + 6)
  })

  const rowsUsed = Math.ceil(details.length / 2)
  y += rowsUsed * 16 + 10

  // Divider
  doc.setLineWidth(0.3)
  doc.setDrawColor(229, 231, 235)
  doc.line(14, y, pageW - 14, y)
  y += 10

  // Acknowledgment
  doc.setFontSize(9)
  doc.setFont('helvetica', 'italic')
  doc.setTextColor(107, 114, 128)
  const ack = `This receipt confirms payment of ${formatCurrency(data.amount)} received from ${data.client_name} on ${formatDate(data.payment_date)}.`
  const ackLines = doc.splitTextToSize(ack, pageW - 28)
  doc.text(ackLines, 14, y)
  y += ackLines.length * 5 + 10

  // Signature lines
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(0, 0, 0)
  doc.setLineWidth(0.4)
  doc.setDrawColor(156, 163, 175)
  doc.line(14, y + 12, 80, y + 12)
  doc.line(pageW - 80, y + 12, pageW - 14, y + 12)
  doc.setFontSize(8)
  doc.setTextColor(107, 114, 128)
  doc.text('Authorized Signature', 14, y + 17)
  doc.text("Client's Signature", pageW - 80, y + 17)

  // Footer
  const footerY = doc.internal.pageSize.getHeight() - 10
  doc.setFontSize(7.5)
  doc.setTextColor(156, 163, 175)
  doc.text('Thank you for your business. This is a computer-generated receipt.', pageW / 2, footerY, { align: 'center' })

  doc.save(`${data.receipt_number}.pdf`)
}
