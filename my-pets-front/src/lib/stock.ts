// ==========================================================
// STOCK DE LA CLÍNICA: tipos y textos (backend: my-pet-api/src/routes/clinic-stock.ts)
// ==========================================================

export type ProductKind = 'MEDICATION' | 'VACCINE' | 'SUPPLY' | 'RETAIL'
export type MovementType = 'IN' | 'USE' | 'ADJUST' | 'WASTE' | 'EXPIRED'

export type StockLot = {
  id: string
  lot: string
  expiresAt: string | null
  quantity: number
  initialQuantity: number
  unitCost: number | null
  supplier: string | null
  receivedAt: string
}

export type StockProduct = {
  id: string
  name: string
  presentation: string
  defaultDose: string | null
  kind: ProductKind
  unit: string
  minStock: number | null
  tracked: boolean
  lots: StockLot[]
  total: number
  nextExpiry: string | null
  low: boolean
  expiringSoon: boolean
  expired: boolean
}

export type StockMovement = {
  id: string
  type: MovementType
  quantity: number
  reason: string | null
  byName: string
  at: string
  lot: { lot: string } | null
}

export type LotOption = StockLot & { product: { id: string; name: string; presentation: string; kind: ProductKind; unit: string } }

export const KIND_LABEL: Record<ProductKind, string> = {
  MEDICATION: 'Medicamento',
  VACCINE: 'Vacuna',
  SUPPLY: 'Insumo',
  RETAIL: 'Venta',
}

export const MOVEMENT_LABEL: Record<MovementType, string> = {
  IN: 'Ingreso',
  USE: 'Uso',
  ADJUST: 'Ajuste',
  WASTE: 'Merma',
  EXPIRED: 'Vencido',
}

export const UNITS = ['unidad', 'dosis', 'comprimido', 'ampolla', 'frasco', 'ml', 'pipeta', 'caja', 'bolsa', 'kg']

// "12 ampollas" / "1,5 ml"
export function qty(n: number, unit: string) {
  const value = Number.isInteger(n) ? n.toString() : n.toLocaleString('es-AR', { maximumFractionDigits: 2 })
  if (n === 1 || ['ml', 'kg'].includes(unit) || unit.endsWith('s')) return `${value} ${unit}`
  const plural = unit.endsWith('d') || unit.endsWith('l') ? `${unit}es` : `${unit}s`
  return `${value} ${plural}`
}

// Días hasta el vencimiento de un lote (fecha de calendario)
export function daysToExpiry(iso: string) {
  const d = new Date(iso)
  const exp = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
  const now = new Date()
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((exp - today) / 86_400_000)
}
