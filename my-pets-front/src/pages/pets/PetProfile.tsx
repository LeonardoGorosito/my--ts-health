import { useEffect, useState } from 'react'
import { SpeciesIcon } from '../../components/SpeciesIcon'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { api } from '../../lib/axios'
import { toast } from 'sonner'

// Iconos
import { 
  ArrowLeft, 
  Calendar, 
  FileText, 
  AlertCircle, 
  Weight, 
  Edit2, 
  Trash2, 
  Stethoscope, 
  Plus,
  Syringe,
  Pill,
  QrCode,
  FileDown,
  Siren,
  Users,
  LogOut,
  CalendarClock
} from 'lucide-react'

// Componentes
import { UploadButton } from '../../components/UploadButton'
import { EditPetModal } from '../../components/EditPetModal'
import { Loader } from '../../components/Loader'
import { AddMedicalModal } from '../../components/AddMedicalModal' 
import { AddVaccineModal } from '../../components/AddVaccineModal'
import { AddDewormingModal } from '../../components/AddDewormingModal'
import { useSubscription } from '../../hooks/useSubscription'
import { EnablePushPrompt } from '../../components/EnablePushPrompt'
import { AddWeightModal } from '../../components/AddWeightModal'
import type { WeightRecordItem } from '../../components/AddWeightModal'
import { WeightChart } from '../../components/WeightChart'
import { EmptyHint } from '../../components/EmptyHint'
import { TreatmentsCard } from '../../components/TreatmentsCard'
import { AddTreatmentModal } from '../../components/AddTreatmentModal'
import { todayInput } from '../../lib/treatments'
import { formatDay, daysFromToday, dayParts } from '../../lib/dates'
import type { Treatment } from '../../lib/treatments'
import { LostModeModal } from '../../components/LostModeModal'
import { breedOrDefault, speciesName } from '../../lib/species'
import { ShareModal } from '../../components/ShareModal'
import { DOC_KIND_LABEL } from '../../lib/clinic'
import type { DocumentKind } from '../../lib/clinic'
import { useQueryClient } from '@tanstack/react-query'

// --- FUNCIÓN AUXILIAR: CALCULAR EDAD ---
function getAge(dateString: string | undefined) {
  if (!dateString) return 'Edad desconocida'
  const birth = new Date(dateString)
  const now = new Date()
  
  let years = now.getFullYear() - birth.getUTCFullYear()
  const m = now.getMonth() - birth.getUTCMonth()
  
  if (m < 0 || (m === 0 && now.getDate() < birth.getUTCDate())) {
    years--
  }

  // ¡Acá estaba el useState suelto! Lo borré de acá.

  if (years === 0) {
    const months = (now.getFullYear() - birth.getUTCFullYear()) * 12 + (now.getMonth() - birth.getUTCMonth())
    return `${months} meses`
  }

  return `${years} años`
}

interface PetDetail {
  id: string
  name: string
  species: string
  breed: string | null
  gender: 'Macho' | 'Hembra'
  birthDate: string
  weight?: string | null
  isCastrated: boolean 
  specialNeeds: string | null
  profileImageUrl?: string | null 
  bannerImageUrl?: string | null  
  attachments: any[]
  vaccinations: any[] 
  medicalHistory: any[] 
  dewormings: any[]
  weights?: WeightRecordItem[]
  treatments?: Treatment[]
  isLost: boolean
  // Compartir: lo calcula el servidor según quién mira y el plan del dueño
  access?: 'OWNER' | 'CAREGIVER'
  canEdit?: boolean
  canAttach?: boolean
  owner?: { name: string; lastname: string }
  // Turnos en veterinarias (si la mascota está vinculada con el código del dueño)
  upcomingAppointments?: { id: string; startsAt: string; reason: string; clinicName: string; clinicPhone: string; clinicAddress: string }[]
  // Recetas y certificados que la veterinaria compartió con la familia
  clinicDocuments?: { id: string; kind: DocumentKind; number: number; date: string; verifyCode: string; clinicName: string }[]
  lostSince?: string | null
  lostMessage?: string | null
}

// Registros editables (lo que necesitan los modales en modo edición)
type MedicalItem = { id: string; title: string; description: string; date: string }
type VaccineItem = { id: string; name: string; dateApplied: string; nextDueDate?: string | null }
type DewormingItem = VaccineItem & { type: 'INTERNA' | 'EXTERNA' }

// ------------------------------------------------------------------
// EL COMPONENTE EMPIEZA AQUÍ
// ------------------------------------------------------------------
export function PetProfile() {
  const { id } = useParams()
  const navigate = useNavigate()
  
  // 1. ESTADOS (Todos adentro del componente)
  const [pet, setPet] = useState<PetDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<'info' | 'history' | 'files'>('info')
  
  // Estados de los Modals
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [isMedicalModalOpen, setIsMedicalModalOpen] = useState(false)
  const [isVaccineModalOpen, setIsVaccineModalOpen] = useState(false)
  const [isDewormingModalOpen, setIsDewormingModalOpen] = useState(false) 
  const [isLostModalOpen, setIsLostModalOpen] = useState(false)

  // Registro que se está editando (null = el modal crea uno nuevo)
  const [editingMedical, setEditingMedical] = useState<MedicalItem | null>(null)
  const [editingVaccine, setEditingVaccine] = useState<VaccineItem | null>(null)
  const [editingDeworming, setEditingDeworming] = useState<DewormingItem | null>(null)

  // Plan: en solo lectura no se abren los formularios de alta/edición (el backend también lo bloquea).
  // Lo que vale es el plan del DUEÑO de la mascota: el servidor lo manda como canEdit.
  const { limits } = useSubscription()
  const queryClient = useQueryClient()
  const [isShareOpen, setIsShareOpen] = useState(false)
  const blockedByPlan = () => {
    const canEdit = pet?.canEdit ?? !limits.readOnly
    if (canEdit) return false
    if (pet?.access === 'CAREGIVER') {
      toast.warning(`El plan de ${pet.owner?.name ?? 'quien te compartió esta mascota'} no está activo, así que por ahora no se puede editar.`, { id: 'plan-required' })
    } else {
      toast.warning('Tu prueba gratis terminó. Elegí un plan para seguir editando.', {
        id: 'plan-required',
        action: { label: 'Ver planes', onClick: () => navigate('/app/plan') },
      })
    }
    return true
  }

  // Familiar: dejar de ver la mascota compartida
  const handleLeave = async () => {
    if (!pet || !window.confirm(`¿Dejar de ver a ${pet.name}? Para volver a verla, ${pet.owner?.name ?? 'el dueño'} te tiene que invitar de nuevo.`)) return
    try {
      await api.delete(`/shares/pet/${pet.id}/me`)
      await queryClient.invalidateQueries({ queryKey: ['pets'] })
      toast.success(`Dejaste de ver a ${pet.name}`)
      navigate('/app', { replace: true })
    } catch {
      toast.error('No se pudo quitar el acceso')
    }
  }

  const openMedicalModal = (record: MedicalItem | null = null) => { if (blockedByPlan()) return; setEditingMedical(record); setIsMedicalModalOpen(true) }
  const openVaccineModal = (record: VaccineItem | null = null) => { if (blockedByPlan()) return; setEditingVaccine(record); setIsVaccineModalOpen(true) }
  const openDewormingModal = (record: DewormingItem | null = null) => { if (blockedByPlan()) return; setEditingDeworming(record); setIsDewormingModalOpen(true) }
  const [isWeightModalOpen, setIsWeightModalOpen] = useState(false)
  const [editingWeight, setEditingWeight] = useState<WeightRecordItem | null>(null)
  const [showAllWeights, setShowAllWeights] = useState(false)
  const openWeightModal = (record: WeightRecordItem | null = null) => { if (blockedByPlan()) return; setEditingWeight(record); setIsWeightModalOpen(true) }
  const [isTreatmentModalOpen, setIsTreatmentModalOpen] = useState(false)
  const [editingTreatment, setEditingTreatment] = useState<Treatment | null>(null)
  const openTreatmentModal = (record: Treatment | null = null) => { if (blockedByPlan()) return; setEditingTreatment(record); setIsTreatmentModalOpen(true) }
  const openEditPet = () => { if (blockedByPlan()) return; setIsEditModalOpen(true) }

  // 2. CARGAR DATOS
  const fetchPet = async () => {
    try {
      const res = await api.get(`/pets/${id}`)
      setPet(res.data)
    } catch (error) {
      console.error(error)
      toast.error('No se pudo cargar la mascota')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchPet() }, [id])

  // 3. FUNCIONES DE ELIMINAR 
  const handleDeleteRecord = async (recordId: string) => {
    if (!window.confirm('¿Estás seguro de borrar este evento médico?')) return
    try {
      await api.delete(`/medical/${recordId}`)
      toast.success('Registro eliminado')
      fetchPet() 
    } catch (e) {
      toast.error('No se pudo eliminar el registro')
    }
  }

  const handleDeleteAttachment = async (fileId: string) => {
    if (!window.confirm('¿Seguro que quieres eliminar este archivo permanentemente?')) return
    try {
      await api.delete(`/attachments/${fileId}`)
      toast.success('Archivo eliminado')
      fetchPet()
    } catch (e) {
      toast.error('No se pudo eliminar el archivo')
    }
  }

  const handleDeleteVaccine = async (vaccineId: string) => {
    if (!window.confirm('¿Borrar esta vacuna del historial?')) return
    try {
      await api.delete(`/vaccines/${vaccineId}`)
      toast.success('Vacuna eliminada')
      fetchPet()
    } catch (e) {
      toast.error('Error al eliminar vacuna')
    }
  }

  const handleDeleteWeight = async (weightId: string) => {
    if (!window.confirm('¿Borrar este registro de peso?')) return
    try {
      await api.delete(`/weights/${weightId}`)
      toast.success('Registro eliminado')
      fetchPet()
    } catch {
      toast.error('No se pudo eliminar el registro')
    }
  }

  // Finalizar hoy: mismo tratamiento con fecha de fin = hoy
  const handleFinishTreatment = async (t: Treatment) => {
    if (blockedByPlan()) return
    if (!window.confirm(`¿Dar por terminado hoy el tratamiento con ${t.name}?`)) return
    try {
      await api.put(`/treatments/${t.id}`, {
        name: t.name,
        dose: t.dose || undefined,
        frequencyHours: t.frequencyHours,
        startDate: t.startDate.slice(0, 10),
        endDate: todayInput(),
        notes: t.notes || undefined,
      })
      toast.success('Tratamiento finalizado')
      fetchPet()
    } catch {
      toast.error('No se pudo finalizar el tratamiento')
    }
  }

  const handleDeleteTreatment = async (t: Treatment) => {
    if (!window.confirm(`¿Borrar el tratamiento con ${t.name}? Se pierde del historial.`)) return
    try {
      await api.delete(`/treatments/${t.id}`)
      toast.success('Tratamiento eliminado')
      fetchPet()
    } catch {
      toast.error('No se pudo eliminar el tratamiento')
    }
  }

  const handleDeleteDeworming = async (id: string) => {
    if (!window.confirm('¿Borrar esta desparasitación?')) return
    try {
      await api.delete(`/dewormings/${id}`)
      toast.success('Eliminado')
      fetchPet()
    } catch (e) { toast.error('Error al eliminar') }
  }

  if (loading) return <Loader text="Cargando perfil..." />  
  if (!pet) return <div className="p-10 text-center text-gray-500 dark:text-white">No encontramos a la mascota</div>

  // Peso: registros del más reciente al más viejo, y cambio respecto del anterior
  const weights = pet.weights ?? []
  const weightsNewestFirst = [...weights].sort((a, b) => b.date.localeCompare(a.date))
  const latestWeight = weightsNewestFirst[0]
  const previousWeight = weightsNewestFirst[1]
  const weightDelta = latestWeight && previousWeight ? Math.round((latestWeight.weightKg - previousWeight.weightKg) * 100) / 100 : null
  const isFemale = pet.gender === 'Hembra'
  const fmtKg = (kg: number) => `${kg.toLocaleString('es-AR', { maximumFractionDigits: 2 })} kg`

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-black pb-20 transition-colors duration-300">
      
      {/* BANNER */}
      <div 
        className="relative h-48 bg-cover bg-center transition-all group"
        style={{ backgroundImage: pet.bannerImageUrl ? `url(${pet.bannerImageUrl})` : undefined }}
      >
        {!pet.bannerImageUrl && (
            <div className="absolute inset-0 bg-gradient-to-b from-emerald-500 to-emerald-700 dark:from-emerald-600 dark:to-emerald-800"></div>
        )}
        <button onClick={() => navigate(-1)} aria-label="Volver" className="absolute top-6 left-6 bg-black/20 hover:bg-black/40 text-white p-2 rounded-full backdrop-blur-sm transition-all z-10">
          <ArrowLeft size={20} aria-hidden="true" />
        </button>

        {/* --- CONTENEDOR DE BOTONES (QR y Editar) --- */}
        <div className="absolute top-6 right-6 flex items-center gap-3 z-10">
          <button 
              onClick={() => setIsLostModalOpen(true)}
              className={`${pet.isLost ? 'bg-red-600 hover:bg-red-500 animate-pulse' : 'bg-black/20 hover:bg-red-600'} text-white p-2 md:px-4 rounded-full backdrop-blur-sm transition-all flex items-center gap-2 font-semibold text-sm shadow-lg`}
              title={pet.isLost ? 'Gestionar aviso de mascota perdida' : 'Reportar como perdida'}
              aria-label={pet.isLost ? 'Gestionar aviso de mascota perdida' : 'Reportar como perdida'}
          >
              <Siren size={16} aria-hidden="true" /> 
              <span className="hidden md:inline">{pet.isLost ? 'Perdida' : 'Se perdió'}</span>
          </button>

          {pet.access !== 'CAREGIVER' && (
            <button
                type="button"
                onClick={() => setIsShareOpen(true)}
                className="bg-black/20 hover:bg-emerald-600 text-white p-2 md:px-4 rounded-full backdrop-blur-sm transition-all flex items-center gap-2 font-semibold text-sm shadow-lg"
                title="Compartir con familia o veterinario"
                aria-label="Compartir con familia o veterinario"
            >
                <Users size={16} aria-hidden="true" />
                <span className="hidden md:inline">Compartir</span>
            </button>
          )}

          <Link
              to={`/app/pets/${pet.id}/ficha`}
              className="bg-black/20 hover:bg-emerald-600 text-white p-2 md:px-4 rounded-full backdrop-blur-sm transition-all flex items-center gap-2 font-semibold text-sm shadow-lg"
              title="Ficha de salud en PDF"
              aria-label="Ficha de salud en PDF"
          >
              <FileDown size={16} aria-hidden="true" />
              <span className="hidden md:inline">Ficha PDF</span>
          </Link>

          {/* Lleva a la sección Placa QR con esta mascota elegida (diseño, qué muestra y escaneos) */}
          <Link
              to={`/app/qr?pet=${pet.id}`}
              className="bg-black/20 hover:bg-emerald-600 text-white p-2 md:px-4 rounded-full backdrop-blur-sm transition-all flex items-center gap-2 font-semibold text-sm shadow-lg"
              title="Placa QR"
              aria-label={`Placa QR de ${pet.name}`}
          >
              <QrCode size={16} aria-hidden="true" />
              <span className="hidden md:inline">Placa QR</span>
          </Link>

          <button 
              onClick={openEditPet} 
              aria-label="Editar perfil"
              className="bg-black/20 hover:bg-black/40 text-white p-2 md:px-4 rounded-full backdrop-blur-sm transition-all flex items-center gap-2 font-semibold text-sm shadow-lg"
          >
              <Edit2 size={16} /> 
              <span className="hidden md:inline">Editar perfil</span>
          </button>
        </div>
      </div>

      {/* CABECERA */}
      <div className="px-6 relative mb-8">
        <div className="flex flex-col md:flex-row items-start md:items-end gap-6">
          <div className="-mt-16 w-32 h-32 rounded-full bg-white dark:bg-zinc-900 p-1.5 shadow-2xl overflow-hidden flex items-center justify-center border-4 border-white dark:border-black z-10 transition-colors duration-300">
             {pet.profileImageUrl ? (
                <img src={pet.profileImageUrl} alt={pet.name} className="w-full h-full object-cover rounded-full" />
             ) : (
                <div className="w-full h-full bg-gray-100 dark:bg-zinc-800 flex items-center justify-center rounded-full text-emerald-500 dark:text-emerald-500">
                    <SpeciesIcon species={pet.species} size={48} />
                </div>
             )}
          </div>
          <div className="flex-1 pt-2 md:pb-2">
            <h1 className="text-4xl font-black text-gray-900 dark:text-white mb-2 tracking-tight transition-colors">{pet.name}</h1>
            <div className="flex flex-wrap items-center gap-3 font-semibold text-emerald-700 dark:text-emerald-400">
              <span>{speciesName(pet.species, pet.gender)}</span>
              <span className="w-1.5 h-1.5 rounded-full bg-gray-300 dark:bg-zinc-700"></span>
              <span>{breedOrDefault(pet.breed, pet.species, pet.gender)}</span>
              <span className="w-1.5 h-1.5 rounded-full bg-gray-300 dark:bg-zinc-700"></span>
              <span>{pet.gender || 'Sin género'}</span>
            </div>
            {pet.access === 'CAREGIVER' && (
              <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-600 dark:text-gray-400">
                <span className="inline-flex items-center gap-1.5">
                  <Users size={15} aria-hidden="true" /> Compartida por {pet.owner?.name} {pet.owner?.lastname}
                </span>
                <button type="button" onClick={handleLeave} className="inline-flex items-center gap-1 font-semibold text-gray-700 underline-offset-2 hover:text-red-700 hover:underline dark:text-gray-300 dark:hover:text-red-400">
                  <LogOut size={14} aria-hidden="true" /> Dejar de ver
                </button>
              </p>
            )}
            {pet.access === 'CAREGIVER' && <div className="mt-4 max-w-2xl"><EnablePushPrompt where="invite" petName={pet.name} /></div>}
          </div>
          <div className="flex gap-3 mb-2">
             <div className="bg-white dark:bg-zinc-900 px-4 py-2.5 rounded-xl border border-gray-200 dark:border-zinc-800 flex items-center gap-2 shadow-sm dark:shadow-none transition-colors">
                <Weight size={16} className="text-emerald-500" />
                <span className="font-bold text-sm text-gray-700 dark:text-gray-200">{pet.weight ? `${pet.weight} kg` : '-- kg'}</span>
             </div>
             <div className="bg-white dark:bg-zinc-900 px-4 py-2.5 rounded-xl border border-gray-200 dark:border-zinc-800 flex items-center gap-2 shadow-sm dark:shadow-none transition-colors">
                <Calendar size={16} className="text-emerald-500" />
                <span className="font-bold text-sm text-gray-700 dark:text-gray-200">{getAge(pet.birthDate)}</span>
             </div>
          </div>
        </div>
      </div>

      {/* PRÓXIMO TURNO EN LA VETERINARIA */}
      {pet.upcomingAppointments && pet.upcomingAppointments.length > 0 && (() => {
        const a = pet.upcomingAppointments[0]
        const when = new Date(a.startsAt)
        return (
          <div className="px-6 mb-6">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-sky-200 bg-sky-50 px-5 py-3 text-sky-950 dark:border-sky-900/50 dark:bg-sky-900/20 dark:text-sky-100">
              <CalendarClock size={20} aria-hidden="true" className="flex-shrink-0 text-sky-700 dark:text-sky-300" />
              <p className="flex-1 text-sm">
                <strong>Próximo turno:</strong>{' '}
                <span className="capitalize">{when.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })}</span> a las {when.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })} en {a.clinicName} · {a.reason}
                <span className="block text-sky-800 dark:text-sky-200">{a.clinicAddress}</span>
              </p>
              <a href={`tel:${a.clinicPhone}`} className="text-sm font-semibold text-sky-800 underline dark:text-sky-200">Llamar a la veterinaria</a>
            </div>
          </div>
        )
      })()}

      {/* AVISO DE MASCOTA PERDIDA */}
      {pet.isLost && (
        <div className="px-6 mb-8">
          <div className="w-full bg-red-600 text-white px-5 py-3 rounded-2xl flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-sm font-bold shadow-lg shadow-red-900/20">
            <p className="flex items-center gap-2 text-center">
              <Siren size={18} aria-hidden="true" className="flex-shrink-0" />
              {pet.name} está marcad{isFemale ? 'a' : 'o'} como perdid{isFemale ? 'a' : 'o'}{pet.lostSince ? ` desde el ${new Date(pet.lostSince).toLocaleDateString()}` : ''}. La placa QR muestra el aviso.
            </p>
            <div className="flex gap-2">
              <Link to={`/app/pets/${pet.id}/afiche`} className="bg-white text-red-700 hover:bg-red-50 px-3 py-1.5 rounded-lg transition-colors">
                Crear afiche
              </Link>
              <button type="button" onClick={() => setIsLostModalOpen(true)} className="ring-1 ring-white/70 hover:bg-white/10 px-3 py-1.5 rounded-lg transition-colors">
                Gestionar aviso
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TABS */}
      <div className="px-6 border-b border-gray-200 dark:border-zinc-800 mb-8 transition-colors">
        <div className="flex gap-6 overflow-x-auto md:gap-8">
          {['info', 'history', 'files'].map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab as any)}
              className={`pb-4 font-semibold border-b-2 transition-colors whitespace-nowrap ${
                activeTab === tab ? 'border-emerald-500 text-emerald-600 dark:text-emerald-400' : 'border-transparent text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'
              }`}
            >
              {tab === 'info' && 'Resumen'}
              {tab === 'history' && <><span className="md:hidden">Historial</span><span className="hidden md:inline">Historial médico</span></>}
              {tab === 'files' && 'Estudios'}
            </button>
          ))}
        </div>
      </div>

      <div className="px-6">
        
        {/* TAB 1: RESUMEN */}
        {activeTab === 'info' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            
            {/* Notas de salud */}
            <div className="bg-white dark:bg-zinc-900 p-6 rounded-3xl border border-gray-200 dark:border-zinc-800 shadow-sm dark:shadow-none flex flex-col h-full">
               <div className="flex justify-between items-start mb-4">
                   <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                      <AlertCircle size={20} className="text-emerald-500" aria-hidden="true" /> Notas de salud
                   </h3>
                   <button onClick={openEditPet} aria-label="Editar notas de salud" className="text-sm font-semibold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300 bg-emerald-50 dark:bg-emerald-900/20 px-3 py-1.5 rounded-lg transition-colors">
                     Editar
                   </button>
               </div>
               {pet.specialNeeds ? (
                 <div className="flex-1 bg-gray-50 dark:bg-black/20 rounded-2xl p-4 border border-gray-100 dark:border-zinc-800/50">
                   <p className="text-gray-700 dark:text-gray-300 leading-relaxed text-sm font-medium whitespace-pre-line">{pet.specialNeeds}</p>
                 </div>
               ) : (
                 <EmptyHint text={`Anotá alergias, condiciones crónicas o cuidados especiales. Si alguien encuentra a ${pet.name}, también los ve en la placa.`} action="Agregar notas" onAction={openEditPet} />
               )}
            </div>

            {/* TARJETA 3: DESPARASITACIÓN */}
            <div className="bg-white dark:bg-zinc-900 p-6 rounded-3xl border border-gray-200 dark:border-zinc-800 shadow-sm dark:shadow-none flex flex-col h-full">
               <div className="flex justify-between items-center mb-4">
                   <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                      <Pill size={20} className="text-blue-500" aria-hidden="true" /> Desparasitación
                   </h3>
                   <button 
                     onClick={() => openDewormingModal()}
                     aria-label="Agregar desparasitación"
                     className="w-8 h-8 flex items-center justify-center rounded-full bg-blue-600 hover:bg-blue-500 text-white transition-all shadow-lg shadow-blue-900/20"
                   >
                     <Plus size={16} aria-hidden="true" />
                   </button>
               </div>

               <div className="flex-1 space-y-3">
                 {(!pet.dewormings || pet.dewormings.length === 0) ? (
                    <EmptyHint text="Registrá pipetas y pastillas para saber cuándo toca la próxima." action="Registrar desparasitación" onAction={() => openDewormingModal()} />
                 ) : (
                    [...pet.dewormings]
                    .sort((a: any, b: any) => {
                        const dateA = a.nextDueDate ? new Date(a.nextDueDate).getTime() : 0
                        const dateB = b.nextDueDate ? new Date(b.nextDueDate).getTime() : 0
                        return dateB - dateA
                    })
                    .slice(0, 3)
                    .map((d: any) => {
                        const nextDate = d.nextDueDate ? formatDay(d.nextDueDate) : null
                        const daysLeft = d.nextDueDate ? daysFromToday(d.nextDueDate) : null
                        const isExpired = daysLeft !== null && daysLeft < 0
                        const appliedDate = d.dateApplied ? formatDay(d.dateApplied) : '-'

                        return (
                          <div key={d.id} className="flex items-center justify-between gap-2 p-3 rounded-xl bg-blue-50/50 dark:bg-blue-900/10 border border-blue-100 dark:border-blue-900/30 group">
                             <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                    <p className="font-bold text-gray-800 dark:text-gray-200 text-sm">{d.name}</p>
                                    <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-white dark:bg-black/40 text-gray-400 uppercase">
                                        {d.type === 'INTERNA' ? 'INT' : 'EXT'}
                                    </span>
                                </div>
                                <p className="text-xs text-gray-600 dark:text-gray-400">
                                   Aplicada el {appliedDate}{d.sourceClinic && <> · {d.sourceClinic}</>}
                                </p>
                             </div>
                             
                             <div className="flex shrink-0 items-center gap-1">
                               {nextDate ? (
                                 <div className={`text-right px-3 py-1 rounded-lg border ${
                                    isExpired 
                                      ? 'bg-red-50 dark:bg-red-900/20 border-red-100 dark:border-red-900/30 text-red-600 dark:text-red-400'
                                      : daysLeft && daysLeft < 15 
                                        ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-100 dark:border-amber-900/30 text-amber-600 dark:text-amber-400'
                                        : 'bg-blue-50 dark:bg-blue-900/20 border-blue-100 dark:border-blue-900/30 text-blue-600 dark:text-blue-400'
                                 }`}>
                                    <p className="text-[10px] font-black uppercase tracking-widest">{isExpired ? 'Vencida' : 'Próxima'}</p>
                                    <p className="font-bold text-xs">{nextDate}</p>
                                 </div>
                               ) : null}
                               
                               <button 
                                 onClick={() => openDewormingModal(d)}
                                 aria-label={`Editar desparasitación ${d.name}`}
                                 className="text-gray-500 dark:text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 p-2 rounded-lg transition-colors opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
                               >
                                 <Edit2 size={14} aria-hidden="true" />
                               </button>
                               <button 
                                 onClick={() => handleDeleteDeworming(d.id)}
                                 aria-label={`Eliminar desparasitación ${d.name}`}
                                 className="text-gray-500 dark:text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 p-2 rounded-lg transition-colors opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
                               >
                                 <Trash2 size={14} aria-hidden="true" />
                               </button>
                             </div>
                          </div>
                        )
                    })
                 )}
               </div>
            </div>

            {/* Vacunas */}
            <div className="bg-white dark:bg-zinc-900 p-6 rounded-3xl border border-gray-200 dark:border-zinc-800 shadow-sm dark:shadow-none flex flex-col h-full md:col-span-2">
               <div className="flex justify-between items-center mb-4">
                   <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                      <Syringe size={20} className="text-emerald-500" aria-hidden="true" /> Vacunas
                   </h3>
                   <button onClick={() => openVaccineModal()} aria-label="Agregar vacuna" className="w-8 h-8 flex items-center justify-center rounded-full bg-emerald-600 hover:bg-emerald-500 text-white transition-all shadow-lg shadow-emerald-900/20">
                     <Plus size={16} aria-hidden="true" />
                   </button>
               </div>

               <div className="flex-1 space-y-3">
                 {pet.vaccinations.length === 0 ? (
                    <EmptyHint text={`Registrá las vacunas de ${pet.name} para ver cuándo vence cada una.`} action="Registrar la primera vacuna" onAction={() => openVaccineModal()} />
                 ) : (
                    [...pet.vaccinations]
                    .sort((a: any, b: any) => {
                        const dateA = a.nextDueDate ? new Date(a.nextDueDate).getTime() : 0
                        const dateB = b.nextDueDate ? new Date(b.nextDueDate).getTime() : 0
                        return dateB - dateA 
                    })
                    .slice(0, 4) 
                    .map((v: any) => {
                        const nextDate = v.nextDueDate ? formatDay(v.nextDueDate) : null
                        const daysLeft = v.nextDueDate ? daysFromToday(v.nextDueDate) : null
                        const isExpired = daysLeft !== null && daysLeft < 0
                        const appliedDate = v.dateApplied ? formatDay(v.dateApplied) : 'Sin fecha'

                        return (
                          <div key={v.id} className="flex items-center justify-between gap-2 p-3 rounded-xl bg-gray-50 dark:bg-black/20 border border-gray-100 dark:border-zinc-800/50 group">
                             <div className="min-w-0">
                                <p className="font-bold text-gray-800 dark:text-gray-200 text-sm">{v.name}</p>
                                <p className="text-xs text-gray-600 dark:text-gray-400">
                                   Aplicada el {appliedDate}{v.sourceClinic && <> · {v.sourceClinic}</>}
                                </p>
                             </div>
                             
                             <div className="flex shrink-0 items-center gap-1">
                               {nextDate ? (
                                 <div className={`text-right px-3 py-1 rounded-lg border ${
                                    isExpired 
                                      ? 'bg-red-50 dark:bg-red-900/20 border-red-100 dark:border-red-900/30 text-red-600 dark:text-red-400'
                                      : daysLeft && daysLeft < 30 
                                        ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-100 dark:border-amber-900/30 text-amber-600 dark:text-amber-400'
                                        : 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-100 dark:border-emerald-900/30 text-emerald-600 dark:text-emerald-400'
                                 }`}>
                                    <p className="text-[10px] font-black uppercase tracking-widest">{isExpired ? 'Vencida' : 'Próxima'}</p>
                                    <p className="font-bold text-xs">{nextDate}</p>
                                 </div>
                               ) : (
                                 <span className="text-xs text-gray-600 dark:text-gray-300 font-semibold bg-gray-100 dark:bg-zinc-800 px-2 py-1 rounded-md">Dosis única</span>
                               )}
                               
                               <button 
                                  onClick={() => openVaccineModal(v)}
                                  aria-label={`Editar vacuna ${v.name}`}
                                  className="text-gray-500 dark:text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 p-2 rounded-lg transition-colors opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
                                  title="Editar vacuna"
                               >
                                  <Edit2 size={14} aria-hidden="true" />
                               </button>
                               <button 
                                  onClick={() => handleDeleteVaccine(v.id)}
                                  aria-label={`Eliminar vacuna ${v.name}`}
                                  className="text-gray-500 dark:text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 p-2 rounded-lg transition-colors opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
                                  title="Eliminar vacuna"
                                  >
                                  <Trash2 size={14} aria-hidden="true" />
                              </button>
                             </div>
                          </div>
                        )
                    })
                 )}
               </div>
            </div>

            {/* Evolución del peso */}
            <div className="bg-white dark:bg-zinc-900 p-6 rounded-3xl border border-gray-200 dark:border-zinc-800 shadow-sm dark:shadow-none md:col-span-2">
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-bold text-gray-900 dark:text-white flex items-center gap-2">
                  <Weight size={20} className="text-emerald-500" aria-hidden="true" /> Evolución del peso
                </h3>
                <button onClick={() => openWeightModal()} aria-label="Registrar peso" className="w-8 h-8 flex items-center justify-center rounded-full bg-emerald-600 hover:bg-emerald-500 text-white transition-all shadow-lg shadow-emerald-900/20">
                  <Plus size={16} aria-hidden="true" />
                </button>
              </div>

              {weights.length === 0 ? (
                <EmptyHint text={`Registrá el peso de ${pet.name} en cada control para ver cómo evoluciona. Es clave en cachorros, dietas y mascotas mayores.`} action="Registrar el primer peso" onAction={() => openWeightModal()} />
              ) : (
                <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_260px]">
                  <div>
                    {/* Resumen: peso actual y cambio respecto del registro anterior */}
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-3">
                      <span className="font-brand text-3xl font-bold text-gray-900 dark:text-white tabular-nums">{fmtKg(latestWeight!.weightKg)}</span>
                      {weightDelta !== null && previousWeight && (
                        <span className="text-sm text-gray-600 dark:text-gray-400">
                          {weightDelta === 0 ? 'Sin cambios' : `${weightDelta > 0 ? '+' : '−'}${fmtKg(Math.abs(weightDelta))}`} desde el {new Date(previousWeight.date).toLocaleDateString('es-AR', { timeZone: 'UTC' })}
                        </span>
                      )}
                    </div>
                    <WeightChart points={weights} petName={pet.name} />
                  </div>

                  {/* Registros (los más recientes primero) */}
                  <div>
                    <p className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-2">Registros</p>
                    <ul className="space-y-2">
                      {weightsNewestFirst.slice(0, showAllWeights ? undefined : 5).map((w) => (
                        <li key={w.id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-gray-50 dark:bg-black/20 border border-gray-100 dark:border-zinc-800/50 group">
                          <div className="min-w-0">
                            <p className="font-bold text-sm text-gray-800 dark:text-gray-200 tabular-nums">{fmtKg(w.weightKg)}</p>
                            <p className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                              {new Date(w.date).toLocaleDateString('es-AR', { timeZone: 'UTC' })}{w.note ? ` · ${w.note}` : ''}
                            </p>
                          </div>
                          <div className="flex flex-shrink-0">
                            <button onClick={() => openWeightModal(w)} aria-label={`Editar el peso del ${new Date(w.date).toLocaleDateString('es-AR', { timeZone: 'UTC' })}`} className="text-gray-500 dark:text-gray-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 p-2 rounded-lg transition-colors opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100">
                              <Edit2 size={14} aria-hidden="true" />
                            </button>
                            <button onClick={() => handleDeleteWeight(w.id)} aria-label={`Eliminar el peso del ${new Date(w.date).toLocaleDateString('es-AR', { timeZone: 'UTC' })}`} className="text-gray-500 dark:text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 p-2 rounded-lg transition-colors opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100">
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                    {weights.length > 5 && (
                      <button type="button" onClick={() => setShowAllWeights((v) => !v)} className="mt-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline">
                        {showAllWeights ? 'Ver menos' : `Ver los ${weights.length} registros`}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Medicación y tratamientos */}
            <TreatmentsCard
              treatments={pet.treatments ?? []}
              petName={pet.name}
              onAdd={() => openTreatmentModal()}
              onEdit={(t) => openTreatmentModal(t)}
              onFinish={handleFinishTreatment}
              onDelete={handleDeleteTreatment}
            />
          </div>
        )}

        {/* TAB 2: HISTORIAL MÉDICO */}
        {activeTab === 'history' && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="flex justify-between items-center mb-6">
              <h2 className="font-brand text-xl font-bold text-gray-900 dark:text-white">Línea de tiempo</h2>
              <button onClick={() => openMedicalModal()} className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-sm font-semibold transition-all shadow-lg shadow-emerald-900/20">
                <Plus size={16} aria-hidden="true" /> Agregar evento
              </button>
            </div>
            <div className="space-y-4">
              {pet.medicalHistory.length === 0 ? (
                <div className="bg-white dark:bg-zinc-900 rounded-2xl border-2 border-dashed border-gray-200 dark:border-zinc-800">
                   <Stethoscope aria-hidden="true" className="mx-auto mt-8 h-10 w-10 text-gray-400 dark:text-gray-600" />
                   <EmptyHint text="Consultas, cirugías y diagnósticos, ordenados por fecha. Así le mostrás todo al veterinario desde el celular." action="Agregar el primer evento" onAction={() => openMedicalModal()} />
                </div>
              ) : (
                pet.medicalHistory.map((record: any) => (
                  <div key={record.id} className="bg-white dark:bg-zinc-900 p-5 rounded-2xl border border-gray-100 dark:border-zinc-800 shadow-sm flex gap-4 transition-colors">
                    <div className="flex flex-col items-center min-w-[60px] border-r border-gray-100 dark:border-zinc-800 pr-4">
                       <span className="text-2xl font-black text-emerald-600 dark:text-emerald-500">{dayParts(record.date).day}</span>
                       <span className="text-xs font-bold text-gray-500 dark:text-gray-400 uppercase">{dayParts(record.date).month}</span>
                       <span className="text-xs text-gray-500 dark:text-gray-400 mt-1">{dayParts(record.date).year}</span>
                    </div>
                    <div className="flex-1">
                       <div className="flex justify-between items-start">
                          <h3 className="font-bold text-gray-900 dark:text-white text-lg">{record.title}{record.sourceClinic && <span className="ml-2 align-middle rounded-full bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-800 dark:bg-sky-900/30 dark:text-sky-200">De tu veterinaria</span>}</h3>
                          <div className="flex items-center">
                          <button onClick={() => openMedicalModal(record)} aria-label={`Editar registro ${record.title}`} className="text-gray-500 dark:text-gray-400 hover:text-emerald-600 transition-colors p-2 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 rounded-lg">
                            <Edit2 size={16} aria-hidden="true" />
                          </button>
                          <button onClick={() => handleDeleteRecord(record.id)} aria-label={`Eliminar registro ${record.title}`} className="text-gray-500 dark:text-gray-400 hover:text-red-500 transition-colors p-2 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg">
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                          </div>
                       </div>
                       <p className="text-gray-600 dark:text-gray-400 text-sm mt-2 leading-relaxed">{record.description}</p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB 3: ESTUDIOS Y ARCHIVOS */}
        {activeTab === 'files' && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            {pet.clinicDocuments && pet.clinicDocuments.length > 0 && (
              <section aria-labelledby="vet-docs" className="mb-8">
                <h2 id="vet-docs" className="font-brand text-xl font-bold text-gray-900 dark:text-white mb-3">Recetas y certificados de tu veterinaria</h2>
                <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
                  {pet.clinicDocuments.map((d) => (
                    <li key={d.id}>
                      <a href={`/documento/${d.verifyCode}`} target="_blank" rel="noopener" className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-gray-50 dark:hover:bg-zinc-800/60">
                        <span className="min-w-0 text-sm">
                          <span className="block font-semibold text-gray-900 dark:text-white">{DOC_KIND_LABEL[d.kind]} N° {d.number}</span>
                          <span className="block text-gray-600 dark:text-gray-400">{formatDay(d.date)} · {d.clinicName}</span>
                        </span>
                        <span className="flex-shrink-0 text-sm font-semibold text-emerald-700 dark:text-emerald-400">Ver y descargar</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <div className="flex justify-between items-center mb-6">
              <h2 className="font-brand text-xl font-bold text-gray-900 dark:text-white">Estudios y archivos</h2>
              {(pet.canAttach ?? limits.attachments) ? (
                <UploadButton petId={pet.id} onUploadSuccess={fetchPet} />
              ) : pet.access === 'CAREGIVER' ? (
                <p className="text-sm text-gray-600 dark:text-gray-400">El plan de {pet.owner?.name} no incluye archivos adjuntos</p>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate('/app/plan')}
                  className="text-xs font-bold text-emerald-700 dark:text-emerald-300 border-2 border-emerald-600 px-4 py-2 rounded-xl hover:bg-emerald-50 dark:hover:bg-emerald-950 transition-colors"
                >
                  Adjuntar archivos es de Pro
                </button>
              )}
            </div>
            
            {pet.attachments.length === 0 ? (
              <div className="bg-white dark:bg-zinc-900 rounded-2xl border-2 border-dashed border-gray-200 dark:border-zinc-800 transition-colors">
                <FileText aria-hidden="true" className="mx-auto mt-8 h-10 w-10 text-gray-400 dark:text-gray-600" />
                <EmptyHint text="Análisis, radiografías y recetas en PDF o imagen, a mano en cada consulta." />
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {pet.attachments.map((file: any) => (
                  <div key={file.id} className="relative group">
                    {/* Tarjeta del archivo (Link) */}
                    <a 
                      href={file.url} 
                      target="_blank" 
                      rel="noreferrer" 
                      className="block aspect-square bg-white dark:bg-zinc-900 rounded-xl border border-gray-200 dark:border-zinc-800 p-4 flex flex-col items-center justify-center hover:shadow-lg dark:hover:bg-zinc-800 transition-all"
                    >
                      <div className="bg-emerald-50 dark:bg-emerald-900/20 p-3 rounded-full mb-3 group-hover:scale-110 transition-transform">
                        <FileText className="text-emerald-600 dark:text-emerald-500" />
                      </div>
                      <span className="text-xs text-center font-medium text-gray-600 dark:text-gray-300 truncate w-full px-2">
                        {file.name}
                      </span>
                      <span className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                        {new Date(file.createdAt).toLocaleDateString('es-AR')}
                      </span>
                    </a>

                    {/* BOTÓN DE BORRAR ARCHIVO */}
                    <button 
                      onClick={(e) => {
                        e.preventDefault() 
                        handleDeleteAttachment(file.id)
                      }}
                      className="absolute top-2 right-2 bg-white dark:bg-black/50 hover:bg-red-50 text-gray-400 hover:text-red-500 p-1.5 rounded-lg shadow-sm border border-gray-100 dark:border-transparent transition-all opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
                      title="Eliminar archivo"
                      aria-label={`Eliminar archivo ${file.name}`}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <EditPetModal isOpen={isEditModalOpen} onClose={() => setIsEditModalOpen(false)} petData={pet as any} onPetUpdated={fetchPet} isOwner={pet.access !== 'CAREGIVER'} />
      {pet.access !== 'CAREGIVER' && <ShareModal isOpen={isShareOpen} onClose={() => setIsShareOpen(false)} petId={pet.id} petName={pet.name} />}
      <AddMedicalModal isOpen={isMedicalModalOpen} onClose={() => setIsMedicalModalOpen(false)} petId={pet.id} record={editingMedical} onSuccess={fetchPet} />
      <AddVaccineModal isOpen={isVaccineModalOpen} onClose={() => setIsVaccineModalOpen(false)} petId={pet.id} record={editingVaccine} onSuccess={fetchPet} />
      <AddTreatmentModal isOpen={isTreatmentModalOpen} onClose={() => setIsTreatmentModalOpen(false)} petId={pet.id} record={editingTreatment} onSuccess={fetchPet} />
      <AddWeightModal isOpen={isWeightModalOpen} onClose={() => setIsWeightModalOpen(false)} petId={pet.id} record={editingWeight} onSuccess={fetchPet} />
      <AddDewormingModal isOpen={isDewormingModalOpen} onClose={() => setIsDewormingModalOpen(false)} petId={pet.id} record={editingDeworming} onSuccess={fetchPet} />
      
      {/* Modal nuevo del QR */}
      <LostModeModal isOpen={isLostModalOpen} onClose={() => setIsLostModalOpen(false)} pet={pet} onSuccess={fetchPet} />

    </div>
  )
}