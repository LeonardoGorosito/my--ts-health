import { strict as assert } from 'node:assert'

// ==========================================================
// TOMAS DE UN TRATAMIENTO: cuándo toca la última dosis
// startDate es el día (medianoche UTC), firstDoseTime la hora local "HH:MM" y
// tzOffset el getTimezoneOffset() del navegador que la cargó (180 en Argentina).
// ==========================================================

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

type DoseInfo = { startDate: Date; endDate: Date | null; frequencyHours: number; firstDoseTime: string; doseTzOffset: number }

// Última toma que ya llegó (o null si todavía no empezó o ya terminó)
export function lastDoseAt(t: DoseInfo, now: Date): Date | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t.firstDoseTime)
  if (!m || t.frequencyHours < 1) return null
  const s = t.startDate
  const first = Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate(), Number(m[1]), Number(m[2])) + t.doseTzOffset * 60_000
  if (now.getTime() < first) return null
  const step = t.frequencyHours * HOUR
  const dose = first + Math.floor((now.getTime() - first) / step) * step
  // El último día del tratamiento entra completo (hasta la medianoche local)
  if (t.endDate && dose >= t.endDate.getTime() + DAY + t.doseTzOffset * 60_000) return null
  return new Date(dose)
}

// shortcut: chequeo con asserts en vez de un test suite (el API no tiene); correr con `npx tsx src/lib/doses.ts`
if (process.argv[1]?.endsWith('doses.ts')) {
  const base = { startDate: new Date('2026-12-03T00:00:00Z'), endDate: null, frequencyHours: 8, firstDoseTime: '20:00', doseTzOffset: 180 }
  // 20:00 en Argentina = 23:00 UTC
  assert.equal(lastDoseAt(base, new Date('2026-12-03T22:59:00Z')), null)
  assert.equal(lastDoseAt(base, new Date('2026-12-03T23:05:00Z'))?.toISOString(), '2026-12-03T23:00:00.000Z')
  // cada 8 h: la siguiente es 04:00 local = 07:00 UTC
  assert.equal(lastDoseAt(base, new Date('2026-12-04T07:10:00Z'))?.toISOString(), '2026-12-04T07:00:00.000Z')
  // con fin el 4/12: la toma de las 20:00 del 4 entra, la de las 04:00 del 5 no
  const ending = { ...base, endDate: new Date('2026-12-04T00:00:00Z') }
  assert.equal(lastDoseAt(ending, new Date('2026-12-04T23:01:00Z'))?.toISOString(), '2026-12-04T23:00:00.000Z')
  assert.equal(lastDoseAt(ending, new Date('2026-12-05T07:01:00Z')), null)
  assert.equal(lastDoseAt({ ...base, firstDoseTime: '25:99x' }, new Date()), null)
  console.log('doses: ok')
}
