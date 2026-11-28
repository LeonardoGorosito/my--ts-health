// ==========================================================
// PRECIOS, COBROS Y CAJA DE LA CLÍNICA: tipos y textos
// (backend: my-pet-api/src/routes/clinic-billing.ts)
// ==========================================================

export type PaymentMethod = 'CASH' | 'DEBIT' | 'CREDIT' | 'TRANSFER' | 'MERCADOPAGO' | 'OTHER'
export type SaleStatus = 'PENDING' | 'PAID' | 'VOID'
export type ItemKind = 'SERVICE' | 'PRODUCT' | 'OTHER'

export type ClinicService = { id: string; name: string; category: string; price: number }

export type CatalogProduct = { id: string; name: string; presentation: string; unit: string; kind: string; salePrice: number | null; tracked: boolean; stock: number | null }

export type SaleItemInput = {
  kind: ItemKind
  serviceId?: string | null
  productId?: string | null
  description: string
  quantity: number
  unitPrice: number
  discount: number
}

export type Payment = { id: string; amount: number; method: PaymentMethod; at: string; byName: string; note: string | null; voidedAt: string | null }

export type Sale = {
  id: string
  number: number
  date: string
  subtotal: number
  discount: number
  total: number
  paid: number
  status: SaleStatus
  notes: string | null
  receiptCode: string
  createdBy: string
  voidedAt: string | null
  voidReason: string | null
  recordId: string | null
  appointmentId: string | null
  hospitalizationId: string | null
  client: { id: string; name: string; lastname: string; phone: string | null; dni?: string | null }
  items: (SaleItemInput & { id: string; total: number })[]
  payments?: Payment[]
  patient?: { id: string; name: string; species: string } | null
}

export const METHOD_LABEL: Record<PaymentMethod, string> = {
  CASH: 'Efectivo',
  DEBIT: 'Débito',
  CREDIT: 'Crédito',
  TRANSFER: 'Transferencia',
  MERCADOPAGO: 'Mercado Pago',
  OTHER: 'Otro',
}

export const STATUS_LABEL: Record<SaleStatus, string> = {
  PENDING: 'Con saldo',
  PAID: 'Pagado',
  VOID: 'Anulado',
}

export const STATUS_CLASS: Record<SaleStatus, string> = {
  PENDING: 'bg-amber-50 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200',
  PAID: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200',
  VOID: 'bg-gray-100 text-gray-500 line-through dark:bg-zinc-800 dark:text-gray-500',
}

export const CASH_MOVEMENT_LABEL: Record<string, string> = {
  EXPENSE: 'Gasto / proveedor',
  WITHDRAWAL: 'Retiro',
  DEPOSIT: 'Ingreso de efectivo',
}

// "$ 12.500" / "$ 1.234,50"
export const ars = (n: number) =>
  new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 }).format(n)

// Lee un importe escrito a mano ("12.500", "1234,5")
export function parseMoney(s: string) {
  const clean = s.replace(/\$|\s/g, '')
  const normalized = clean.includes(',') ? clean.replace(/\./g, '').replace(',', '.') : clean.replace(/\.(?=\d{3}(\D|$))/g, '')
  const n = Number(normalized)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN
}

export const lineTotal = (i: Pick<SaleItemInput, 'quantity' | 'unitPrice' | 'discount'>) => Math.max(0, Math.round((i.quantity * i.unitPrice - i.discount) * 100) / 100)

// Link público del recibo (para mandar por WhatsApp)
export const receiptUrl = (code: string) => `${window.location.origin}/recibo/${code}`
