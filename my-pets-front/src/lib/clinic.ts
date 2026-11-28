import { useQuery } from '@tanstack/react-query'
import { api } from './axios'
import type { Species } from './species'

// ==========================================================
// CLÍNICAS VETERINARIAS: tipos, textos y la clínica activa del usuario
// (el backend está en my-pet-api/src/routes/clinics.ts)
// ==========================================================

export type ClinicRole = 'OWNER' | 'VET' | 'STAFF'
export type LicenseStatus = 'PENDING' | 'APPROVED' | 'REJECTED'
export type RecordType = 'CONSULTATION' | 'CONTROL' | 'EMERGENCY' | 'SURGERY' | 'OTHER'

export type Clinic = {
  id: string
  name: string
  address: string
  city: string
  province: string
  phone: string
  email: string | null
  logoUrl: string | null
  trialEndsAt: string
}

// Plan de la clínica (backend: my-pet-api/src/lib/clinic-plan.ts)
export type ClinicSubscription = {
  tier: 'TRIAL' | 'ACTIVE' | 'EXPIRED'
  trialEndsAt: string
  planExpiresAt: string | null
  trialDaysLeft: number
  seats: number | null // null = sin límite (prueba)
  vetsUsed: number
  readOnly: boolean
}

export type Membership = {
  subscription: ClinicSubscription
  memberId: string
  role: ClinicRole
  licenseNumber: string | null
  licenseIssuer: string | null
  licenseStatus: LicenseStatus | null
  licenseNote: string | null
  clinic: Clinic
}

export type ClinicClient = {
  id: string
  name: string
  lastname: string
  dni: string | null
  phone: string | null
  email: string | null
  address: string | null
  notes: string | null
}

export type ClinicPatient = {
  id: string
  clientId: string
  name: string
  species: Species
  breed: string | null
  sex: 'Macho' | 'Hembra' | null
  birthDate: string | null
  coat: string | null
  microchip: string | null
  isCastrated: boolean
  weightKg: number | null
  alerts: string | null
  deceasedAt: string | null
}

export type ClinicalRecord = {
  id: string
  date: string
  type: RecordType
  reason: string
  anamnesis: string | null
  weightKg: number | null
  temperatureC: number | null
  heartRate: number | null
  respiratoryRate: number | null
  mucous: string | null
  capillaryRefill: string | null
  hydration: string | null
  bodyCondition: number | null
  physicalExam: string | null
  presumptiveDx: string | null
  finalDx: string | null
  treatment: string | null
  nextControl: string | null
  sharedWithOwner: boolean
  ownerNote: string | null
  author: { role: ClinicRole; licenseNumber: string | null; user: { name: string; lastname: string } } | null
}

export type Preventive = {
  id: string
  kind: 'VACCINE' | 'DEWORMING'
  name: string
  lot: string | null
  route: 'INTERNA' | 'EXTERNA' | null
  dateApplied: string
  nextDueDate: string | null
  stockLotId?: string | null // lote del stock del que salió (descontó 1)
}

export type ClinicAttachment = { id: string; name: string; url: string; fileType: string; createdAt: string }

// Lo que carga la familia en su app (solo si el paciente se vinculó con el código del dueño)
export type FamilyRecord = {
  specialNeeds: string | null
  vaccinations: { id: string; name: string; dateApplied: string; nextDueDate: string | null }[]
  dewormings: { id: string; name: string; type: string; dateApplied: string; nextDueDate: string | null }[]
  medicalHistory: { id: string; date: string; title: string; description: string }[]
  treatments: { id: string; name: string; dose: string | null; frequencyHours: number; startDate: string; endDate: string | null; notes: string | null }[]
  weights: { id: string; date: string; weightKg: number; note: string | null }[]
  attachments: { id: string; name: string; url: string; createdAt: string }[]
}

export type PatientDetail = ClinicPatient & {
  petId: string | null
  client: ClinicClient & { userId: string | null }
  records: ClinicalRecord[]
  preventives: Preventive[]
  attachments: ClinicAttachment[]
  familyRecord: FamilyRecord | null
}

export const ROLE_LABEL: Record<ClinicRole, string> = {
  OWNER: 'Administra la clínica',
  VET: 'Veterinario/a',
  STAFF: 'Recepción',
}

export const RECORD_TYPE_LABEL: Record<RecordType, string> = {
  CONSULTATION: 'Consulta',
  CONTROL: 'Control',
  EMERGENCY: 'Urgencia',
  SURGERY: 'Cirugía',
  OTHER: 'Otro',
}

export const LICENSE_LABEL: Record<LicenseStatus, string> = {
  PENDING: 'Matrícula en revisión',
  APPROVED: 'Matrícula aprobada',
  REJECTED: 'Matrícula rechazada',
}

export const PROVINCES = [
  'Buenos Aires', 'CABA', 'Catamarca', 'Chaco', 'Chubut', 'Córdoba', 'Corrientes', 'Entre Ríos', 'Formosa',
  'Jujuy', 'La Pampa', 'La Rioja', 'Mendoza', 'Misiones', 'Neuquén', 'Río Negro', 'Salta', 'San Juan',
  'San Luis', 'Santa Cruz', 'Santa Fe', 'Santiago del Estero', 'Tierra del Fuego', 'Tucumán',
]

// Qué puede hacer cada rol (el backend lo controla igual; ver CAN en lib/clinic.ts del API)
export const canClinical = (role?: ClinicRole) => role === 'OWNER' || role === 'VET'
export const canDelete = canClinical
export const canManage = (role?: ClinicRole) => role === 'OWNER'

// Clínicas del usuario. La "activa" es la primera (casi siempre hay una sola).
export function useMyClinics(enabled = true) {
  return useQuery<Membership[]>({
    queryKey: ['clinics', 'mine'],
    queryFn: async () => (await api.get('/clinics/mine')).data,
    enabled,
    staleTime: 60_000,
  })
}

export function useActiveClinic() {
  const query = useMyClinics()
  return { ...query, membership: query.data?.[0] ?? null }
}

// Nombre completo de un cliente
export const fullName = (c: { name: string; lastname: string }) => `${c.name} ${c.lastname}`

// Edad a partir de la fecha de nacimiento ("3 años", "7 meses")
export function ageFrom(birthDate: string | null) {
  if (!birthDate) return null
  const birth = new Date(birthDate)
  const now = new Date()
  let months = (now.getFullYear() - birth.getUTCFullYear()) * 12 + (now.getMonth() - birth.getUTCMonth())
  if (now.getDate() < birth.getUTCDate()) months--
  if (months < 12) return `${Math.max(months, 0)} ${months === 1 ? 'mes' : 'meses'}`
  const years = Math.floor(months / 12)
  return `${years} ${years === 1 ? 'año' : 'años'}`
}

// Error legible de una respuesta del API
export const apiMessage = (e: unknown, fallback: string) =>
  (e as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback

// ==========================================================
// AGENDA (etapa 2a)
// ==========================================================
export type AppointmentStatus = 'SCHEDULED' | 'CONFIRMED' | 'CHECKED_IN' | 'ATTENDED' | 'NO_SHOW' | 'CANCELLED'

export type Appointment = {
  id: string
  patientId: string
  vetId: string | null
  startsAt: string
  durationMin: number
  reason: string
  notes: string | null
  status: AppointmentStatus
  recordId: string | null
  patient: {
    id: string; name: string; species: Species; sex: 'Macho' | 'Hembra' | null; alerts: string | null
    client: { id: string; name: string; lastname: string; phone: string | null }
  }
  vet: { id: string; user: { name: string; lastname: string } } | null
}

export const STATUS_LABEL: Record<AppointmentStatus, string> = {
  SCHEDULED: 'Programado',
  CONFIRMED: 'Confirmado',
  CHECKED_IN: 'En la clínica',
  ATTENDED: 'Atendido',
  NO_SHOW: 'No vino',
  CANCELLED: 'Cancelado',
}

export const STATUS_CLASS: Record<AppointmentStatus, string> = {
  SCHEDULED: 'bg-gray-100 text-gray-800 dark:bg-zinc-800 dark:text-gray-200',
  CONFIRMED: 'bg-sky-50 text-sky-800 dark:bg-sky-900/30 dark:text-sky-200',
  CHECKED_IN: 'bg-amber-50 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200',
  ATTENDED: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200',
  NO_SHOW: 'bg-red-50 text-red-800 dark:bg-red-900/30 dark:text-red-200',
  CANCELLED: 'bg-gray-100 text-gray-500 line-through dark:bg-zinc-800 dark:text-gray-500',
}

// Rango de un día local (de 00:00 a 00:00 del día siguiente) para pedir turnos al API
export function dayRange(day: Date) {
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate())
  const end = new Date(start)
  end.setDate(end.getDate() + 1)
  return { from: start.toISOString(), to: end.toISOString() }
}

// "AAAA-MM-DD" de una fecha local
export const localDay = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

// "10:30"
export const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })

// Link de WhatsApp a un número argentino: agrega el 549 si falta (wa.me necesita el código de país)
export function waLink(phone: string | null | undefined, text: string) {
  if (!phone) return null
  let digits = phone.replace(/[^0-9]/g, '')
  if (digits.startsWith('00')) digits = digits.slice(2)
  if (digits.startsWith('0')) digits = digits.slice(1)
  if (!digits.startsWith('54')) digits = `549${digits}`
  else if (!digits.startsWith('549') && digits.length === 12) digits = `549${digits.slice(2)}`
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}

// Mensaje de recordatorio de turno
export function reminderText(a: Appointment, clinicName: string) {
  const d = new Date(a.startsAt)
  const today = new Date()
  const tomorrow = new Date(); tomorrow.setDate(today.getDate() + 1)
  const when = d.toDateString() === today.toDateString() ? 'hoy'
    : d.toDateString() === tomorrow.toDateString() ? 'mañana'
    : `el ${d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })}`
  return `Hola ${a.patient.client.name}, te recordamos el turno de ${a.patient.name} ${when} a las ${timeOf(a.startsAt)} en ${clinicName}. Si no podés venir, avisanos por acá. ¡Gracias!`
}

// Veterinarios de la clínica (para asignar turnos y filtrar la agenda)
type TeamMember = { id: string; role: ClinicRole; licenseNumber?: string | null; user: { name: string; lastname: string } }
export function useClinicVets(clinicId: string) {
  return useQuery({
    queryKey: ['clinic', clinicId, 'team'],
    queryFn: async () => (await api.get(`/clinics/${clinicId}/team`)).data as { members: TeamMember[] },
    select: (d) => d.members.filter((m) => m.role === 'OWNER' || m.role === 'VET'),
    staleTime: 60_000,
  })
}

// ==========================================================
// RECETAS Y CERTIFICADOS (etapa 2b)
// ==========================================================
export type DocumentKind = 'PRESCRIPTION' | 'CERT_VACCINATION' | 'CERT_HEALTH' | 'CERT_OTHER'

export type PrescriptionItem = {
  drug: string
  presentation: string
  dose: string
  frequencyHours: number
  durationDays: number | null // null = continuo
  instructions: string
}

export type CertificateContent = {
  title: string
  body: string
  destination?: string
  vaccines?: { name: string; lot?: string | null; dateApplied: string; nextDueDate?: string | null }[]
}

export type DocumentSummary = {
  id: string
  kind: DocumentKind
  number: number
  date: string
  verifyCode: string
  authorName: string
  sharedWithOwner: boolean
  voidedAt: string | null
  content: { items?: PrescriptionItem[]; title?: string }
}

export const DOC_KIND_LABEL: Record<DocumentKind, string> = {
  PRESCRIPTION: 'Receta',
  CERT_VACCINATION: 'Certificado de vacunación',
  CERT_HEALTH: 'Certificado de salud',
  CERT_OTHER: 'Certificado',
}

// Link público del documento (el QR impreso apunta acá)
export const documentUrl = (code: string) => `${window.location.origin}/documento/${code}`
