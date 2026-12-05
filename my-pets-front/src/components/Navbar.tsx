import { useState, useMemo, useRef, useEffect } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useQuery } from '@tanstack/react-query'
import { api } from '../lib/axios'
import { Menu, X, Bell, Syringe, Pill, Tablets, CalendarClock, ScanLine } from 'lucide-react'
import { treatmentStatus } from '../lib/treatments'
import { daysFromToday } from '../lib/dates'
import type { Treatment } from '../lib/treatments'
import { ProfileDropdown } from './ProfileDropdown'
import { NotificationsModal } from './NotificationsModal'
import { Logo } from './brand/Logo'
import { useMyClinics } from '../lib/clinic'
import { useMyShelters } from '../lib/shelter'

export type Alert = {
  id: string;
  petId?: string;
  petName: string;
  type: 'VACCINE' | 'DEWORMING' | 'TREATMENT' | 'APPOINTMENT' | 'SCAN';
  link?: string; // destino del aviso (por defecto, el perfil de la mascota)
  name: string;
  detail?: string; // texto ya armado (turnos: "Mañana a las 10:30")
  dueDate: Date;
  status: 'OVERDUE' | 'UPCOMING';
  daysLeft: number;
}

// --- 1. COMPONENTE AISLADO PARA LAS NOTIFICACIONES ---
// Esto soluciona el bug de escritorio vs móvil
const NotificationDropdown = ({ alerts, onOpenFullModal }: { alerts: Alert[], onOpenFullModal: () => void }) => {
  const [isOpen, setIsOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const getDaysText = (days: number, type: Alert['type']) => {
    // Un tratamiento no "vence": termina
    const verb = type === 'TREATMENT' ? 'Termina' : 'Vence'
    if (days < 0) return `Venció hace ${Math.abs(days)} días`
    if (days === 0) return `${verb} hoy`
    if (days === 1) return `${verb} mañana`
    return `${verb} en ${days} días`
  }

  return (
    <div className="relative" ref={dropdownRef}>
      <button 
        onClick={() => setIsOpen(!isOpen)}
        aria-label={alerts.length > 0 ? `Notificaciones (${alerts.length} pendientes)` : 'Notificaciones'}
        aria-expanded={isOpen}
        aria-haspopup="true"
        className="relative p-2 text-gray-500 hover:text-emerald-600 dark:text-gray-400 dark:hover:text-emerald-400 transition-colors rounded-full hover:bg-gray-100 dark:hover:bg-zinc-800"
      >
        <Bell size={22} aria-hidden="true" />
        {alerts.length > 0 && (
          <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white shadow-sm shadow-red-500/50 animate-pulse">
            {alerts.length}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 bg-white dark:bg-bg-matte border border-gray-100 dark:border-gray-800 rounded-2xl shadow-xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2">
          <div className="p-4 border-b border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-zinc-900/50">
            <h3 className="font-bold text-gray-800 dark:text-white">Notificaciones</h3>
          </div>
          
          <div className="max-h-80 overflow-y-auto">
            {alerts.length === 0 ? (
              <div className="p-6 text-center text-sm text-gray-500 dark:text-gray-400">
                Todo al día. No hay alertas pendientes. 🎉
              </div>
            ) : (
              <div className="flex flex-col">
                {alerts.map((alert) => (
                  <Link 
                    key={alert.id}
                    to={alert.link ?? `/app/pets/${alert.petId}`} 
                    onClick={() => setIsOpen(false)}
                    className="p-4 border-b border-gray-50 dark:border-gray-800/50 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 transition-colors flex gap-3 items-start"
                  >
                    <div className={`p-2 rounded-full ${alert.type === 'SCAN' ? 'bg-amber-100 text-amber-800' : alert.type === 'APPOINTMENT' ? 'bg-sky-100 text-sky-700' : alert.type === 'VACCINE' ? 'bg-blue-100 text-blue-600' : alert.type === 'TREATMENT' ? 'bg-emerald-100 text-emerald-700' : 'bg-purple-100 text-purple-600'}`}>
                      {alert.type === 'SCAN' ? <ScanLine size={16} /> : alert.type === 'APPOINTMENT' ? <CalendarClock size={16} /> : alert.type === 'VACCINE' ? <Syringe size={16} /> : alert.type === 'TREATMENT' ? <Tablets size={16} /> : <Pill size={16} />}
                    </div>
                    <div className="flex-1">
                      <p className="text-sm text-gray-800 dark:text-gray-200">
                        <span className="font-bold">{alert.petName}</span> {alert.type === 'SCAN' ? '·' : alert.type === 'APPOINTMENT' ? 'tiene turno:' : alert.type === 'TREATMENT' ? 'termina su tratamiento:' : 'necesita:'} {alert.name}
                      </p>
                      <p className={`text-xs font-semibold mt-1 ${alert.type === 'SCAN' ? 'text-amber-700 dark:text-amber-300' : alert.type === 'APPOINTMENT' ? 'text-sky-700 dark:text-sky-300' : alert.daysLeft <= 0 ? 'text-red-500' : 'text-amber-500'}`}>
                        {alert.detail ?? getDaysText(alert.daysLeft, alert.type)}
                      </p>
                    </div>
                  </Link>
                ))}
                {alerts.length > 0 && (
                  <button
                    onClick={() => {
                      setIsOpen(false);
                      onOpenFullModal();
                    }}
                    className="w-full text-center p-3 text-sm font-bold text-emerald-600 dark:text-emerald-500 hover:bg-emerald-50 dark:hover:bg-emerald-900/20 transition-colors border-t border-gray-100 dark:border-gray-800"
                  >
                    Ver todas las notificaciones
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

// --- 2. NAVBAR PRINCIPAL ---
export default function Navbar() {
  const { user } = useAuth()
  const [isOpen, setIsOpen] = useState(false)
  const [isFullModalOpen, setIsFullModalOpen] = useState(false)
  const closeMenu = () => setIsOpen(false)

  const { data: pets } = useQuery({
    queryKey: ['pets'],
    queryFn: async () => {
      const r = await api.get('/pets')
      return r.data
    },
    enabled: !!user
  })

  const { data: scans } = useQuery<{ id: string; createdAt: string; wasLost: boolean; lat: number | null; message: string | null; pet: { id: string; name: string } }[]>({
    queryKey: ['scans', 'unread'],
    queryFn: async () => (await api.get('/pets/scans/unread')).data,
    enabled: !!user,
    refetchInterval: 60_000,
  })

  const alerts = useMemo(() => {
    if (!pets) return []
    const newAlerts: Alert[] = []

    pets.forEach((pet: any) => {
      // 1. Chequear Vacunas
      pet.vaccinations?.forEach((v: any) => {
        if (v.nextDueDate) {
          const dueDate = new Date(v.nextDueDate)
          const diffDays = daysFromToday(v.nextDueDate)

          if (diffDays < 0) {
            newAlerts.push({ id: `vac-${v.id}`, petId: pet.id, petName: pet.name, type: 'VACCINE', name: v.name, dueDate, status: 'OVERDUE', daysLeft: diffDays })
          } else if (diffDays <= 15) {
            newAlerts.push({ id: `vac-${v.id}`, petId: pet.id, petName: pet.name, type: 'VACCINE', name: v.name, dueDate, status: 'UPCOMING', daysLeft: diffDays })
          }
        }
      })

      // 2. Chequear Desparasitaciones
      pet.dewormings?.forEach((d: any) => {
        if (d.nextDueDate) {
          const dueDate = new Date(d.nextDueDate)
          const diffDays = daysFromToday(d.nextDueDate)

          if (diffDays < 0) {
            newAlerts.push({ id: `dew-${d.id}`, petId: pet.id, petName: pet.name, type: 'DEWORMING', name: d.name || d.product || 'Desparasitación', dueDate, status: 'OVERDUE', daysLeft: diffDays })
          } else if (diffDays <= 15) {
            newAlerts.push({ id: `dew-${d.id}`, petId: pet.id, petName: pet.name, type: 'DEWORMING', name: d.name || d.product || 'Desparasitación', dueDate, status: 'UPCOMING', daysLeft: diffDays })
          }
        }
      })

      // 3. Tratamientos que terminan en los próximos 3 días (para no cortar la medicación sin darse cuenta)
      pet.treatments?.forEach((t: Treatment) => {
        if (!t.endDate) return
        const status = treatmentStatus(t)
        if (status.kind === 'active' && status.daysLeft !== null && status.daysLeft <= 3) {
          newAlerts.push({ id: `tre-${t.id}`, petId: pet.id, petName: pet.name, type: 'TREATMENT', name: t.name, dueDate: new Date(t.endDate), status: 'UPCOMING', daysLeft: status.daysLeft })
        }
      })

      // 4. Turnos en veterinarias de los próximos 7 días (mascotas vinculadas con el código)
      pet.upcomingAppointments?.forEach((a: { id: string; startsAt: string; reason: string; clinicName: string }) => {
        const when = new Date(a.startsAt)
        const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
        const days = Math.round((startOf(when) - startOf(new Date())) / 86_400_000)
        if (days < 0 || days > 7) return
        const hour = when.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })
        const day = days === 0 ? 'Hoy' : days === 1 ? 'Mañana' : when.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric' })
        newAlerts.push({ id: `tur-${a.id}`, petId: pet.id, petName: pet.name, type: 'APPOINTMENT', name: `${a.reason} en ${a.clinicName}`, detail: `${day.charAt(0).toUpperCase()}${day.slice(1)} a las ${hour}`, dueDate: when, status: 'UPCOMING', daysLeft: days })
      })
    })

    // 5. Escaneos de la placa QR sin ver (van primero: pueden ser urgentes)
    scans?.forEach((s) => {
      const mins = Math.max(1, Math.round((Date.now() - new Date(s.createdAt).getTime()) / 60_000))
      const ago = mins < 60 ? `Hace ${mins} min` : mins < 1440 ? `Hace ${Math.round(mins / 60)} h` : `Hace ${Math.round(mins / 1440)} días`
      newAlerts.push({
        id: `scan-${s.id}`, petId: s.pet.id, petName: s.pet.name, type: 'SCAN',
        name: s.lat != null ? 'compartieron dónde está' : s.message ? 'te dejaron un mensaje' : s.wasLost ? 'escanearon su placa (modo perdida)' : 'escanearon su placa',
        detail: ago, link: `/app/qr?pet=${s.pet.id}&tab=escaneos`, dueDate: new Date(s.createdAt), status: 'UPCOMING', daysLeft: -10_000,
      })
    })

    return newAlerts.sort((a, b) => a.daysLeft - b.daysLeft)
  }, [pets, scans])


  return (
    <nav className="bg-white dark:bg-bg-matte border-b border-gray-100 dark:border-gray-800 sticky top-0 z-50 transition-colors duration-300 backdrop-blur-md bg-white/80 dark:bg-bg-matte/90">
      <div className="mx-auto max-w-6xl px-4">
        <div className="flex items-center justify-between h-20">
          
          <Link to="/app" aria-label="PetHealth, ir a Mis Mascotas" className="flex items-center gap-3 group" onClick={closeMenu}>
            <span className="group-hover:scale-105 transition-transform duration-300">
              <Logo size="md" />
            </span>
          </Link>


          {/* Selector de sección para quien forma parte de una veterinaria */}
          {user && <SectionSwitch />}

          {/* DERECHA DESKTOP */}
          <div className="hidden md:flex items-center ml-auto gap-3">
            {user ? (
              <>
                <NotificationDropdown alerts={alerts} onOpenFullModal={() => setIsFullModalOpen(true)} />
                <div className="w-px h-6 bg-gray-200 dark:bg-zinc-800 mx-1"></div>
                <ProfileDropdown />
              </>
            ) : (
              <Link 
                to="/login" 
                className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-xl shadow-lg shadow-emerald-900/20 transition-all"
              >
                Ingresar
              </Link>
            )}
          </div>

          {/* CONTROLES MOBILE */}
          <div className="md:hidden flex items-center gap-3">
            {user && (
              <>
                <NotificationDropdown alerts={alerts} onOpenFullModal={() => setIsFullModalOpen(true)} />
                <ProfileDropdown />
              </>
            )}
            {!user && (
              <button
                onClick={() => setIsOpen(!isOpen)}
                aria-label={isOpen ? 'Cerrar menú' : 'Abrir menú'}
                aria-expanded={isOpen}
                className="p-2 text-gray-600 hover:text-emerald-600 dark:text-gray-400 dark:hover:text-emerald-400 transition-colors rounded-lg hover:bg-gray-100 dark:hover:bg-zinc-800"
              >
                {isOpen ? <X size={24} aria-hidden="true" /> : <Menu size={24} aria-hidden="true" />}
              </button>
            )}
          </div>
        </div>
      </div>

      {isOpen && !user && (
        <div className="md:hidden bg-white dark:bg-bg-matte border-t border-gray-100 dark:border-gray-800 p-4 space-y-2 shadow-2xl animate-in slide-in-from-top duration-300">
          {!user && (
            <Link to="/login" className="block text-center p-4 bg-emerald-600 text-white rounded-xl font-bold mt-4" onClick={closeMenu}>
              Ingresar
            </Link>
          )}
        </div>
      )}

      <NotificationsModal 
        isOpen={isFullModalOpen} 
        onClose={() => setIsFullModalOpen(false)} 
        alerts={alerts} 
      />
    </nav>
  )
}

// "Mis mascotas | Mi clínica | Mi refugio": solo aparece si el usuario es parte de una veterinaria o un refugio
function SectionSwitch() {
  const { data: clinics } = useMyClinics()
  const { data: shelters } = useMyShelters()
  if (!clinics?.length && !shelters?.length) return null
  const item = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${isActive ? 'bg-white text-emerald-800 shadow-sm dark:bg-zinc-900 dark:text-emerald-300' : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'}`
  return (
    <nav aria-label="Sección" className="ml-4 mr-auto hidden rounded-xl sm:flex bg-gray-100 p-1 dark:bg-zinc-800">
      <NavLink to="/app" className={item}>Mis mascotas</NavLink>
      {!!clinics?.length && <NavLink to="/clinica" className={item}>Mi clínica</NavLink>}
      {!!shelters?.length && <NavLink to="/refugio" className={item}>Mi refugio</NavLink>}
    </nav>
  )
}
