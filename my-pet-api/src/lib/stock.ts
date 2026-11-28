import { Prisma } from '@prisma/client'
import { prisma } from '../db.js'

// ==========================================================
// STOCK: descuentos y reversiones (etapa 4)
// Las salidas se toman primero del lote que vence antes (FEFO), salvo que se indique el lote.
// Todo movimiento queda registrado en StockMovement.
// ==========================================================

type Tx = Prisma.TransactionClient
type OutType = 'USE' | 'ADJUST' | 'WASTE' | 'EXPIRED'

export class StockError extends Error {}

// Saca `quantity` (> 0) del producto. Devuelve los lotes usados.
export async function takeFromStock(
  tx: Tx,
  opts: { clinicId: string; productId: string; quantity: number; lotId?: string | null; type: OutType; reason?: string | null; preventiveId?: string | null; saleId?: string | null; byName: string },
) {
  const { clinicId, productId, quantity } = opts
  const lots = opts.lotId
    ? await tx.stockLot.findMany({ where: { id: opts.lotId, clinicId, productId } })
    : await tx.stockLot.findMany({
        where: { clinicId, productId, quantity: { gt: 0 } },
        // FEFO: primero lo que vence antes; sin vencimiento, al final
        orderBy: [{ expiresAt: { sort: 'asc', nulls: 'last' } }, { receivedAt: 'asc' }],
      })
  if (opts.lotId && lots.length === 0) throw new StockError('El lote no existe')
  const available = lots.reduce((sum, l) => sum + l.quantity, 0)
  if (available + 1e-9 < quantity) throw new StockError(`No alcanza el stock: quedan ${available.toLocaleString('es-AR')}`)

  let remaining = quantity
  const used: { lotId: string; lot: string; quantity: number }[] = []
  for (const lot of lots) {
    if (remaining <= 1e-9) break
    const take = Math.min(lot.quantity, remaining)
    if (take <= 0) continue
    await tx.stockLot.update({ where: { id: lot.id }, data: { quantity: { decrement: take } } })
    await tx.stockMovement.create({
      data: {
        clinicId, productId, lotId: lot.id, type: opts.type, quantity: -take,
        reason: opts.reason ?? null, preventiveId: opts.preventiveId ?? null, saleId: opts.saleId ?? null, byName: opts.byName,
      },
    })
    used.push({ lotId: lot.id, lot: lot.lot, quantity: take })
    remaining -= take
  }
  return used
}

// Devuelve al stock lo que había descontado una vacuna/desparasitación (al borrarla o cambiarle el lote)
export async function revertPreventiveStock(tx: Tx, preventiveId: string, byName: string) {
  const moves = await tx.stockMovement.findMany({ where: { preventiveId, type: 'USE' } })
  for (const m of moves) {
    if (m.lotId) await tx.stockLot.update({ where: { id: m.lotId }, data: { quantity: { increment: -m.quantity } } }).catch(() => undefined)
    await tx.stockMovement.create({
      data: {
        clinicId: m.clinicId, productId: m.productId, lotId: m.lotId, type: 'ADJUST', quantity: -m.quantity,
        reason: 'Se corrigió o borró la aplicación', byName,
      },
    })
    // El movimiento original deja de apuntar a la aplicación (ya se compensó)
    await tx.stockMovement.update({ where: { id: m.id }, data: { preventiveId: null } })
  }
}

// Devuelve al stock lo vendido en un cobro que se anula
export async function revertSaleStock(tx: Tx, saleId: string, byName: string) {
  const moves = await tx.stockMovement.findMany({ where: { saleId, type: 'USE' } })
  for (const m of moves) {
    if (m.lotId) await tx.stockLot.update({ where: { id: m.lotId }, data: { quantity: { increment: -m.quantity } } }).catch(() => undefined)
    await tx.stockMovement.create({
      data: { clinicId: m.clinicId, productId: m.productId, lotId: m.lotId, type: 'ADJUST', quantity: -m.quantity, reason: 'Se anuló el cobro', byName },
    })
    await tx.stockMovement.update({ where: { id: m.id }, data: { saleId: null } })
  }
}

