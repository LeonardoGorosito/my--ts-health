import { useState, useRef, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { ThemeToggle } from './ThemeToggle'
import { User, Settings, LogOut, ChevronRight, QrCode, LayoutDashboard, CreditCard, ShieldCheck, Stethoscope, KeyRound, HeartHandshake, PlayCircle } from 'lucide-react'
import { useMyClinics } from '../lib/clinic'
import { useMyShelters } from '../lib/shelter'

export function ProfileDropdown() {
  const { user, logout } = useAuth()
  const { data: clinics } = useMyClinics(!!user)
  const { data: shelters } = useMyShelters()
  const [isOpen, setIsOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  // Cerrar al hacer clic afuera
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  return (
    <div className="relative" ref={dropdownRef}>
      {/* TRIGGER: El Avatar */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        aria-label="Menú de usuario"
        aria-expanded={isOpen}
        aria-haspopup="true"
        className="flex items-center gap-2 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 group"
      >
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-white transition-all ${isOpen ? 'ring-2 ring-emerald-500' : ''} bg-emerald-600 shadow-lg shadow-emerald-900/20 group-hover:scale-105`}>
          {user?.name?.[0].toUpperCase()}
        </div>
      </button>

      {/* DROPDOWN MENU */}
      <div className={`
        absolute right-0 mt-3 w-72 p-2 rounded-3xl shadow-2xl dropdown-bounce z-50
        bg-white dark:bg-bg-card border border-gray-100 dark:border-neutral-800
        ${isOpen ? 'visible opacity-100 scale-100 translate-y-0' : 'invisible opacity-0 scale-95 -translate-y-2 pointer-events-none'}
      `}>
        
        {/* Links de Usuario */}
        <div className="space-y-1">
          <MenuLink to="/app" icon={<LayoutDashboard size={18} />} label="Mis Mascotas" onClick={() => setIsOpen(false)} />
          <MenuLink to="/perfil" icon={<User size={18} />} label="Mi Perfil" onClick={() => setIsOpen(false)} />
          <MenuLink to="/configuracion" icon={<Settings size={18} />} label="Configuración" onClick={() => setIsOpen(false)} />
          <MenuLink to="/app/qr" icon={<QrCode size={18} />} label="Código QR Mascotas" onClick={() => setIsOpen(false)} />
          <MenuLink to="/app/plan" icon={<CreditCard size={18} />} label="Mi plan" onClick={() => setIsOpen(false)} />
          <MenuLink to="/tutoriales" icon={<PlayCircle size={18} />} label="Tutoriales" onClick={() => setIsOpen(false)} />
          {clinics?.length ? (
            <MenuLink to="/clinica" icon={<Stethoscope size={18} />} label="Mi veterinaria" onClick={() => setIsOpen(false)} />
          ) : (
            <MenuLink to="/veterinarias/registro" icon={<Stethoscope size={18} />} label="Soy veterinario/a" onClick={() => setIsOpen(false)} />
          )}
          {shelters?.length ? (
            <MenuLink to="/refugio" icon={<HeartHandshake size={18} />} label="Mi refugio" onClick={() => setIsOpen(false)} />
          ) : (
            <MenuLink to="/refugios/registro" icon={<HeartHandshake size={18} />} label="Soy refugio o rescatista" onClick={() => setIsOpen(false)} />
          )}
          <MenuLink to="/perfil#codigo-veterinaria" icon={<KeyRound size={18} />} label="Código para mi veterinaria" onClick={() => setIsOpen(false)} />
          {user?.role === 'ADMIN' && (
            <MenuLink to="/admin" icon={<ShieldCheck size={18} />} label="Administración" onClick={() => setIsOpen(false)} />
          )}
        </div>

        <div className="my-2 border-t border-gray-100 dark:border-neutral-800" />

        {/* TEMA: Sistema / Claro / Oscuro */}
        <div className="px-4 py-3">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-gray-500 dark:text-gray-400">Tema</p>
          <ThemeToggle className="w-full" />
        </div>

        <div className="my-2 border-t border-gray-100 dark:border-neutral-800" />

        {/* INFO DE CUENTA ACTUAL (Estilo imagen 006) */}
        <Link 
          to="/perfil" 
          onClick={() => setIsOpen(false)}
          className="px-4 py-3 flex items-center justify-between group cursor-pointer hover:bg-gray-100 dark:hover:bg-zinc-800 transition-colors rounded-xl block"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-emerald-100 dark:bg-emerald-900/30 rounded-lg flex items-center justify-center text-emerald-600 font-bold">
              {user?.name?.[0]}
            </div>
            <div className="flex flex-col text-left">
              <span className="text-xs font-black text-gray-900 dark:text-gray-100 leading-none">{user?.name}</span>
              <span className="text-[9px] font-bold text-gray-400 truncate w-32 uppercase tracking-tighter mt-1">{user?.email}</span>
            </div>
          </div>
          <div className="w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.6)]" />
        </Link>

        <div className="my-2 border-t border-gray-100 dark:border-neutral-800" />

        {/* SIGN OUT */}
        <button
          onClick={() => { logout(); setIsOpen(false); }}
          className="w-full flex items-center justify-center gap-2 p-3 rounded-2xl text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/10 font-semibold text-sm transition-colors"
        >
          <LogOut size={16} />
          Cerrar todas las sesiones
        </button>
      </div>
    </div>
  )
}

// Subcomponente para los links
function MenuLink({ to, icon, label, onClick }: { to: string, icon: any, label: string, onClick: () => void }) {
  const navigate = useNavigate();
  return (
    <button
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick();
        navigate(to);
      }}
      className="w-full flex items-center justify-between p-3 rounded-2xl text-gray-600 dark:text-gray-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/10 hover:text-emerald-600 dark:hover:text-emerald-400 transition-all group"
    >
      <div className="flex items-center gap-3">
        {icon}
        <span className="text-sm font-bold uppercase tracking-widest text-[10px]">{label}</span>
      </div>
      <ChevronRight size={14} className="opacity-0 -translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
    </button>
  )
}
