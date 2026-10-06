/* Generates the Reycord user guide PDF.
   Run: node scripts/generate-user-guide.js  > writes Reycord-User-Guide.pdf */
// Keep in sync with src/config/branding.ts (this script runs outside the TS build)
const BRAND_NAME = 'Reycord'
const { jsPDF } = require('jspdf')
const autoTable = require('jspdf-autotable').default
const fs = require('fs')
const path = require('path')

const DARK = [25, 25, 69], MID = [92, 92, 138], LIGHT = [243, 244, 246]
const ACCENT = [255, 138, 0], WHITE = [255, 255, 255]

const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
const pageW = doc.internal.pageSize.getWidth()
const pageH = doc.internal.pageSize.getHeight()
const M = 18                 // page margin
const BODY_W = pageW - M * 2
let y = 0

function footerAllPages() {
  const pages = doc.getNumberOfPages()
  for (let i = 2; i <= pages; i++) {       // skip cover
    doc.setPage(i)
    doc.setFillColor(...DARK)
    doc.rect(0, pageH - 10, pageW, 10, 'F')
    doc.setFontSize(7); doc.setFont('helvetica', 'normal'); doc.setTextColor(...LIGHT)
    doc.text(BRAND_NAME + ' — User Guide & Operations Manual', M, pageH - 4)
    doc.text(`Page ${i - 1}`, pageW - M, pageH - 4, { align: 'right' })
  }
}

function ensure(space) {
  if (y + space > pageH - 16) { doc.addPage(); y = 18 }
}

function h1(text) {
  ensure(16)
  doc.setFillColor(...DARK)
  doc.rect(M, y, BODY_W, 9, 'F')
  doc.setFillColor(...ACCENT)
  doc.rect(M, y, 2.5, 9, 'F')
  doc.setFontSize(11.5); doc.setFont('helvetica', 'bold'); doc.setTextColor(...WHITE)
  doc.text(text, M + 6, y + 6.2)
  y += 14
}

function h2(text) {
  ensure(12)
  doc.setFontSize(10); doc.setFont('helvetica', 'bold'); doc.setTextColor(...ACCENT)
  doc.text(text, M, y)
  y += 5.5
}

function p(text, opts = {}) {
  doc.setFontSize(opts.size ?? 8.5)
  doc.setFont('helvetica', opts.bold ? 'bold' : 'normal')
  doc.setTextColor(...(opts.color ?? DARK))
  const lines = doc.splitTextToSize(text, BODY_W - (opts.indent ?? 0))
  for (const line of lines) {
    ensure(5)
    doc.text(line, M + (opts.indent ?? 0), y)
    y += 4.2
  }
  y += opts.after ?? 2
}

function bullet(text, opts = {}) {
  doc.setFontSize(8.5)
  doc.setFont('helvetica', 'normal'); doc.setTextColor(...DARK)
  const lines = doc.splitTextToSize(text, BODY_W - 7)
  ensure(lines.length * 4.2 + 1)
  doc.setFont('helvetica', 'bold'); doc.setTextColor(...ACCENT)
  doc.text('•', M + 1.5, y)
  doc.setFont('helvetica', 'normal'); doc.setTextColor(...DARK)
  lines.forEach((line, i) => { if (i > 0) ensure(5); doc.text(line, M + 6, y); y += 4.2 })
  y += opts.after ?? 0.8
}

function step(n, text) {
  doc.setFontSize(8.5)
  const lines = doc.splitTextToSize(text, BODY_W - 9)
  ensure(lines.length * 4.2 + 1)
  doc.setFont('helvetica', 'bold'); doc.setTextColor(...ACCENT)
  doc.text(`${n}.`, M + 1, y)
  doc.setFont('helvetica', 'normal'); doc.setTextColor(...DARK)
  lines.forEach((line, i) => { if (i > 0) ensure(5); doc.text(line, M + 8, y); y += 4.2 })
  y += 0.8
}

function callout(text, title = 'IMPORTANT') {
  doc.setFontSize(8.5); doc.setFont('helvetica', 'normal')
  const lines = doc.splitTextToSize(text, BODY_W - 10)
  const h = lines.length * 4.2 + 10
  ensure(h + 4)
  doc.setFillColor(255, 251, 235)
  doc.setDrawColor(...ACCENT); doc.setLineWidth(0.3)
  doc.roundedRect(M, y, BODY_W, h, 1.5, 1.5, 'FD')
  doc.setFontSize(7); doc.setFont('helvetica', 'bold'); doc.setTextColor(...ACCENT)
  doc.text(title, M + 5, y + 5)
  doc.setFontSize(8.5); doc.setFont('helvetica', 'normal'); doc.setTextColor(...DARK)
  lines.forEach((line, i) => doc.text(line, M + 5, y + 10 + i * 4.2))
  y += h + 4
}

function table(head, body, colStyles = {}) {
  ensure(20)
  autoTable(doc, {
    startY: y,
    head: [head],
    body,
    margin: { left: M, right: M },
    styles: { fontSize: 8, cellPadding: 2, textColor: DARK },
    headStyles: { fillColor: DARK, textColor: WHITE, fontSize: 7.5, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [250, 250, 250] },
    columnStyles: colStyles,
  })
  y = doc.lastAutoTable.finalY + 5
}

// ════════ COVER ════════
doc.setFillColor(...DARK); doc.rect(0, 0, pageW, pageH, 'F')
doc.setFillColor(...ACCENT); doc.rect(0, 0, pageW, 4, 'F')
doc.setTextColor(...WHITE)
doc.setFontSize(13); doc.setFont('helvetica', 'bold')
doc.text(BRAND_NAME.toUpperCase(), M, 50)
doc.setDrawColor(...ACCENT); doc.setLineWidth(0.6)
doc.line(M, 56, M + 60, 56)
doc.setFontSize(30)
doc.text('Track Clients.', M, 105)
doc.text('Record Payments.', M, 118)
doc.setFontSize(15); doc.setTextColor(...ACCENT)
doc.text('User Guide & Operations Manual', M, 132)
doc.setFontSize(9); doc.setFont('helvetica', 'normal'); doc.setTextColor(200, 205, 215)
doc.text('How the system works, how to use it day to day,', M, 150)
doc.text('and the routines that keep the company’s financial records safe.', M, 156)
doc.setFontSize(8)
doc.text(`Version 1.0  •  June 2026`, M, pageH - 30)
doc.text('Internal use only — do not distribute outside the company.', M, pageH - 24)

// ════════ 1. WHAT THE SYSTEM DOES ════════
doc.addPage(); y = 18
h1('1. What This System Does')
p('Reycord is the company’s single source of truth for money: every property sale, every invoice issued, every naira received, and every balance still owed. It replaces spreadsheets and scattered records with one secure platform that the whole finance team shares.')
p('In one sentence: record sales and payments here, and the system handles invoices, receipts, balances, reminders, and reports — while making it impossible to quietly change the past.', { bold: true })
h2('The modules')
table(['Module', 'What it is for'], [
  ['Dashboard', 'Live totals: revenue, collected, outstanding, monthly trend charts.'],
  ['Clients', 'Client records: contact details, photo, their properties, invoices and statement.'],
  ['Properties', 'The plot inventory: estate, plot number, size, price, availability status.'],
  ['Sales', 'A client buying a property: price, date, payment schedule, payment history.'],
  ['Invoices', 'Formal payment requests: line items, VAT, discount, PDF, email/WhatsApp sending.'],
  ['Payments', 'Every naira received (and any reversals/refunds), with bank references.'],
  ['Receipts', 'Auto-generated proof of payment for every payment recorded.'],
  ['Receivables', 'Who owes what and how overdue — the collections report (30/60/90 days).'],
  ['Reconciliation', 'Match bank statement credits to recorded payments (admin only).'],
  ['Email History', 'Log of every invoice/receipt emailed, including failures.'],
  ['Settings', 'Profile, password, email testing, accounting periods, data export.'],
  ['Users', 'Create staff accounts and set roles (admin only).'],
])

// ════════ 2. ROLES ════════
h1('2. Accounts & Roles')
p('Every user logs in with their own email and password. There are two roles, and the difference matters:')
table(['Action', 'Staff', 'Admin'], [
  ['View clients, sales, payments, invoices, reports', 'Yes', 'Yes'],
  ['Create clients, sales, invoices, record payments', 'Yes', 'Yes'],
  ['Send invoices/receipts by email or WhatsApp', 'Yes', 'Yes'],
  ['Download client statements and receivables reports', 'Yes', 'Yes'],
  ['Record a reversal or refund', 'No', 'Yes'],
  ['Archive a sale or invoice', 'No', 'Yes'],
  ['Close or reopen an accounting period', 'No', 'Yes'],
  ['Bank reconciliation', 'No', 'Yes'],
  ['Export all data / manage users', 'No', 'Yes'],
], { 1: { halign: 'center', cellWidth: 22 }, 2: { halign: 'center', cellWidth: 22 } })
callout('Self-registration is disabled. Only an admin can create accounts (Users page). Never share logins — every action is recorded against the account that performed it, and shared logins destroy that accountability.')

// ════════ 3. THE CORE WORKFLOW ════════
h1('3. The Core Workflow — From New Client to Fully Paid')
p('Everything in the system follows one chain. Master this and you have mastered the app:')
p('CLIENT  >  PROPERTY  >  SALE  >  PAYMENT SCHEDULE  >  PAYMENTS  >  RECEIPTS', { bold: true, after: 4 })
step(1, 'Create the client (Clients > New Client): name, phone, email, address, optional passport photo.')
step(2, 'Make sure the property exists (Properties > New Property): estate, plot number, size and the selling price. A property can only be sold once — the system blocks double-selling automatically.')
step(3, 'Record the sale (Sales > New Sale): pick the client, pick the property, enter the agreed sale price and purchase date.')
step(4, 'Generate the payment schedule on the sale page if the client pays in installments: number of installments, frequency (monthly/quarterly), optional down payment. The system splits the balance and tracks each installment’s due date.')
step(5, 'Record payments as money arrives (on the sale page): amount, date, method, bank reference. The system allocates the money to installments oldest-first, updates the balance, and creates a receipt automatically.')
step(6, 'Send the receipt to the client by email or WhatsApp, or download the PDF.')
callout('Record payments ONLY after the money is confirmed in the bank account. The Reconciliation module later matches each recorded payment to a bank statement line — recording unconfirmed money creates mismatches the admin will have to chase.')

// ════════ 4. INVOICES ════════
h1('4. Invoices')
h2('Creating and sending')
step(1, 'Invoices > New Invoice: pick the client (and optionally the sale it relates to).')
step(2, 'Add line items: description, quantity, unit price. Set VAT rate and any discount. Totals calculate automatically.')
step(3, 'Save as DRAFT. A draft can still be edited or deleted freely.')
step(4, 'When you send it (email, WhatsApp, or mark as Sent), the invoice becomes a formal issued document.')
h2('The invoice lifecycle')
table(['Status', 'Meaning', 'Can it be edited?'], [
  ['Draft', 'Work in progress, not yet sent to the client', 'Yes — fully editable, deletable'],
  ['Sent', 'Issued to the client, awaiting payment', 'No — figures are frozen'],
  ['Paid', 'Fully settled', 'No'],
  ['Overdue', 'Past its due date and unpaid', 'No'],
])
callout('Once an invoice leaves Draft, its numbers can never be changed — by anyone, including admins. If an issued invoice is wrong, archive it and issue a new one. This is deliberate: it is what makes the company’s invoices trustworthy in a dispute or audit.')

// ════════ 5. PAYMENTS, MISTAKES & REVERSALS ════════
h1('5. Payments, Mistakes & Reversals')
h2('Rules the system enforces for you')
bullet('A payment cannot exceed what is left on the sale — overpayments are blocked at entry.')
bullet('Payments cannot be edited or deleted once recorded. Money records are permanent.')
bullet('A sale is only marked fully paid when payments actually cover the full price.')
h2('“I entered a wrong payment — what now?”')
p('You never edit or delete it. An admin records a REVERSAL instead (the "Reverse" action on the sale page): a negative entry, dated today, with a reason. The wrong entry and its correction both stay visible — the books show what happened and how it was fixed. Use a REFUND the same way when money is actually returned to a client.')
h2('Bounced payments')
p('If a cheque or transfer bounces after being recorded: admin records a reversal with reason “cheque bounced”. The client’s balance goes back up, the installment reopens, and the client statement shows the full story.')

// ════════ 6. REPORTS ════════
h1('6. Reports & Documents')
h2('Dashboard')
p('Live company position: contracted revenue, total collected, outstanding balance, invoice counts, monthly trend charts. Figures exclude archived records automatically.')
h2('Aged Receivables (the collections report)')
p('Receivables page: every client with a balance, split by how overdue — not yet due, 1–30, 31–60, 61–90, and 90+ days. Work the right-hand columns first: 90+ days is money at risk. Export CSV for the accountant or a management meeting.')
h2('Client Statement of Account')
p('On any client’s profile, click STATEMENT: a bank-style PDF ledger — contract value, every payment, running balance, reversals labeled, next installment due, and the company’s bank details. Hand it to any client who asks “what do I still owe?”, or attach it to collection follow-ups.')
h2('Receipts & invoice PDFs')
p('Every document downloads as a branded PDF with the company’s payment details (Lotus Bank — VITA NOVA GENERAL ENTERPRISES — 1009179526). Receipts capture the figures as they were on the day of issue — later changes never alter an old receipt.')

// ════════ 7. ADMIN OPERATIONS ════════
h1('7. Admin Operations')
h2('Bank Reconciliation (monthly)')
step(1, 'Download the month’s bank statement from the bank as CSV.')
step(2, 'Reconciliation page > upload it. The system reads credits (money in), skips debits, and ignores duplicates if you upload the same file twice.')
step(3, 'For each bank credit the system suggests matching recorded payments (same amount, within 7 days). Click MATCH to link them — the payment then shows a green "cleared" tick on the Payments page.')
step(4, 'Credits that are not client payments (interest, internal transfers): click IGNORE with a reason.')
step(5, 'Finished when Unmatched = 0. Anything left over is either money received but never recorded, or recorded but never received — both need investigating immediately.')
h2('Closing an accounting period (month-end)')
p('Settings > Accounting Periods > pick the month > Close Period. From that moment, nothing dated in that month can be added, changed or removed — reports for that month will read the same forever. Corrections post to the current month via reversals. Reopen exists but should be rare and deliberate.')
h2('Data Export (the backup ritual)')
p('Settings > Data Export > Export All Data downloads every business table as CSV files. Store them in company Google Drive. THIS IS CURRENTLY THE COMPANY’S BACKUP — run it EVERY FRIDAY without fail until automated backups (Supabase Pro) are enabled.', { bold: false })
h2('Users')
p('Users page: create staff accounts, set roles, remove leavers the day they leave. Keep at least two admin accounts at all times, held by different people.')

// ════════ 8. ROUTINES ════════
h1('8. The Operating Routines')
table(['When', 'Who', 'What'], [
  ['Daily (2 min)', 'Finance staff', 'Record confirmed payments; send any pending invoices/receipts; glance at dashboard.'],
  ['Weekly (15 min)', 'Admin', 'FRIDAY EXPORT to Drive; check Email History for failed sends; reconcile the week’s bank credits.'],
  ['Monthly (45 min)', 'Admin', 'Close the prior month; full bank reconciliation to zero; review Receivables 61–90/90+ buckets; review users; check email bounce rate.'],
  ['Quarterly', 'Admin/IT', 'Restore-test a backup; rotate credentials; review security advisories; revisit the Supabase Pro decision.'],
])

// ════════ 9. TROUBLESHOOTING ════════
h1('9. Troubleshooting & FAQ')
table(['Problem', 'What to do'], [
  ['Email won’t send', 'Settings > Email > Test Connection. The error message says exactly what is wrong (key, sender, or block). Failed sends are logged in Email History; resend after fixing.'],
  ['“Period closed” error when saving', 'You are dating an entry into a locked month. Date it today instead; if it truly belongs in the closed month, an admin must decide whether to reopen (rare) or post a current-month correction.'],
  ['“Payment exceeds outstanding”', 'The client is paying more than they owe on that sale. Check the amount and the sale; genuine excess belongs on another sale or as a discussion with management.'],
  ['Cannot edit an invoice', 'It has been issued (Sent/Paid). Archive it and raise a new one — issued documents are permanently frozen.'],
  ['Cannot delete a payment', 'Correct — payments are permanent. Ask an admin to record a reversal.'],
  ['Property missing from sale form', 'It is already sold or reserved. Check Properties for its status.'],
  ['Wrong figures on a screen', 'Refresh first. If still wrong, note client/sale and tell the admin — do NOT try to fix figures by re-entering data.'],
  ['App is down', 'Records are safe in the database. Check internet first, then contact the system administrator.'],
])

// ════════ 10. VITAL INFO ════════
h1('10. Vital Information')
bullet('Where the data lives: a dedicated Supabase (PostgreSQL) cloud database, encrypted in transit, access-controlled per account. The app is hosted on Vercel and deploys automatically from the company’s code repository.')
bullet('Backups: weekly CSV exports to company storage (the Friday ritual) + the full database schema in version control. Recovery procedures are documented in the Disaster Recovery Plan (DR-PLAN.md).')
bullet('Audit trail: every change to clients, properties, sales, payments, invoices and receipts is recorded automatically — what changed, old and new values, who did it, and when. Admins can review it; nobody can edit it.')
bullet('Email: invoices and receipts send via Brevo from vitanovagroupng@outlook.com. Every send (and failure) is logged in Email History.')
bullet('Bank details on documents: Lotus Bank — VITA NOVA GENERAL ENTERPRISES — Account 1009179526. If these ever change, the system administrator updates them once and every future document follows.')
bullet('Security posture: public self-registration disabled; only admins create accounts. Strong unique passwords required. Report a suspected compromised account to the admin immediately — they can reset it in minutes.')
bullet('Support: contact the system administrator for accounts, errors, or training. For changes to how the system works, collect requests and raise them together — small, reviewed changes keep the platform stable.')
callout('Golden rule: this system is the company’s financial memory. Record events when they happen, never invent or back-date entries, and let reversals — not edits — fix mistakes. If you follow that, the books will always tell the truth.', 'THE GOLDEN RULE')

footerAllPages()

const out = path.join(__dirname, '..', 'Reycord-User-Guide.pdf')
fs.writeFileSync(out, Buffer.from(doc.output('arraybuffer')))
console.log('written', out, `(${doc.getNumberOfPages()} pages)`)
