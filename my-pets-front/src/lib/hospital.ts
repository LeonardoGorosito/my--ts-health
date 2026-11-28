import type { Species } from './species'

// ==========================================================
// INTERNACIONES: tipos, textos y cálculo de la planilla
// (el backend está en my-pet-api/src/routes/clinic-hospital.ts)
// ==========================================================

export type DischargeType = 'MEDICAL' | 'VOLUNTARY' | 'TRANSFER' | 'DECEASED'

export type HospOrder = {
  id: string
  drug: string
  presentation: string
  dose: string
  route: string
  frequencyHours: number | null
  times: string | null // "08:00,20:00"
  rateMlH: number | null
  startsAt: string
  endsAt: string | null
  stoppedAt: string | null
  instructions: string | null
  createdBy: string
}

export type HospAdministration = {
  id: string
  orderId: string
  scheduledAt: string
  status: 'GIVEN' | 'SKIPPED'
  doneAt: string
  byName: string
  note: string | null
}

export type HospVitals = {
  id: string
  takenAt: string
  temperatureC: number | null
  heartRate: number | null
  respiratoryRate: number | null
  mucous: string | null
  capillaryRefill: string | null
  painScore: number | null
  appetite: string | null
  urine: string | null
  feces: string | null
  weightKg: number | null
  notes: string | null
  byName: string
}

export type HospNote = { id: string; at: string; text: string; authorName: string }

export type Hospitalization = {
  id: string
  patientId: string
  vetId: string | null
  admittedAt: string
  reason: string
  diagnosis: string | null
  location: string | null
  admissionWeightKg: number | null
  vitalsEveryHours: number | null
  status: 'ACTIVE' | 'DISCHARGED'
  dischargedAt: string | null
  dischargeType: DischargeType | null
  dischargeSummary: string | null
  patient: {
    id: string; name: string; species: Species; sex: 'Macho' | 'Hembra' | null; alerts: string | null; weightKg?: number | null
    client: { id?: string; name: string; lastname: string; phone: string | null }
  }
  vet: { id?: string; user: { name: string; lastname: string } } | null
  orders: HospOrder[]
  administrations: HospAdministration[]
  vitals: HospVitals[]
  notes?: HospNote[]
}

export const ROUTE_LABEL: Record<string, string> = {
  VO: 'Vía oral', SC: 'Subcutánea', IM: 'Intramuscular', IV: 'Endovenosa', TOP: 'Tópica', OTRA: 'Otra vía',
}

export const DISCHARGE_LABEL: Record<DischargeType, string> = {
  MEDICAL: 'Alta médica', VOLUNTARY: 'Alta voluntaria', TRANSFER: 'Derivación', DECEASED: 'Fallecimiento',
}

const HOUR = 3600_000

// Fin efectivo de una indicación (lo que pase primero: fin programado o suspensión)
const orderEnd = (o: HospOrder) => {
  const ends = [o.endsAt, o.stoppedAt].filter(Boolean).map((d) => new Date(d!).getTime())
  return ends.length ? Math.min(...ends) : Infinity
}

// Goteo continuo: fluidoterapia sin horarios (se muestra como barra, no como dosis)
export const isContinuous = (o: HospOrder) => !!o.rateMlH && !o.frequencyHours && !o.times

// Horarios en los que toca una indicación dentro de [from, to)
export function slotsFor(o: HospOrder, from: Date, to: Date): Date[] {
  if (isContinuous(o)) return []
  const start = new Date(o.startsAt).getTime()
  const end = Math.min(orderEnd(o), to.getTime())
  const out: Date[] = []
  if (o.times) {
    // Horarios fijos: cada día del rango, en la hora local de la clínica
    const day = new Date(from.getFullYear(), from.getMonth(), from.getDate())
    for (; day.getTime() < to.getTime(); day.setDate(day.getDate() + 1)) {
      for (const t of o.times.split(',')) {
        const [h, m] = t.split(':').map(Number)
        const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m)
        if (at.getTime() >= Math.max(start, from.getTime()) && at.getTime() < end) out.push(at)
      }
    }
  } else if (o.frequencyHours) {
    const step = o.frequencyHours * HOUR
    // Primer horario dentro del rango
    let t = start + Math.max(0, Math.ceil((from.getTime() - start) / step)) * step
    for (; t < end; t += step) out.push(new Date(t))
  }
  return out
}

// Dosis de la indicación: "1 comprimido · VO · cada 8 h" / "Ringer lactato · IV · 20 ml/h"
export function orderSummary(o: HospOrder) {
  const freq = o.times ? `a las ${o.times.split(',').join(', ')}` : o.frequencyHours ? `cada ${o.frequencyHours} h` : 'continuo'
  return [o.dose, o.route, o.rateMlH ? `${o.rateMlH.toLocaleString('es-AR')} ml/h` : null, freq].filter(Boolean).join(' · ')
}

// Días de internación ("Día 3")
export const hospitalDay = (admittedAt: string, at = new Date()) => {
  const a = new Date(admittedAt)
  const start = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime()
  const today = new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime()
  return Math.round((today - start) / (24 * HOUR)) + 1
}

// "AAAA-MM-DDTHH:MM" local para <input type="datetime-local">
export const toLocalInput = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

// Próximo control según la frecuencia indicada (null si no hay frecuencia)
export function nextVitalsDue(h: Pick<Hospitalization, 'vitalsEveryHours' | 'admittedAt' | 'vitals'>) {
  if (!h.vitalsEveryHours) return null
  const last = h.vitals.length ? h.vitals[h.vitals.length - 1].takenAt : h.admittedAt
  return new Date(new Date(last).getTime() + h.vitalsEveryHours * HOUR)
}
