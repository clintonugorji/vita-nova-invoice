export type UserRole = 'admin' | 'staff'
export type WhatsAppMessageType = 'invoice' | 'payment_due' | 'overdue' | 'payment_confirmation'
export type WhatsAppStatus = 'sent' | 'delivered' | 'read' | 'failed'
export type PropertyStatus = 'available' | 'reserved' | 'sold'
export type InvoiceStatus = 'draft' | 'sent' | 'paid' | 'overdue'
export type EmailType = 'invoice' | 'receipt'
export type EmailStatus = 'pending' | 'sent' | 'failed'

export interface Profile {
  id: string
  full_name: string
  role: UserRole
  created_at: string
}

export interface Client {
  id: string
  client_name: string
  company_name: string | null
  email: string | null
  phone: string | null
  address: string | null
  passport_url: string | null
  notes: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface Property {
  id: string
  estate_name: string
  plot_number: string
  plot_size: string | null
  selling_price: number
  status: PropertyStatus
  total_units: number | null   // null = unknown; capacity not enforced
  created_at: string
  updated_at: string
}

export interface Sale {
  id: string
  client_id: string
  property_id: string
  sale_price: number
  purchase_date: string
  unit_number: string | null
  created_at: string
  updated_at: string
  // joined
  client?: Client
  property?: Property
  payments?: Payment[]
  total_paid?: number
  outstanding_balance?: number
}

export type PaymentEntryType = 'payment' | 'reversal' | 'refund'

export interface Payment {
  id: string
  sale_id: string
  amount: number
  payment_date: string
  payment_method: string | null
  reference_number: string | null
  created_at: string
  entry_type?: PaymentEntryType
  reverses_payment_id?: string | null
  reason?: string | null
  // joined
  sale?: Sale
  receipt?: Receipt
}

export interface Invoice {
  id: string
  invoice_number: string
  client_id: string
  sale_id: string | null
  invoice_date: string
  due_date: string
  vat_rate: number
  discount: number
  status: InvoiceStatus
  notes: string | null
  public_token: string | null
  created_at: string
  updated_at: string
  // joined
  client?: Client
  sale?: Sale
  items?: InvoiceItem[]
  subtotal?: number
  vat_amount?: number
  total?: number
}

export interface InvoiceItem {
  id: string
  invoice_id: string
  description: string
  quantity: number
  unit_price: number
  // computed
  line_total?: number
}

export interface Receipt {
  id: string
  receipt_number: string
  payment_id: string
  client_id: string
  created_at: string
  // joined
  payment?: Payment
  client?: Client
}

export type BankLineStatus = 'unmatched' | 'matched' | 'ignored'

export interface BankStatementLine {
  id: string
  statement_date: string
  amount: number
  description: string | null
  reference: string | null
  bank_name: string | null
  status: BankLineStatus
  matched_payment_id: string | null
  ignore_reason: string | null
  imported_by: string | null
  created_at: string
  // joined
  payment?: Payment
}

export interface EmailHistory {
  id: string
  recipient_email: string
  subject: string | null
  type: EmailType | null
  reference_id: string | null
  status: EmailStatus
  sent_at: string | null
  created_at: string
}

export type ScheduleStatus = 'pending' | 'partial' | 'paid' | 'overdue'
export type ScheduleFrequency = 'monthly' | 'quarterly' | 'biannual' | 'annual'

export interface PaymentSchedule {
  id: string
  sale_id: string
  installment_number: number
  due_date: string
  amount: number
  paid_amount: number
  status: ScheduleStatus
  created_at: string
  // joined
  sale?: Sale
}

export interface DashboardStats {
  total_clients: number
  total_properties: number
  properties_sold: number
  total_revenue: number            // contracted sale value (revenue basis)
  outstanding_balance: number      // per-sale clamped, never negative
  invoices_sent: number
  overdue_invoices: number
  total_collected?: number         // total payments received
  invoiced_value?: number          // non-draft invoice value (reference)
  total_payments?: number          // count of payment records
}

export interface MonthlyData {
  month: string
  revenue: number
  payments: number
  outstanding: number
}

export interface WhatsAppMessage {
  id: string
  client_id: string | null
  phone_number: string
  message_type: WhatsAppMessageType
  template_name: string
  wa_message_id: string | null
  reference_id: string | null
  status: WhatsAppStatus
  error_message: string | null
  sent_at: string
  delivered_at: string | null
  read_at: string | null
  failed_at: string | null
  created_at: string
  // joined
  client?: Client
}
